import { Injectable, Logger } from '@nestjs/common';
import { AuditService, SYSTEM_ACTOR_ID } from '../audit/public/index.js';
import { ErrorReporter } from '../common/reporting/error-reporter.js';
import { Prisma } from '../generated/prisma/client.js';
import type { PaymentOrderOutcome, ProviderOperationState } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { databaseNow } from './database-clock.js';
import { dialUntilOf } from './dial-code.js';
import { type OperationStep, stepAfterCollect, storedAnswer } from './operation-step.js';
import { nextPollAt, SENDING_STALE_AFTER_MS } from './poll-schedule.js';
import type { ProviderAnswer } from './provider/normalise.js';

/** Waits before writing `collect`'s answer again: a lost IDOPER is money nobody can follow. Under 5 s in all, the reader is waiting. */
export const WRITE_RETRY_MS = [200, 1_000, 3_000] as const;

/** An answer that is ours to fix, or that we cannot read: its kind only, never a number, a URL or a token. */
export class ProviderAnswerProblem extends Error {
  constructor(kind: string) {
    super(`payment provider answered: ${kind}`);
    this.name = 'ProviderAnswerProblem';
  }
}

/** What the owner must know of an operation and no answer says: its code only (`errorCode`). */
export class PaymentOperationProblem extends Error {
  constructor(code: string) {
    super(`payment operation: ${code}`);
    this.name = 'PaymentOperationProblem';
  }
}

/** `IDOPER-…`: bare digits would leave the logs and Sentry scrubbed as a phone number. */
const refOf = (idoper: string | undefined) => (idoper ? `IDOPER-${idoper}` : undefined);

