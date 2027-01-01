import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import type { PaymentOrderOutcome } from '../generated/prisma/enums.js';
import { Ledger } from '../ledger/public/index.js';
import { OrderPayments } from '../orders/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { bookCollection } from './collection-booking.js';
import { OperationBook } from './operation-book.js';
import { type OperationStep, stepAfterStatus, storedAnswer } from './operation-step.js';
import { answerKindOf, POLLED_OPERATION_STATES } from './payment-state.js';
import { nextPollAt } from './poll-schedule.js';
import type { ProviderAnswer } from './provider/normalise.js';

/** Waits before a status read's answer is written again: a passing failure must not cost a paid order its reservation. */
export const SETTLE_RETRY_MS = [200, 1_000] as const;

/**
 * What a status read changes (story 08-01): the one place of `payments` that pays an order, held by
 * the polling job alone (rule A4: no controller reaches it, `mark-paid.e2e-spec.ts`).
 */
@Injectable()
export class PaymentSettlement {
  private readonly logger = new Logger(PaymentSettlement.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrderPayments,
    private readonly book: OperationBook,
    private readonly ledger: Ledger,
  ) {}

  /**
   * A status read's answer. Paid: the operation, the intent, the order (`markPaidIn`), the journal
   * line and the money's ledger entry (`bookCollection`, story 08-04) are one unit of work; an order
   * that can no longer be paid keeps why (`orderOutcome`), gets a `PAYMENT_UNMATCHED` line and has
   * its money set aside, for 08-07 to refund. So does an order something else had already paid
   * (`ALREADY_PAID`): this money bought nothing.
   * Not final: read again later (`poll-schedule.ts`), past 24 h the owner's review (08-09). A
   * transaction that fails changed nothing: it is tried again, then its error is the caller's. When
   * only its answer was lost, the next try finds what the lost one wrote and does what it left: tells
   * the shop (this very settlement, `settledAt`), or alerts the owner of the move to review.
   */
  async afterStatus(operationId: string, answer: ProviderAnswer | 'unreachable', now: Date): Promise<void> {
    const step = stepAfterStatus(answer);
    const left = { tell: (): void => undefined, review: false };
    const { tell, repeated, review } = await this.written(operationId, () => this.prisma.$transaction((tx) => this.settle(tx, operationId, answer, step, now, left)));
    tell();
    // Said once per answer, not at every read of the same operation.
    if (step.report && !repeated) this.book.report(operationId, answer);
    if (review) this.book.alert(operationId, 'PAYMENT_REQUIRES_REVIEW');
  }

  private async written<T>(operationId: string, write: () => Promise<T>): Promise<T> {
    for (const wait of SETTLE_RETRY_MS) {
      try {
        return await write();
      } catch (error) {
        this.logger.warn(`Payment operation ${operationId}: its status could not be written, trying again (${error instanceof Error ? error.name : typeof error})`);
        await new Promise((resolve) => setTimeout(resolve, wait));
      }
    }
    return write();
  }

  private async settle(
    tx: Prisma.TransactionClient,
    operationId: string,
    answer: ProviderAnswer | 'unreachable',
    step: OperationStep,
    now: Date,
    /** The shop's email and the owner's alert as the last try left them. */
    left: { tell: () => void; review: boolean },
  ): Promise<{ tell: () => void; repeated: boolean; review: boolean }> {
    const nothing = { tell: () => undefined, repeated: true, review: false };
    const operation = await this.book.lock(tx, operationId);
    if (operation?.state === 'SUCCEEDED' && operation.orderOutcome === 'PAID' && operation.settledAt?.getTime() === now.getTime()) return { ...nothing, tell: left.tell };
    if (operation?.state === 'REQUIRES_REVIEW' && left.review) return { ...nothing, review: true };
    if (!operation || !(POLLED_OPERATION_STATES as readonly string[]).includes(operation.state)) return nothing;
    const raw = storedAnswer(answer);
    const repeated = answerKindOf(operation.raw) === raw.kind;
    const read = { raw, attempts: { increment: 1 } };

    if (step.to === 'SUCCEEDED') {
      const { result, moved, tell } = await this.orders.markPaidIn(tx, operation.orderId, now);
      left.tell = tell;
      const orderOutcome: PaymentOrderOutcome = !result.ok ? result.reason : moved ? 'PAID' : 'ALREADY_PAID';
      await tx.providerOperation.update({ where: { id: operationId }, data: { ...read, state: 'SUCCEEDED', orderOutcome, settledAt: now, nextPollAt: null, dialCode: null } });
      await tx.paymentIntent.update({ where: { id: operation.intentId }, data: { status: 'SUCCEEDED' } });
      await this.book.journal(tx, operation, orderOutcome === 'PAID' ? 'PAYMENT_SUCCEEDED' : 'PAYMENT_UNMATCHED', orderOutcome === 'PAID' ? {} : { orderOutcome });
      // Last, so its locks are the last taken: the database checks the entry's balance at this commit.
      await bookCollection(tx, this.ledger, { operationId, orderId: operation.orderId, amountXaf: operation.amountXaf, outcome: orderOutcome, at: now });
      return { tell, repeated, review: false };
    }
    if (step.to === 'CANCELLED') {
      await tx.providerOperation.update({ where: { id: operationId }, data: { attempts: { increment: 1 } } });
      await this.book.fail(tx, operation, raw, now);
      return { tell: () => undefined, repeated, review: false };
    }
    const next = nextPollAt(operation.createdAt, now, operation.heldUntil);
    left.review = next === null;
    await tx.providerOperation.update({
      where: { id: operationId },
      // Under review, nobody is waiting to dial: the code goes.
      data: { ...read, state: next === null ? 'REQUIRES_REVIEW' : step.to === 'PENDING' ? 'PENDING' : operation.state, nextPollAt: next, ...(next === null ? { dialCode: null } : {}) },
    });
    return { tell: () => undefined, repeated, review: left.review };
  }
}
