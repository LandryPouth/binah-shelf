import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ApiError } from '../common/errors/api-error.js';
import { operatorOf } from '../common/phone/cameroon-phone.js';
import { ErrorReporter } from '../common/reporting/error-reporter.js';
import { Prisma } from '../generated/prisma/client.js';
import { lockActiveAccount } from '../identity/public/index.js';
import { lockPaymentOrder, paymentOrder, type PaymentOrder, shopCanTakeOrder } from '../orders/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { databaseNow } from './database-clock.js';
import { dialOf } from './dial-code.js';
import {
  askableSeconds,
  confirmsRequest,
  duplicateRule,
  type DuplicateRule,
  duplicateScreen,
  MIN_HOLD_LEFT_MS,
  OTHER_REQUEST_FOLLOWED_MS,
  OTHER_REQUEST_RECEIVED_MS,
  otherRequest,
  type OwnRefusal,
  ownRefusal,
  payableAfter,
  secondsUntil,
} from './duplicate-rule.js';
import { OperationBook } from './operation-book.js';
import { lockPayments } from './paying-lock.js';
import { PayingNumberLimit } from './paying-number-limit.js';
import { answerKindOf, OPEN_OPERATION_STATES, orderEnded, readerState, tellingOperation } from './payment-state.js';
import type { PaymentDto, PaymentOperatorName, PayOrderDto } from './payments.dto.js';
import { PAYMENT_PROVIDER, type PaymentProvider, ProviderUnreachable } from './provider/payment-provider.js';

const NOT_FOUND = () => new ApiError(HttpStatus.NOT_FOUND, 'ORDER_NOT_FOUND', 'Cette commande est introuvable.');
const accountGone = () => new ApiError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Vous devez être connecté.');

/** The operation « Payer » wrote, to call the provider with. */
type Asked = {
  operationId: string;
  /** The reader confirmed over this order's own 600: MMGate's duplicate check is off for this call only. */
  confirmed: boolean;
  /** The order's total as read under its lock: what the intent holds, and what is asked. */
  amountXaf: number;
  /** Gives back the number's place: no phone was asked. */
  giveBack: () => void;
};

/**
 * Stops a request identical to an earlier one (story 08-11): during the wait whatever is sent, after
 * it until the reader confirms what they were shown. `here`: this order has its own 600.
 * `payableAfterWait`: the reservation outlives the wait enough to pay then, else no wait is promised.
 * `orangeSecondsLeft`: how long « another number » may still be an Orange one.
 */
function requireConfirmed(rule: DuplicateRule, body: PayOrderDto, holdExpiresAt: Date, operator: PaymentOperatorName, now: Date): void {
  const other = rule.other ? { orderRef: rule.other.orderRef, state: rule.other.state } : null;
  if (rule.waitUntil && rule.waitUntil > now)
    throw new ApiError(HttpStatus.CONFLICT, 'PAYMENT_DUPLICATE_WAIT', 'Attendez quelques minutes avant de recommencer avec ce numéro, ou payez avec un autre.', { here: rule.here, secondsLeft: secondsUntil(rule.waitUntil, now), other, payableAfterWait: payableAfter(holdExpiresAt, rule.waitUntil, operator, now), orangeSecondsLeft: askableSeconds(holdExpiresAt, 'ORANGE', now) });
  if (!confirmsRequest(rule, body.confirmDuplicate, body.confirmOther ?? undefined))
    throw new ApiError(HttpStatus.CONFLICT, 'PAYMENT_DUPLICATE_CONFIRM', 'Confirmez d’abord que vous voulez envoyer une nouvelle demande.', { here: rule.here, secondsLeft: null, other });
}