/** An operation read under its locks, with what its payment is for. */
export type LockedOperation = {
  id: string;
  intentId: string;
  state: ProviderOperationState;
  raw: Prisma.JsonValue;
  createdAt: Date;
  settledAt: Date | null;
  orderOutcome: PaymentOrderOutcome | null;
  orderId: string;
  orderRef: string;
  /** When the order's books stop being held; null once it no longer awaits its payment. */
  heldUntil: Date | null;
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
   * final; no answer: `UNKNOWN`, never sent again (G9). The answer is only in our hands: a write that
   * fails is tried again (it changes nothing twice), and the last failure leaves the operation's id
   * and its IDOPER in the logs and in Sentry, for the owner to follow by hand (08-09). An IDOPER
   * another operation already follows is not written again: this one is `UNKNOWN`, with its own alert.
   * It does not throw: the phone may be ringing, and the row still says so.
   */
  async afterCollect(operationId: string, answer: ProviderAnswer | 'unreachable', now: Date): Promise<void> {
    let step = stepAfterCollect(answer);
    if (step.report) this.report(operationId, answer);
    for (let tried = 0; ; tried++) {
      try {
        if (await this.writeCollected(operationId, answer, step, now)) this.alert(operationId, 'PROVIDER_DIAL_CODE_UNUSABLE', step.idoper);
        return;
      } catch (error) {
        // The only unique value this write sets is the IDOPER.
        if (step.to === 'ACCEPTED' && error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          step = { ...step, to: 'UNKNOWN' };
          this.alert(operationId, 'PAYMENT_IDOPER_TAKEN', step.idoper);
          continue;
        }
        const wait = WRITE_RETRY_MS[tried];
        if (wait === undefined) return this.answerLost(operationId, step, error);
        this.logger.warn(`Payment operation ${operationId}: its answer could not be written, trying again (${error instanceof Error ? error.name : typeof error})`);
        await new Promise((resolve) => setTimeout(resolve, wait));
      }
    }
  }

  private answerLost(operationId: string, step: OperationStep, error: unknown): void {
    const providerRef = refOf(step.idoper);
    this.logger.error(`Payment operation ${operationId}: the provider's answer (${step.to}, ${providerRef ?? 'no IDOPER'}) could not be written (${error instanceof Error ? error.name : typeof error})`);
    this.reporter.capture(new PaymentOperationProblem('PAYMENT_ANSWER_LOST'), { source: 'payment', errorCode: 'PAYMENT_ANSWER_LOST', operationId, ...(providerRef ? { providerRef } : {}) });
  }

  /** True when an Orange payment was inserted with no code its reader may dial: the owner is told. */
  private async writeCollected(operationId: string, answer: ProviderAnswer | 'unreachable', step: OperationStep, now: Date): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const operation = await this.lock(tx, operationId);
      if (!operation || (operation.state !== 'SENDING' && operation.state !== 'UNKNOWN')) return false;
      const raw = storedAnswer(answer);
      if (step.to === 'ACCEPTED') {
        const orange = answer !== 'unreachable' && answer.kind === 'accepted' ? answer.orange : undefined;
        // An Orange answer is an Orange payment, whatever it was sent as; its code only for the amount asked.
        const isOrange = orange !== undefined || operation.operator === 'ORANGE';
        const code = orange && orange.amountXaf === operation.amountXaf ? orange.code : null;
        const dial = orange && code && operation.heldUntil ? { dialCode: code, dialUntil: dialUntilOf(operation.createdAt, orange.validationSec, operation.heldUntil) } : {};
        await tx.providerOperation.update({ where: { id: operationId }, data: { state: 'ACCEPTED', idoper: step.idoper, raw, nextPollAt: nextPollAt(operation.createdAt, now, operation.heldUntil), ...dial } });
        if (orange) await tx.paymentIntent.update({ where: { id: operation.intentId }, data: { operator: 'ORANGE' } });
        return isOrange && !code;
      } else if (step.to === 'CANCELLED') {
        // The database's time: the wait after a 600 is counted from it (story 08-11).
        await this.fail(tx, operation, raw, await databaseNow(tx));
      } else {
        await tx.providerOperation.update({ where: { id: operationId }, data: { state: 'UNKNOWN', raw, nextPollAt: null } });
      }
      return false;
    });
  }

  /** A crash between the `SENDING` row and the provider's answer: nobody knows, so `UNKNOWN`, and the owner is told of each. */
  async giveUpStaleSending(now: Date): Promise<void> {
    const stale = await this.prisma.providerOperation.updateManyAndReturn({
      // Collections only: a payout's stale call stops the money going out (`DisbursementBook`, story 08-14).
      where: { kind: 'COLLECT', state: 'SENDING', createdAt: { lte: new Date(now.getTime() - SENDING_STALE_AFTER_MS) } },
      data: { state: 'UNKNOWN', nextPollAt: null, raw: storedAnswer('unreachable') },
      select: { id: true },
    });
    for (const { id } of stale) this.alert(id, 'PAYMENT_SENDING_STALE');
  }

  /** What the owner must know of an operation: said once, when it becomes so. Never a number nor a code. */
  alert(operationId: string, errorCode: 'PAYMENT_SENDING_STALE' | 'PAYMENT_REQUIRES_REVIEW' | 'PAYMENT_IDOPER_TAKEN' | 'PROVIDER_DIAL_CODE_UNUSABLE', idoper?: string): void {
    const providerRef = refOf(idoper);
    this.logger.warn(`Payment operation ${operationId}: ${errorCode}${providerRef ? ` (${providerRef})` : ''}`);
    this.reporter.capture(new PaymentOperationProblem(errorCode), { source: 'payment', errorCode, operationId, ...(providerRef ? { providerRef } : {}) });
  }

  /** Final, nothing taken: the reader may try again. */
  async fail(tx: Prisma.TransactionClient, operation: LockedOperation, raw: Prisma.InputJsonObject & { kind: string }, now: Date): Promise<void> {
    await tx.providerOperation.update({ where: { id: operation.id }, data: { state: 'CANCELLED', raw, settledAt: now, nextPollAt: null, dialCode: null } });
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

  /**
   * « Payer quand même » (story 08-11), by the reader, in the transaction of the operation it let go:
   * the refused one of this order, the other order's request, when there was one. Never the number.
   */
  journalConfirmed(
    tx: Prisma.TransactionClient,
    actorId: string,
    order: { id: string; ref: string; totalXaf: number },
    confirmed: { operationId: string; refusedOperationId?: string; other: { orderRef: string; state: string } | null },
  ): Promise<void> {
    const { operationId, refusedOperationId, other } = confirmed;
    return this.audit.record(tx, {
      actorId,
      action: 'PAYMENT_DUPLICATE_CONFIRMED',
      subjectType: 'Order',
      subjectId: order.id,
      after: {
        orderRef: order.ref,
        amountXaf: order.totalXaf,
        operationId,
        ...(refusedOperationId ? { refusedOperationId } : {}),
        ...(other ? { otherOrderRef: other.orderRef, otherState: other.state } : {}),
      },
    });
  }

  /** A collection's operation under its intent's lock, then its own; null for a payout's (story 08-14). */
  async lock(tx: Prisma.TransactionClient, operationId: string): Promise<LockedOperation | null> {
    const found = await tx.providerOperation.findUnique({ where: { id: operationId }, select: { intentId: true } });
    if (!found?.intentId) return null;
    await tx.$queryRaw`SELECT "id" FROM "PaymentIntent" WHERE "id" = ${found.intentId}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "ProviderOperation" WHERE "id" = ${operationId}::uuid FOR UPDATE`;
    // Read once locked: what another transaction committed meanwhile is seen.
    const row = await tx.providerOperation.findUniqueOrThrow({
      where: { id: operationId },
      select: { id: true, intentId: true, state: true, raw: true, createdAt: true, settledAt: true, orderOutcome: true, intent: { select: { orderId: true, amountXaf: true, operator: true, order: { select: { ref: true, status: true, holdExpiresAt: true } } } } },
    });
    const { intent, intentId, ...rest } = row;
    if (!intent || !intentId) return null;
    const operation = { ...rest, intentId };
    return { ...operation, orderId: intent.orderId, orderRef: intent.order.ref, heldUntil: intent.order.status === 'PENDING_PAYMENT' ? intent.order.holdExpiresAt : null, amountXaf: intent.amountXaf, operator: intent.operator };
  }

  /** An answer that is ours to fix or unreadable: logged and sent to Sentry, by its kind. */
  report(operationId: string, answer: ProviderAnswer | 'unreachable'): void {
    const odd = answer === 'unreachable' ? undefined : answer.kind === 'unknown' ? answer.raw : answer.kind === 'accepted' || answer.kind === 'duplicate' ? answer.unexpected : undefined;
    const kind = odd && answer !== 'unreachable' && answer.kind !== 'unknown' ? `${answer.kind}_unexpected` : storedAnswer(answer).kind;
    const etat = odd ? ` (route ${odd.route}, ETAT ${odd.etat ?? 'none'}, ${odd.codeInterpretation ?? 'no interpretation'})` : '';
    this.logger.error(`Payment operation ${operationId}: the provider answered ${kind}${etat}`);
    // Sentry keeps an error's type and code only (`reportableError`): the kind travels as the code.
    this.reporter.capture(new ProviderAnswerProblem(kind), { source: 'payment', errorCode: `PROVIDER_${kind.toUpperCase()}`, operationId });
  }
}
