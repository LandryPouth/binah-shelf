import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ApiError } from '../common/errors/api-error.js';
import { operatorOf } from '../common/phone/cameroon-phone.js';
import { ErrorReporter } from '../common/reporting/error-reporter.js';
import { Prisma } from '../generated/prisma/client.js';
import { lockActiveAccount } from '../identity/public/index.js';
import { lockPaymentOrder, paymentOrder, type PaymentOrder, shopCanTakeOrder } from '../orders/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { dialOf } from './dial-code.js';
import { OperationBook } from './operation-book.js';
import { PayingNumberLimit } from './paying-number-limit.js';
import { orderEnded, readerState, tellingOperation } from './payment-state.js';
import type { PaymentDto, PaymentOperatorName, PayOrderDto } from './payments.dto.js';
import { PAYMENT_PROVIDER, type PaymentProvider, ProviderUnreachable } from './provider/payment-provider.js';

const NOT_FOUND = () => new ApiError(HttpStatus.NOT_FOUND, 'ORDER_NOT_FOUND', 'Cette commande est introuvable.');
const accountGone = () => new ApiError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Vous devez être connecté.');

/**
 * The least time left on the reservation to ask for a payment: to find the phone, type the code and
 * be read by the job. With Orange the reader has 3 minutes to dial, then 1 to be read.
 */
export const MIN_HOLD_LEFT_MS: Record<PaymentOperatorName, number> = { MTN: 2 * 60_000, ORANGE: 4 * 60_000 };

/**
 * The database's clock, now (not the transaction's start: this one may have queued behind another).
 * In UTC as every column is written, whatever the session's time zone.
 */
