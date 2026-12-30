import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ApiError } from '../common/errors/api-error.js';
import { ErrorReporter } from '../common/reporting/error-reporter.js';
import { Prisma } from '../generated/prisma/client.js';
import type { PaymentOrderOutcome, ProviderOperationState } from '../generated/prisma/enums.js';
import { paymentOrder, type PaymentOrder } from '../orders/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OperationBook } from './operation-book.js';
import { readerState } from './payment-state.js';
import type { PayOrderDto, PaymentDto, PaymentOperatorName } from './payments.dto.js';
import { PAYMENT_PROVIDER, type PaymentProvider, ProviderUnreachable } from './provider/payment-provider.js';

const NOT_FOUND = () => new ApiError(HttpStatus.NOT_FOUND, 'ORDER_NOT_FOUND', 'Cette commande est introuvable.');

type IntentRow = { id: string; amountXaf: number; operator: PaymentOperatorName; msisdn: string };
type OperationRow = { id: string; state: ProviderOperationState; orderOutcome: PaymentOrderOutcome | null; raw: Prisma.JsonValue };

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
  ) {}

  /** `POST /v1/orders/{ref}/payments`: the order's buyer only (anyone else: 404, nothing written or sent). */
  async pay(userId: string, ref: string, body: PayOrderDto, now: Date = new Date()): Promise<PaymentDto> {
    const order = await this.ownOrder(userId, ref);
    if (body.operator !== 'MTN') throw new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, 'PAYMENT_OPERATOR_UNAVAILABLE', 'Orange Money arrive bientôt : payez avec MTN MoMo.');

    const sending = await this.prisma.$transaction(async (tx) => {
      const intent = await this.lockIntent(tx, order, body, now);
      const latest = await this.latestOperation(tx, intent.id);
      // Read again under the intent's lock: the order as it is now, not as it was before queueing here.
      const current = (await paymentOrder(tx, order.ref)) ?? order;
      // Open, unknown, under review or paid: the same payment, never a second collection.
      if (latest && latest.state !== 'CANCELLED') return null;
      if (current.status !== 'PENDING_PAYMENT' || current.holdExpiresAt <= now) throw new ApiError(HttpStatus.CONFLICT, 'ORDER_NOT_PAYABLE', 'Cette commande ne peut plus être payée.');
      // A retry after a failure: the same intent, the number and operator chosen now.
      await tx.paymentIntent.update({ where: { id: intent.id }, data: { status: 'OPEN', operator: body.operator, msisdn: body.msisdn, amountXaf: order.totalXaf } });
      const operation = await tx.providerOperation.create({ data: { intentId: intent.id, kind: 'COLLECT', state: 'SENDING', createdAt: now }, select: { id: true } });
      return { operationId: operation.id, intentId: intent.id };
    });

    if (sending) await this.collect(sending.operationId, order, body.msisdn);
    return this.current(userId, ref);
  }

  /** `GET /v1/orders/{ref}/payments/current`: the buyer's payment as their page reads it. */
  async current(userId: string, ref: string): Promise<PaymentDto> {
    const order = await this.ownOrder(userId, ref);
    const intent = await this.prisma.paymentIntent.findFirst({
      where: { orderId: order.id, purpose: 'COLLECTION' },
      select: { id: true, amountXaf: true, operator: true, msisdn: true, operations: { orderBy: { createdAt: 'desc' }, take: 1, select: { state: true, orderOutcome: true, raw: true } } },
    });
    if (!intent) throw new ApiError(HttpStatus.NOT_FOUND, 'PAYMENT_NOT_FOUND', 'Aucun paiement pour cette commande.');
    const { state, failure } = readerState(order.status, intent.operations[0] ?? null);
    return { paymentId: intent.id, state, failure, operator: intent.operator, msisdn: intent.msisdn, amountXaf: intent.amountXaf };
  }

  /** The order `ref` when `userId` bought it; 404 otherwise, the same answer as an unknown order. */
  private async ownOrder(userId: string, ref: string): Promise<PaymentOrder> {
    if (typeof ref !== 'string' || ref.length > 32) throw NOT_FOUND();
    const order = await paymentOrder(this.prisma, ref);
    if (!order || order.buyerId !== userId) throw NOT_FOUND();
    return order;
  }

  /** The order's collection intent, created once (the partial unique index) and locked: two taps queue here. */
  private async lockIntent(tx: Prisma.TransactionClient, order: PaymentOrder, body: PayOrderDto, now: Date): Promise<IntentRow> {
    await tx.$executeRaw`
      INSERT INTO "PaymentIntent" ("id", "orderId", "purpose", "amountXaf", "operator", "msisdn", "status", "createdAt", "updatedAt")
      VALUES (${randomUUID()}::uuid, ${order.id}::uuid, 'COLLECTION', ${order.totalXaf}, ${body.operator}::"PaymentOperator", ${body.msisdn}, 'OPEN', ${now}, ${now})
      ON CONFLICT ("orderId", "purpose") WHERE "purpose" = 'COLLECTION' DO NOTHING`;
    const [intent] = await tx.$queryRaw<IntentRow[]>`
      SELECT "id", "amountXaf", "operator"::text AS "operator", "msisdn" FROM "PaymentIntent"
      WHERE "orderId" = ${order.id}::uuid AND "purpose" = 'COLLECTION' FOR UPDATE`;
    if (!intent) throw new Error(`Order ${order.ref}: its collection intent vanished under its lock`);
    return intent;
  }

  private async latestOperation(tx: Prisma.TransactionClient, intentId: string): Promise<OperationRow | null> {
    return tx.providerOperation.findFirst({ where: { intentId }, orderBy: { createdAt: 'desc' }, select: { id: true, state: true, orderOutcome: true, raw: true } });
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
        this.reporter.capture(error, { source: 'payment', errorCode: 'PROVIDER_ERROR' });
        this.logger.error(`Payment operation ${operationId}: collect failed (${error instanceof Error ? error.name : typeof error})`);
      }
      answer = 'unreachable' as const;
    }
    await this.book.afterCollect(operationId, answer, new Date());
  }
}
