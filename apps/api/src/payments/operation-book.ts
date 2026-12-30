import { Injectable, Logger } from '@nestjs/common';
import { AuditService, SYSTEM_ACTOR_ID } from '../audit/public/index.js';
import { ErrorReporter } from '../common/reporting/error-reporter.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { ProviderOperationState } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { stepAfterCollect, storedAnswer } from './operation-step.js';
import { nextPollAt, SENDING_STALE_AFTER_MS } from './poll-schedule.js';
import type { ProviderAnswer } from './provider/normalise.js';

/** An answer that is ours to fix, or that we cannot read: its kind only, never a number, a URL or a token. */
export class ProviderAnswerProblem extends Error {
  constructor(kind: string) {
    super(`payment provider answered: ${kind}`);
    this.name = 'ProviderAnswerProblem';
  }
}

/** An operation read under its locks, with what its payment is for. */
export type LockedOperation = {
  id: string;
  intentId: string;
  state: ProviderOperationState;
  raw: Prisma.JsonValue;
  createdAt: Date;
  orderId: string;
  orderRef: string;
  amountXaf: number;
  operator: string;
};

/**
 * Writes an operation's answers (story 08-01), each under the row locks of its intent then itself
 * (then the order's, in `PaymentSettlement`), always in that order, so « Payer », the polling job
 * and a second instance queue rather than cross. An operation already final is never moved again.
 * It never holds `OrderPayments`: « Payer » reaches this class, and no route may reach `markPaid`
 * (rule A4, `mark-paid.e2e-spec.ts`); a success is written by `PaymentSettlement`, for the job only.
 */
@Injectable()
export class OperationBook {
  private readonly logger = new Logger(OperationBook.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly reporter: ErrorReporter,
  ) {}

  /**
   * `collect`'s answer for an operation still `SENDING` (or already given up as `UNKNOWN`: an answer
   * that came at last is worth more than none). Accepted: followed by the job; nothing created:
   * final; no answer: `UNKNOWN`, never sent again (G9).
   */
  async afterCollect(operationId: string, answer: ProviderAnswer | 'unreachable', now: Date): Promise<void> {
    const step = stepAfterCollect(answer);
    await this.prisma.$transaction(async (tx) => {
      const operation = await this.lock(tx, operationId);
      if (!operation || (operation.state !== 'SENDING' && operation.state !== 'UNKNOWN')) return;
      const raw = storedAnswer(answer);
      if (step.to === 'ACCEPTED') {
        await tx.providerOperation.update({ where: { id: operationId }, data: { state: 'ACCEPTED', idoper: step.idoper, raw, nextPollAt: nextPollAt(operation.createdAt, now) } });
      } else if (step.to === 'CANCELLED') {
        await this.fail(tx, operation, raw, now);
      } else {
        await tx.providerOperation.update({ where: { id: operationId }, data: { state: 'UNKNOWN', raw, nextPollAt: null } });
      }
    });
    if (step.report) this.report(operationId, answer);
  }

  /** A crash between the `SENDING` row and the provider's answer: nobody knows, so `UNKNOWN`. How many. */
  async giveUpStaleSending(now: Date): Promise<number> {
    const { count } = await this.prisma.providerOperation.updateMany({
      where: { state: 'SENDING', createdAt: { lte: new Date(now.getTime() - SENDING_STALE_AFTER_MS) } },
      data: { state: 'UNKNOWN', nextPollAt: null, raw: storedAnswer('unreachable') },
    });
    return count;
  }

  /** Final, nothing taken: the reader may try again. */
  async fail(tx: Prisma.TransactionClient, operation: LockedOperation, raw: Prisma.InputJsonObject & { kind: string }, now: Date): Promise<void> {
    await tx.providerOperation.update({ where: { id: operation.id }, data: { state: 'CANCELLED', raw, settledAt: now, nextPollAt: null } });
    await tx.paymentIntent.update({ where: { id: operation.intentId }, data: { status: 'FAILED' } });
    await this.journal(tx, operation, 'PAYMENT_FAILED', { cause: raw.kind });
  }

  /** The journal's line, about the order, written by the system: never the payer's number. */
  journal(tx: Prisma.TransactionClient, operation: LockedOperation, action: 'PAYMENT_SUCCEEDED' | 'PAYMENT_FAILED' | 'PAYMENT_UNMATCHED', more: Record<string, string>): Promise<void> {
    return this.audit.record(tx, {
      actorId: SYSTEM_ACTOR_ID,
      action,
      subjectType: 'Order',
      subjectId: operation.orderId,
      after: { orderRef: operation.orderRef, amountXaf: operation.amountXaf, operator: operation.operator, operationId: operation.id, ...more },
    });
  }

  /** The operation under its intent's lock, then its own. */
  async lock(tx: Prisma.TransactionClient, operationId: string): Promise<LockedOperation | null> {
    const found = await tx.providerOperation.findUnique({ where: { id: operationId }, select: { intentId: true } });
    if (!found) return null;
    await tx.$queryRaw`SELECT "id" FROM "PaymentIntent" WHERE "id" = ${found.intentId}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "ProviderOperation" WHERE "id" = ${operationId}::uuid FOR UPDATE`;
    // Read once locked: what another transaction committed meanwhile is seen.
    const row = await tx.providerOperation.findUniqueOrThrow({
      where: { id: operationId },
      select: { id: true, intentId: true, state: true, raw: true, createdAt: true, intent: { select: { orderId: true, amountXaf: true, operator: true, order: { select: { ref: true } } } } },
    });
    const { intent, ...operation } = row;
    return { ...operation, orderId: intent.orderId, orderRef: intent.order.ref, amountXaf: intent.amountXaf, operator: intent.operator };
  }

  /** An answer that is ours to fix or unreadable: logged and sent to Sentry, by its kind. */
  report(operationId: string, answer: ProviderAnswer | 'unreachable'): void {
    const { kind } = storedAnswer(answer);
    const etat = answer !== 'unreachable' && answer.kind === 'unknown' ? ` (route ${answer.raw.route}, ETAT ${answer.raw.etat ?? 'none'}, ${answer.raw.codeInterpretation ?? 'no interpretation'})` : '';
    this.logger.error(`Payment operation ${operationId}: the provider answered ${kind}${etat}`);
    // Sentry keeps an error's type and code only (`reportableError`): the kind travels as the code.
    this.reporter.capture(new ProviderAnswerProblem(kind), { source: 'payment', errorCode: `PROVIDER_${kind.toUpperCase()}` });
  }
}