export async function databaseNow(tx: Prisma.TransactionClient): Promise<Date> {
  const [row] = await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AT TIME ZONE 'UTC' AS "now"`;
  if (!row) throw new Error('The database did not say the time');
  return row.now;
}

/**
 * A reader's payment of their order (story 08-01). `pay` writes the operation `SENDING` before any
 * call to the provider (G2: MMGate has no idempotency key), then calls `collect` once, outside any
 * transaction; a second « Payer » while an operation is open, unknown or paid answers that same
 * payment and sends nothing. Only the polling job (`PaymentPoller`) pays an order: no route does.
 */
@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    private readonly book: OperationBook,
    private readonly reporter: ErrorReporter,
    private readonly numbers: PayingNumberLimit,
  ) {}

  /** `POST /v1/orders/{ref}/payments`: the order's buyer only (anyone else: 404, nothing written or sent). */
  async pay(userId: string, ref: string, body: PayOrderDto): Promise<PaymentDto> {
    const order = await this.ownOrder(userId, ref);
    // The number says the operator (story 08-02); the request's is read only for one neither is known to own.
    const operator = operatorOf(body.msisdn) ?? body.operator;
    // Before anything is written or sent: an Orange reader has been told of the 3 minutes.
    if (operator === 'ORANGE' && body.consent !== true) throw new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, 'PAYMENT_CONSENT_REQUIRED', 'Cochez la case pour payer avec Orange Money.');

    const operationId = await this.begin(order, body.msisdn, operator);
    if (operationId) await this.collect(operationId, order, body.msisdn);
    return this.current(userId, ref);
  }

  /**
   * The new operation, `SENDING`, to call the provider with; null when the order's payment is already
   * open, unknown, under review or paid: that payment answers, nothing is sent. Locks, in this order:
   * the account (a deletion masks this number too, or this call sees it gone), then the intent, the
   * order and its shop, as `PaymentSettlement` does. On the database's clock: an instance whose clock
   * is off neither misses the open operation nor stretches the reservation.
   */
  private async begin(order: PaymentOrder, msisdn: string, operator: PaymentOperatorName): Promise<string | null> {
    let giveBack = () => {};
    try {
      return await this.prisma.$transaction(async (tx) => {
        if (!(await lockActiveAccount(tx, order.buyerId))) throw accountGone();
        const intentId = await this.lockIntent(tx, order, msisdn, operator);
        const current = (await lockPaymentOrder(tx, order.ref)) ?? order;
        if (await tx.providerOperation.findFirst({ where: { intentId, state: { not: 'CANCELLED' } }, select: { id: true } })) return null;
        const now = await databaseNow(tx);
        if (current.status !== 'PENDING_PAYMENT' || current.holdExpiresAt <= now) throw new ApiError(HttpStatus.CONFLICT, 'ORDER_NOT_PAYABLE', 'Cette commande ne peut plus être payée.');
        if (current.holdExpiresAt.getTime() - now.getTime() < MIN_HOLD_LEFT_MS[operator])
          throw new ApiError(HttpStatus.CONFLICT, 'PAYMENT_TOO_LATE', 'La réservation de vos livres se termine trop tôt pour payer. Commandez de nouveau ensuite.');
        // The money could only be owed back: nothing is asked.
        if (!(await shopCanTakeOrder(tx, order.id))) throw new ApiError(HttpStatus.CONFLICT, 'ORDER_SHOP_UNAVAILABLE', 'Cette boutique ne prend plus de commandes : vous ne pouvez pas payer celle-ci. Vous pouvez l’annuler.');
        giveBack = this.numbers.take(order.buyerId, msisdn);
        // A retry after a failure: the same intent, the number and operator chosen now.
        await tx.paymentIntent.update({ where: { id: intentId }, data: { status: 'OPEN', operator, msisdn, amountXaf: order.totalXaf } });
        const operation = await tx.providerOperation.create({ data: { intentId, kind: 'COLLECT', state: 'SENDING', createdAt: now }, select: { id: true } });
        return operation.id;
      });
    } catch (error) {
      // Rolled back: nothing leaves for this number.
      giveBack();
      // `ProviderOperation_one_open`, the last guard: another call holds the payment, and it answers.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return null;
      throw error;
    }
  }

  /** `GET /v1/orders/{ref}/payments/current`: the buyer's payment as their page reads it. */
  async current(userId: string, ref: string): Promise<PaymentDto> {
    const order = await this.ownOrder(userId, ref);
    const intent = await this.prisma.paymentIntent.findFirst({
      where: { orderId: order.id, purpose: 'COLLECTION' },
      select: { id: true, amountXaf: true, operator: true, msisdn: true, operations: { orderBy: { createdAt: 'desc' }, select: { state: true, orderOutcome: true, raw: true, dialCode: true, dialUntil: true } } },
    });
    if (!intent) throw new ApiError(HttpStatus.NOT_FOUND, 'PAYMENT_NOT_FOUND', 'Aucun paiement pour cette commande.');
    const ended = orderEnded(order, new Date());
    const telling = tellingOperation(intent.operations);
    const { state, failure } = readerState(order.status, telling, ended);
    // On the database's clock, as the operation's creation was written.
    const dial = intent.operator === 'ORANGE' && state === 'WAITING_PHONE' && telling ? dialOf(telling, await databaseNow(this.prisma)) : null;
    return { paymentId: intent.id, state, failure, operator: intent.operator, msisdn: intent.msisdn, amountXaf: intent.amountXaf, orderEnded: ended, dial };
  }

  /** The order `ref` when `userId` bought it; 404 otherwise, the same answer as an unknown order. */
  private async ownOrder(userId: string, ref: string): Promise<PaymentOrder> {
    if (typeof ref !== 'string' || ref.length > 32) throw NOT_FOUND();
    const order = await paymentOrder(this.prisma, ref);
    if (!order || order.buyerId !== userId) throw NOT_FOUND();
    return order;
  }

  /** The order's collection intent, created once (the partial unique index) and locked: two taps queue here. */
  private async lockIntent(tx: Prisma.TransactionClient, order: PaymentOrder, msisdn: string, operator: PaymentOperatorName): Promise<string> {
    await tx.$executeRaw`
      INSERT INTO "PaymentIntent" ("id", "orderId", "purpose", "amountXaf", "operator", "msisdn", "status", "createdAt", "updatedAt")
      VALUES (${randomUUID()}::uuid, ${order.id}::uuid, 'COLLECTION', ${order.totalXaf}, ${operator}::"PaymentOperator", ${msisdn}, 'OPEN', now() AT TIME ZONE 'UTC', now() AT TIME ZONE 'UTC')
      ON CONFLICT ("orderId", "purpose") WHERE "purpose" = 'COLLECTION' DO NOTHING`;
    const [intent] = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "PaymentIntent" WHERE "orderId" = ${order.id}::uuid AND "purpose" = 'COLLECTION' FOR UPDATE`;
    if (!intent) throw new Error(`Order ${order.ref}: its collection intent vanished under its lock`);
    return intent.id;
  }

  /**
   * The one call to `collect`, after the `SENDING` row committed, its answer written back. A timeout
   * or a failure of ours leaves the operation `UNKNOWN` (G9): never sent again.
   */
  private async collect(operationId: string, order: PaymentOrder, msisdn: string): Promise<void> {
    let answer;
    try {
      answer = await this.provider.collect({ msisdn, amountXaf: order.totalXaf, partnerRef: operationId });
    } catch (error) {
      if (!(error instanceof ProviderUnreachable)) {
        this.reporter.capture(error, { source: 'payment', errorCode: 'PROVIDER_ERROR', operationId });
        this.logger.error(`Payment operation ${operationId}: collect failed (${error instanceof Error ? error.name : typeof error})`);
      }
      answer = 'unreachable' as const;
    }
    await this.book.afterCollect(operationId, answer, new Date());
  }
}
