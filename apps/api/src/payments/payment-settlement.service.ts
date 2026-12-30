import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import type { PaymentOrderOutcome } from '../generated/prisma/enums.js';
import { OrderPayments } from '../orders/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OperationBook } from './operation-book.js';
import { type OperationStep, stepAfterStatus, storedAnswer } from './operation-step.js';
import { answerKindOf, POLLED_OPERATION_STATES } from './payment-state.js';
import { nextPollAt } from './poll-schedule.js';
import type { ProviderAnswer } from './provider/normalise.js';

/**
 * What a status read changes (story 08-01): the one place of `payments` that pays an order, held by
 * the polling job alone (rule A4: no controller reaches it, `mark-paid.e2e-spec.ts`).
 */
@Injectable()
export class PaymentSettlement {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrderPayments,
    private readonly book: OperationBook,
  ) {}

  /**
   * A status read's answer. Paid: the operation, the intent, the order (`markPaidIn`) and the
   * journal line are one unit of work; an order that can no longer be paid keeps why
   * (`orderOutcome`) and gets a `PAYMENT_UNMATCHED` line, for 08-04 / 08-07 to book and refund. So
   * does an order something else had already paid (`ALREADY_PAID`): this money bought nothing.
   * Not final: read again later (`poll-schedule.ts`), past 24 h the owner's review (08-09).
   */
  async afterStatus(operationId: string, answer: ProviderAnswer | 'unreachable', now: Date): Promise<void> {
    const step = stepAfterStatus(answer);
    const { tell, repeated, review } = await this.prisma.$transaction((tx) => this.settle(tx, operationId, answer, step, now));
    tell();
    // Said once per answer, not at every read of the same operation.
    if (step.report && !repeated) this.book.report(operationId, answer);
    if (review) this.book.alert(operationId, 'PAYMENT_REQUIRES_REVIEW');
  }

  private async settle(
    tx: Prisma.TransactionClient,
    operationId: string,
    answer: ProviderAnswer | 'unreachable',
    step: OperationStep,
    now: Date,
  ): Promise<{ tell: () => void; repeated: boolean; review: boolean }> {
    const nothing = { tell: () => undefined, repeated: true, review: false };
    const operation = await this.book.lock(tx, operationId);
    if (!operation || !(POLLED_OPERATION_STATES as readonly string[]).includes(operation.state)) return nothing;
    const raw = storedAnswer(answer);
    const repeated = answerKindOf(operation.raw) === raw.kind;
    const read = { raw, attempts: { increment: 1 } };

    if (step.to === 'SUCCEEDED') {
      const { result, moved, tell } = await this.orders.markPaidIn(tx, operation.orderId, now);
      const orderOutcome: PaymentOrderOutcome = !result.ok ? result.reason : moved ? 'PAID' : 'ALREADY_PAID';
      await tx.providerOperation.update({ where: { id: operationId }, data: { ...read, state: 'SUCCEEDED', orderOutcome, settledAt: now, nextPollAt: null } });
      await tx.paymentIntent.update({ where: { id: operation.intentId }, data: { status: 'SUCCEEDED' } });
      await this.book.journal(tx, operation, orderOutcome === 'PAID' ? 'PAYMENT_SUCCEEDED' : 'PAYMENT_UNMATCHED', orderOutcome === 'PAID' ? {} : { orderOutcome });
      return { tell, repeated, review: false };
    }
    if (step.to === 'CANCELLED') {
      await tx.providerOperation.update({ where: { id: operationId }, data: { attempts: { increment: 1 } } });
      await this.book.fail(tx, operation, raw, now);
      return { tell: () => undefined, repeated, review: false };
    }
    const next = nextPollAt(operation.createdAt, now);
    await tx.providerOperation.update({
      where: { id: operationId },
      data: { ...read, state: next === null ? 'REQUIRES_REVIEW' : step.to === 'PENDING' ? 'PENDING' : operation.state, nextPollAt: next },
    });
    return { tell: () => undefined, repeated, review: next === null };
  }
}