/**
 * A reader's payment of their order (story 08-01). `pay` writes the operation `SENDING` before any
 * call to the provider (G2: MMGate has no idempotency key), then calls `collect` once, outside any
 * transaction; a second « Payer » while an operation is open, unknown or paid answers that same
 * payment and sends nothing. Only the polling job (`PaymentPoller`) pays an order: no route does.
 * Story 08-11: a request identical to an earlier one (this order's 600, or another order's same
 * number and amount) waits, then asks to be confirmed (`duplicate-rule.ts`).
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

    const asked = await this.begin(order, body, operator);
    if (asked) await this.collect(asked, body.msisdn);
    return this.current(userId, ref);
  }

  /**
   * The new operation, `SENDING`, to call the provider with; null when the order's payment is already
   * open, unknown, under review or paid: that payment answers, nothing is sent. Locks, in this order:
   * the account (a deletion masks this number too, or this call sees it gone), the account's payments
   * (another order's « Payer » waits), then the intent, the order and its shop, as
   * `PaymentSettlement` does. On the database's clock: an instance whose clock
   * is off neither misses the open operation nor stretches the reservation.
   */
  private async begin(order: PaymentOrder, body: PayOrderDto, operator: PaymentOperatorName): Promise<Asked | null> {
    const { msisdn } = body;
    let giveBack = () => {};
    try {
      return await this.prisma.$transaction(async (tx) => {
        if (!(await lockActiveAccount(tx, order.buyerId))) throw accountGone();
        await lockPayments(tx, order.buyerId);
        const intent = await this.lockIntent(tx, order, msisdn, operator);
        const intentId = intent.id;
        const current = (await lockPaymentOrder(tx, order.ref)) ?? order;
        if (await tx.providerOperation.findFirst({ where: { intentId, state: { not: 'CANCELLED' } }, select: { id: true } })) return null;
        const now = await databaseNow(tx);
        if (current.status !== 'PENDING_PAYMENT' || current.holdExpiresAt <= now) throw new ApiError(HttpStatus.CONFLICT, 'ORDER_NOT_PAYABLE', 'Cette commande ne peut plus être payée.');
        if (current.holdExpiresAt.getTime() - now.getTime() < MIN_HOLD_LEFT_MS[operator])
          throw new ApiError(HttpStatus.CONFLICT, 'PAYMENT_TOO_LATE', 'La réservation de vos livres se termine trop tôt pour payer. Commandez de nouveau ensuite.');
        // The money could only be owed back: nothing is asked.
        if (!(await shopCanTakeOrder(tx, order.id))) throw new ApiError(HttpStatus.CONFLICT, 'ORDER_SHOP_UNAVAILABLE', 'Cette boutique ne prend plus de commandes : vous ne pouvez pas payer celle-ci. Vous pouvez l’annuler.');
        // Read before the update below: the last try, a 600 of its own only for the number it was for (and the amount, unless odd).
        const latest = await tx.providerOperation.findFirst({ where: { intentId }, orderBy: { createdAt: 'desc' }, select: { id: true, state: true, raw: true, settledAt: true } });
        const own = intent.msisdn === msisdn ? ownRefusal(latest, current.holdExpiresAt, intent.amountXaf === current.totalXaf) : null;
        const rule = await this.duplicateFor(tx, current, msisdn, own, now);
        if (rule) requireConfirmed(rule, body, current.holdExpiresAt, operator, now);
        giveBack = this.numbers.take(order.buyerId, msisdn);
        // A retry after a failure: the same intent, the number and operator chosen now.
        // `lockIntent` inserted the amount read before the order's lock: this one replaces it.
        const amountXaf = current.totalXaf;
        await tx.paymentIntent.update({ where: { id: intentId }, data: { status: 'OPEN', operator, msisdn, amountXaf } });
        const operation = await tx.providerOperation.create({ data: { intentId, kind: 'COLLECT', state: 'SENDING', createdAt: now }, select: { id: true } });
        // With a rule here, a confirmation let it go.
        if (rule) await this.book.journalConfirmed(tx, order.buyerId, current, { operationId: operation.id, refusedOperationId: own?.operationId, other: rule.other });
        return { operationId: operation.id, confirmed: own !== null, amountXaf, giveBack };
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
      select: { id: true, amountXaf: true, operator: true, msisdn: true, operations: { orderBy: { createdAt: 'desc' }, select: { id: true, state: true, orderOutcome: true, raw: true, settledAt: true, dialCode: true, dialUntil: true } } },
    });
    if (!intent) throw new ApiError(HttpStatus.NOT_FOUND, 'PAYMENT_NOT_FOUND', 'Aucun paiement pour cette commande.');
    const telling = tellingOperation(intent.operations);
    // A 600's wait is counted on the database's clock, and so is its order's end: never a wait shown on an ended order.
    const refusedAt = telling?.state === 'CANCELLED' && answerKindOf(telling.raw) === 'duplicate' ? await databaseNow(this.prisma) : null;
    const ended = orderEnded(order, refusedAt ?? new Date());
    const { state, failure } = readerState(order.status, telling, ended);
    // On the database's clock, as the operation's creation was written.
    const dial = intent.operator === 'ORANGE' && state === 'WAITING_PHONE' && telling ? dialOf(telling, await databaseNow(this.prisma)) : null;
    let duplicate = null;
    if (failure === 'DUPLICATE' && !ended && refusedAt) {
      // As « Payer » reads it: a refusal for another amount is not this order's same request, unless a phone may have been asked.
      const own = ownRefusal(telling, order.holdExpiresAt, intent.amountXaf === order.totalXaf);
      const rule = await this.duplicateFor(this.prisma, order, intent.msisdn, own, refusedAt);
      duplicate = rule && {
        ...duplicateScreen(rule, order.holdExpiresAt, intent.operator, refusedAt),
        holdSecondsLeft: secondsUntil(order.holdExpiresAt, refusedAt),
        askSecondsLeft: askableSeconds(order.holdExpiresAt, intent.operator, refusedAt),
        orangeSecondsLeft: askableSeconds(order.holdExpiresAt, 'ORANGE', refusedAt),
      };
    }
    return { paymentId: intent.id, state, failure, operator: intent.operator, msisdn: intent.msisdn, amountXaf: intent.amountXaf, orderEnded: ended, dial, duplicate };
  }

  /**
   * What holds « Payer » back for this order and number (story 08-11), read the same way by « Payer »
   * and by the page. Another order's request is looked for among this account's alone. Its rows are
   * read, not locked: the job can only end one, and a new one only comes from « Payer », under the
   * account's lock.
   */
  private async duplicateFor(tx: Prisma.TransactionClient, order: PaymentOrder, msisdn: string, own: OwnRefusal | null, now: Date): Promise<DuplicateRule | null> {
    const rows = await tx.providerOperation.findMany({
      where: {
        kind: 'COLLECT',
        intent: { purpose: 'COLLECTION', msisdn, amountXaf: order.totalXaf, orderId: { not: order.id }, order: { buyerId: order.buyerId } },
        OR: [
          { state: { in: [...OPEN_OPERATION_STATES] }, createdAt: { gt: new Date(now.getTime() - OTHER_REQUEST_FOLLOWED_MS) } },
          { state: 'SUCCEEDED', settledAt: { gt: new Date(now.getTime() - OTHER_REQUEST_RECEIVED_MS) } },
        ],
      },
      select: { state: true, createdAt: true, settledAt: true, intent: { select: { order: { select: { ref: true } } } } },
    });
    // The filter above keeps collections only, which always have their intent (a payout has none, story 08-14).
    const other = otherRequest(rows.map(({ intent, ...row }) => ({ ...row, orderRef: intent!.order.ref })), now);
    return duplicateRule(own, other);
  }

  /** The order `ref` when `userId` bought it; 404 otherwise, the same answer as an unknown order. */
  private async ownOrder(userId: string, ref: string): Promise<PaymentOrder> {
    if (typeof ref !== 'string' || ref.length > 32) throw NOT_FOUND();
    const order = await paymentOrder(this.prisma, ref);
    if (!order || order.buyerId !== userId) throw NOT_FOUND();
    return order;
  }

  /** The order's collection intent, created once (the partial unique index) and locked: two taps queue here. Its number and amount are the last ones asked. */
  private async lockIntent(tx: Prisma.TransactionClient, order: PaymentOrder, msisdn: string, operator: PaymentOperatorName): Promise<{ id: string; msisdn: string; amountXaf: number }> {
    await tx.$executeRaw`
      INSERT INTO "PaymentIntent" ("id", "orderId", "purpose", "amountXaf", "operator", "msisdn", "status", "createdAt", "updatedAt")
      VALUES (${randomUUID()}::uuid, ${order.id}::uuid, 'COLLECTION', ${order.totalXaf}, ${operator}::"PaymentOperator", ${msisdn}, 'OPEN', now() AT TIME ZONE 'UTC', now() AT TIME ZONE 'UTC')
      ON CONFLICT ("orderId", "purpose") WHERE "purpose" = 'COLLECTION' DO NOTHING`;
    const [intent] = await tx.$queryRaw<{ id: string; msisdn: string; amountXaf: number }[]>`
      SELECT "id", "msisdn", "amountXaf" FROM "PaymentIntent" WHERE "orderId" = ${order.id}::uuid AND "purpose" = 'COLLECTION' FOR UPDATE`;
    if (!intent) throw new Error(`Order ${order.ref}: its collection intent vanished under its lock`);
    return intent;
  }

  /**
   * The one call to `collect`, after the `SENDING` row committed, its answer written back. A timeout
   * or a failure of ours leaves the operation `UNKNOWN` (G9): never sent again.
   */
  private async collect({ operationId, confirmed, amountXaf, giveBack }: Asked, msisdn: string): Promise<void> {
    let answer;
    try {
      answer = await this.provider.collect({ msisdn, amountXaf, partnerRef: operationId, ...(confirmed ? { confirmDuplicate: true } : {}) });
    } catch (error) {
      if (!(error instanceof ProviderUnreachable)) {
        this.reporter.capture(error, { source: 'payment', errorCode: 'PROVIDER_ERROR', operationId });
        this.logger.error(`Payment operation ${operationId}: collect failed (${error instanceof Error ? error.name : typeof error})`);
      }
      answer = 'unreachable' as const;
    }
    // A plain 600 asked no phone: it does not count for the number (the account's own limit counts every try).
    if (answer !== 'unreachable' && answer.kind === 'duplicate' && !answer.unexpected) giveBack();
    await this.book.afterCollect(operationId, answer, new Date());
  }
}
