import { Injectable, Logger } from '@nestjs/common';
import { AuditService, SYSTEM_ACTOR_ID } from '../../audit/public/index.js';
import { ErrorReporter } from '../../common/reporting/error-reporter.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { DisbursementStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { databaseNow } from '../database-clock.js';
import { OperationBook, PaymentOperationProblem, WRITE_RETRY_MS } from '../operation-book.js';
import { stepAfterStatus, storedAnswer } from '../operation-step.js';
import { answerKindOf } from '../payment-state.js';
import { nextPollAt, SENDING_STALE_AFTER_MS } from '../poll-schedule.js';
import type { ProviderAnswer } from '../provider/normalise.js';
import { type DisbursementHook, DisbursementHooks, type DisbursementOutcome } from './disbursement-hooks.js';
import { type AnswerDecision, decideAnswer, type DisburseAnswer, type GateStopCode, type Next, nextPiece, nextStatus, NO_PIECE_WAIT_MS, paidOf, TWIN_WINDOW_MS } from './disbursement-rule.js';

/** The one row of `MoneyOutGate` (a CHECK), written by the migration. */
export const MONEY_OUT_GATE_ID = 'c0ffee00-0814-4000-8000-000000000001';

/** A test adds an offset to the database's time; the job reads it as it is. */
export type Clock = (databaseTime: Date) => Date;
export const DATABASE_CLOCK: Clock = (time) => time;

/** After a hook that threw: the row is not tried again before, so it holds up no other. */
const HOOK_RETRY_MS = 5 * 60_000;
/** A claimed status read is due again then, should the process die before its answer is written. */
const READ_LEASE_MS = 75_000;
/** The window of the day's limit. */
const DAY_MS = 24 * 3_600_000;
/** What lasts is reported again this often. */
const REMIND_EVERY_MS = 24 * 3_600_000;
/** Queued for longer than this past its time: the owner is told. */
const LATE_AFTER_MS = 2 * 3_600_000;
/** A number keeps its last two digits this long after the end. */
const MASK_AFTER_MS = 30 * 24 * 3_600_000;
const BATCH = 100;

export type Gate = { stoppedAt: Date | null; stopCode: string | null; alertedAt: Date | null };

/** The gate under its row lock; null when the row is missing, which reads as stopped. */
export async function lockGate(tx: Prisma.TransactionClient): Promise<Gate | null> {
  const [gate] = await tx.$queryRaw<Gate[]>`SELECT "stoppedAt", "stopCode", "alertedAt" FROM "MoneyOutGate" WHERE "id" = ${MONEY_OUT_GATE_ID}::uuid FOR UPDATE`;
  return gate ?? null;
}

const lockDisbursement = (tx: Prisma.TransactionClient, id: string) => tx.$queryRaw`SELECT "id" FROM "Disbursement" WHERE "id" = ${id}::uuid FOR UPDATE`;
const lockOperation = (tx: Prisma.TransactionClient, id: string) => tx.$queryRaw`SELECT "id" FROM "ProviderOperation" WHERE "id" = ${id}::uuid FOR UPDATE`;
const after = (time: Date, ms: number) => new Date(time.getTime() + ms);
const nameOf = (error: unknown) => (error instanceof Error ? error.name : typeof error);

/** A hook that threw, or a kind without one. */
class HookFailed extends Error {
  constructor(readonly thrown: unknown) {
    super('disbursement hook failed');
  }
}

async function hooked<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    throw new HookFailed(error);
  }
}

/** A call about to be made: its operation is committed `SENDING`. */
export type Taken = { disbursementId: string; operationId: string; msisdn: string; amountXaf: number; committedAt: number };
/** What one try to send gave. */
export type Turn = { kind: 'send'; taken: Taken } | { kind: 'held'; id: string } | { kind: 'passed' } | { kind: 'done' };
export type Claimed = { id: string; idoper: string; disbursementId: string };

/**
 * Every write of the money going out's job (story 08-14). Locks, in this order: the gate, the
 * disbursement, its operations, then the hook's own rows. No provider call happens inside a
 * transaction. What MMGate answers is written first (`writeAnswer`, `writeStatus`), its consequences
 * apart (`end`): a hook that throws never costs an IDOPER. A log line or a report names a row by its
 * id, never a number.
 */
@Injectable()
export class DisbursementBook {
  private readonly logger = new Logger(DisbursementBook.name);
  /** A missing gate cannot remember it was reported: this process does. */
  private gateMissingToldAt = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly reporter: ErrorReporter,
    private readonly hooks: DisbursementHooks,
    private readonly operations: OperationBook,
  ) {}

  private async now(tx: Prisma.TransactionClient, clock: Clock): Promise<Date> {
    return clock(await databaseNow(tx));
  }

  /** Stops the money going out, once: one journal line, and the report of the next run. Holds the gate's lock. */
  private async stop(tx: Prisma.TransactionClient, code: GateStopCode, now: Date, operationId?: string): Promise<void> {
    const { count } = await tx.moneyOutGate.updateMany({ where: { id: MONEY_OUT_GATE_ID, stoppedAt: null }, data: { stoppedAt: now, stopCode: code, alertedAt: null } });
    if (count === 0) return;
    this.logger.warn(`Money going out stopped: ${code}`);
    await this.audit.record(tx, {
      actorId: SYSTEM_ACTOR_ID,
      action: 'MONEY_OUT_STOPPED',
      subjectType: 'MoneyOutGate',
      subjectId: MONEY_OUT_GATE_ID,
      after: { cause: code, ...(operationId ? { operationId } : {}) },
    });
  }

  async stopGate(code: GateStopCode, clock: Clock): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await lockGate(tx);
      await this.stop(tx, code, await this.now(tx, clock));
    });
  }

  /** A crash between the `SENDING` row and the answer: nobody knows whether money left. Never sent again; everything stops. */
  async giveUpStaleSending(clock: Clock): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await lockGate(tx);
      const now = await this.now(tx, clock);
      const stale = await tx.providerOperation.updateManyAndReturn({
        where: { kind: 'DISBURSE', state: 'SENDING', createdAt: { lte: after(now, -SENDING_STALE_AFTER_MS) } },
        data: { state: 'UNKNOWN', nextPollAt: null, raw: storedAnswer('unreachable') },
        select: { id: true },
      });
      if (!stale[0]) return;
      for (const { id } of stale) this.logger.warn(`Payout operation ${id}: its call was never answered`);
      await this.stop(tx, 'UNKNOWN_ANSWER', now, stale[0].id);
    });
  }

  /** The next payout operation whose status is due at `due`, held for the read; null when none is left. */
  async claimRead(due: Date): Promise<Claimed | null> {
    const [row] = await this.prisma.$queryRaw<Claimed[]>`
      UPDATE "ProviderOperation" SET "nextPollAt" = ${after(due, READ_LEASE_MS)}
      WHERE "id" = (
        SELECT "id" FROM "ProviderOperation"
        WHERE "kind" = 'DISBURSE' AND "state" IN ('ACCEPTED', 'PENDING') AND "idoper" IS NOT NULL AND "nextPollAt" <= ${due}
        ORDER BY "nextPollAt" FOR UPDATE SKIP LOCKED LIMIT 1)
      RETURNING "id", "idoper", "disbursementId"`;
    return row ?? null;
  }

  async timeOf(clock: Clock): Promise<Date> {
    return this.now(this.prisma, clock);
  }

  /** A status read's answer on its operation, nothing else: `end` draws what follows. */
  async writeStatus(operationId: string, disbursementId: string, answer: ProviderAnswer | 'unreachable', clock: Clock): Promise<void> {
    const step = stepAfterStatus(answer);
    const raw = storedAnswer(answer);
    const report = await this.prisma.$transaction(async (tx) => {
      await lockDisbursement(tx, disbursementId);
      await lockOperation(tx, operationId);
      const operation = await tx.providerOperation.findUniqueOrThrow({ where: { id: operationId }, select: { state: true, raw: true, createdAt: true } });
      // Another read, or another instance, ended it: nothing moves a final operation.
      if (operation.state !== 'ACCEPTED' && operation.state !== 'PENDING') return false;
      const now = await this.now(tx, clock);
      const read = { raw, attempts: { increment: 1 } };
      if (step.to === 'SUCCEEDED' || step.to === 'CANCELLED') {
        await tx.providerOperation.update({ where: { id: operationId }, data: { ...read, state: step.to, settledAt: now, nextPollAt: null } });
      } else {
        const next = nextPollAt(operation.createdAt, now);
        await tx.providerOperation.update({ where: { id: operationId }, data: { ...read, state: next === null ? 'REQUIRES_REVIEW' : step.to === 'PENDING' ? 'PENDING' : operation.state, nextPollAt: next } });
      }
      // Said once per answer, not at every read of the same operation.
      return step.report && answerKindOf(operation.raw) !== raw.kind;
    });
    if (report) this.operations.report(operationId, answer);
  }

  /**
   * `disburse`'s answer on its operation (from `SENDING`, or `UNKNOWN` when it comes late), and the
   * gate's stop when it asks one. No hook here: an IDOPER is written whatever the origin does. The
   * write is tried again; past the last try the operation's id and IDOPER are left in the logs and
   * in Sentry, and the row stays `SENDING` until it is given up as unknown.
   */
  async writeAnswer(operationId: string, disbursementId: string, answer: DisburseAnswer, clock: Clock): Promise<void> {
    const idoper = typeof answer !== 'string' && answer.kind === 'accepted' ? answer.idoper : undefined;
    let taken: AnswerDecision | undefined;
    for (let tried = 0; ; tried++) {
      try {
        const { decision, written } = await this.prisma.$transaction((tx) => this.answerIn(tx, operationId, disbursementId, answer, taken, tried > 0, clock));
        if (written === 'lost') this.answerLost(operationId, decision.to, idoper);
        else if (decision.report && answer !== 'not_called') this.operations.report(operationId, answer);
        return;
      } catch (error) {
        // The only unique value this write sets is the IDOPER: another operation follows it already.
        if (idoper && !taken && error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          taken = { to: 'UNKNOWN', stop: 'UNKNOWN_ANSWER', report: false };
          this.operations.alert(operationId, 'PAYMENT_IDOPER_TAKEN', idoper);
          continue;
        }
        const wait = WRITE_RETRY_MS[tried];
        if (wait === undefined) return this.answerLost(operationId, idoper ? 'ACCEPTED' : 'UNKNOWN', idoper, error);
        this.logger.warn(`Payout operation ${operationId}: its answer could not be written, trying again (${nameOf(error)})`);
        await new Promise((resolve) => setTimeout(resolve, wait));
      }
    }
  }

  private async answerIn(
    tx: Prisma.TransactionClient,
    operationId: string,
    disbursementId: string,
    answer: DisburseAnswer,
    taken: AnswerDecision | undefined,
    retried: boolean,
    clock: Clock,
  ): Promise<{ decision: AnswerDecision; written: 'now' | 'before' | 'lost' }> {
    await lockGate(tx);
    await lockDisbursement(tx, disbursementId);
    await lockOperation(tx, operationId);
    const operation = await tx.providerOperation.findUniqueOrThrow({ where: { id: operationId }, select: { state: true, idoper: true, raw: true, createdAt: true, amountXaf: true, disbursement: { select: { msisdn: true } } } });
    const now = await this.now(tx, clock);
    const plain = typeof answer !== 'string' && answer.kind === 'duplicate' && !answer.unexpected;
    const twin = plain && (await this.knownTwin(tx, operationId, operation.disbursement!.msisdn, operation.amountXaf!, now));
    const decision = taken ?? decideAnswer(answer, twin);
    const raw = answer === 'not_called' ? { kind: 'not_called' } : storedAnswer(answer);
    if (operation.state !== 'SENDING' && operation.state !== 'UNKNOWN') {
      // A lost commit's own write, seen by the next try; anything else is an answer we cannot keep.
      const ours = retried && (decision.idoper ? operation.idoper === decision.idoper : operation.state === decision.to && answerKindOf(operation.raw) === raw.kind);
      return { decision, written: ours ? 'before' : 'lost' };
    }
    if (decision.to === 'ACCEPTED') {
      // An answer later than 24 h is still read once, then reviewed.
      await tx.providerOperation.update({ where: { id: operationId }, data: { state: 'ACCEPTED', idoper: decision.idoper, raw, nextPollAt: nextPollAt(operation.createdAt, now) ?? now } });
    } else {
      await tx.providerOperation.update({ where: { id: operationId }, data: { state: decision.to, raw, nextPollAt: null, ...(decision.to === 'CANCELLED' ? { settledAt: now } : {}) } });
    }
    if (decision.stop) await this.stop(tx, decision.stop, now, operationId);
    return { decision, written: 'now' };
  }

  /**
   * Whether a 600 repeats a request we know: another operation with an IDOPER, the same number and
   * amount, under 1 h old. A collection's number and amount are kept on its intent for its latest
   * try only: an older try is not counted.
   */
  private async knownTwin(tx: Prisma.TransactionClient, operationId: string, msisdn: string, amountXaf: number, now: Date): Promise<boolean> {
    const known = { id: { not: operationId }, idoper: { not: null }, createdAt: { gt: after(now, -TWIN_WINDOW_MS) } };
    if (await tx.providerOperation.count({ where: { ...known, amountXaf, disbursement: { msisdn } } })) return true;
    const collections = await tx.providerOperation.findMany({
      where: { ...known, intent: { msisdn, amountXaf } },
      select: { id: true, intent: { select: { operations: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 1, select: { id: true } } } } },
    });
    return collections.some(({ id, intent }) => intent?.operations[0]?.id === id);
  }

  private answerLost(operationId: string, to: AnswerDecision['to'], idoper: string | undefined, error?: unknown): void {
    const providerRef = idoper ? `IDOPER-${idoper}` : undefined;
    this.logger.error(`Payout operation ${operationId}: the provider's answer (${to}, ${providerRef ?? 'no IDOPER'}) could not be written${error ? ` (${nameOf(error)})` : ''}`);
    this.reporter.capture(new PaymentOperationProblem('PAYMENT_ANSWER_LOST'), { source: 'payment', errorCode: 'PAYMENT_ANSWER_LOST', operationId, ...(providerRef ? { providerRef } : {}) });
  }

  /** Whether a send could be made now: the gate open and a queued row due, of a kind with a hook. */
  async anythingDue(clock: Clock): Promise<boolean> {
    const gate = await this.prisma.moneyOutGate.findUnique({ where: { id: MONEY_OUT_GATE_ID }, select: { stoppedAt: true } });
    if (!gate || gate.stoppedAt) return false;
    const due = await this.timeOf(clock);
    return (await this.prisma.disbursement.count({ where: { status: 'QUEUED', nextStepAt: { lte: due }, kind: { in: this.hooks.kinds() } } })) > 0;
  }

  /**
   * In one committed transaction, before any call: the gate open, the day's limit, the origin's
   * `maySend`, then the operation `SENDING` with its amount. `held`: the origin said no. `passed`:
   * this row waits, try the next one. `done`: nothing more to send now.
   */
  async takeNext(clock: Clock, dailyMaxXaf: number): Promise<Turn> {
    const kinds = this.hooks.kinds();
    let picked: string | undefined;
    try {
      const next = await this.prisma.$transaction(async (tx): Promise<Turn> => {
        const gate = await lockGate(tx);
        if (!gate || gate.stoppedAt || kinds.length === 0) return { kind: 'done' };
        const now = await this.now(tx, clock);
        const [found] = await tx.$queryRaw<{ id: string }[]>`
          SELECT "id" FROM "Disbursement" WHERE "status" = 'QUEUED' AND "nextStepAt" <= ${now} AND "kind"::text = ANY(${kinds}::text[])
          ORDER BY "createdAt", "id" FOR UPDATE SKIP LOCKED LIMIT 1`;
        if (!found) return { kind: 'done' };
        picked = found.id;
        const row = await tx.disbursement.findUniqueOrThrow({
          where: { id: found.id },
          select: { id: true, kind: true, originId: true, msisdn: true, amountXaf: true, pieceMaxXaf: true, operations: { select: { state: true, amountXaf: true } } },
        });
        const operations = row.operations.map(({ state, amountXaf }) => ({ state, amountXaf: amountXaf ?? 0 }));
        const paidXaf = paidOf(operations);
        const piece = nextPiece(row.amountXaf - paidXaf, row.pieceMaxXaf, operations.map(({ amountXaf }) => amountXaf), operations.filter(({ state }) => state === 'SUCCEEDED').length);
        if (piece === null) {
          await tx.disbursement.update({ where: { id: row.id }, data: { nextStepAt: after(now, NO_PIECE_WAIT_MS), pieceMaxXaf: null } });
          return { kind: 'passed' };
        }
        const { _sum } = await tx.providerOperation.aggregate({ _sum: { amountXaf: true }, where: { kind: 'DISBURSE', state: { not: 'CANCELLED' }, createdAt: { gt: after(now, -DAY_MS) } } });
        if ((_sum.amountXaf ?? 0) + piece > dailyMaxXaf) {
          await this.stop(tx, 'DAILY_LIMIT', now);
          return { kind: 'done' };
        }
        const { id, originId, msisdn, amountXaf } = row;
        const hook = this.hookOf(row.kind);
        if (!(await hooked(() => hook.maySend(tx, { id, originId, msisdn, amountXaf })))) {
          await tx.disbursement.update({ where: { id }, data: { status: 'HELD', reason: 'ORIGIN_REFUSED' } });
          await hooked(() => hook.settled(tx, { id, kind: row.kind, originId, amountXaf, paidXaf, unpaidXaf: amountXaf - paidXaf, outcome: 'held', reason: 'ORIGIN_REFUSED' }));
          return { kind: 'held', id };
        }
        const operation = await tx.providerOperation.create({ data: { disbursementId: id, kind: 'DISBURSE', state: 'SENDING', amountXaf: piece, createdAt: now }, select: { id: true } });
        await tx.disbursement.update({ where: { id }, data: { status: 'IN_PROGRESS' } });
        return { kind: 'send', taken: { disbursementId: id, operationId: operation.id, msisdn, amountXaf: piece, committedAt: 0 } };
      });
      if (next.kind === 'held') this.tell(next.id, 'DISBURSEMENT_HELD', 'ORIGIN_REFUSED');
      // The 10 s a call may wait are counted from the commit.
      if (next.kind === 'send') next.taken.committedAt = performance.now();
      return next;
    } catch (error) {
      if (!picked) throw error;
      await this.setAside(picked, error, ['QUEUED'], clock, 'DISBURSEMENT_SEND_FAILED');
      return { kind: 'passed' };
    }
  }

  private hookOf(kind: Parameters<DisbursementHooks['get']>[0]): DisbursementHook {
    const hook = this.hooks.get(kind);
    if (!hook) throw new HookFailed(new Error(`No disbursement hook for ${kind}`));
    return hook;
  }

  /** The rows a crash left with an answer and no consequence. */
  async endsLeftUndone(clock: Clock): Promise<string[]> {
    const now = await this.timeOf(clock);
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT d."id" FROM "Disbursement" d WHERE d."nextStepAt" <= ${now} AND (
        (d."status" = 'IN_PROGRESS' AND NOT EXISTS (SELECT 1 FROM "ProviderOperation" o WHERE o."disbursementId" = d."id" AND o."state" IN ('SENDING', 'ACCEPTED', 'PENDING')))
        OR (d."status" = 'UNKNOWN' AND NOT EXISTS (SELECT 1 FROM "ProviderOperation" o WHERE o."disbursementId" = d."id" AND o."state" IN ('UNKNOWN', 'REQUIRES_REVIEW'))))
      ORDER BY d."nextStepAt" LIMIT ${BATCH}`;
    return rows.map(({ id }) => id);
  }

  /**
   * What follows from all the operations of a disbursement: its next status and its hook's
   * `settled`, whole or not at all. True when a held or unknown one was just reported.
   */
  async end(disbursementId: string, clock: Clock = DATABASE_CLOCK): Promise<boolean> {
    try {
      const ended = await this.prisma.$transaction((tx) => this.conclude(tx, disbursementId, clock));
      if (ended?.status === 'HELD') this.tell(disbursementId, 'DISBURSEMENT_HELD', ended.reason, ended.operationId);
      else if (ended?.status === 'UNKNOWN') this.tell(disbursementId, 'DISBURSEMENT_UNKNOWN', undefined, ended.operationId);
      else return false;
      return true;
    } catch (error) {
      await this.setAside(disbursementId, error, ['IN_PROGRESS', 'UNKNOWN'], clock, 'DISBURSEMENT_END_FAILED');
      return false;
    }
  }

  private async conclude(tx: Prisma.TransactionClient, disbursementId: string, clock: Clock): Promise<{ status: DisbursementStatus; reason?: string; operationId?: string } | null> {
    await lockDisbursement(tx, disbursementId);
    await tx.$queryRaw`SELECT "id" FROM "ProviderOperation" WHERE "disbursementId" = ${disbursementId}::uuid ORDER BY "createdAt", "id" FOR UPDATE`;
    const row = await tx.disbursement.findUniqueOrThrow({
      where: { id: disbursementId },
      select: { kind: true, originId: true, amountXaf: true, status: true, pieceMaxXaf: true, triesFrom: true, nextStepAt: true, operations: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { id: true, state: true, amountXaf: true, raw: true, createdAt: true } } },
    });
    const { status } = row;
    const now = await this.now(tx, clock);
    if ((status !== 'IN_PROGRESS' && status !== 'UNKNOWN') || row.nextStepAt > now) return null;
    const operations = row.operations.map(({ state, amountXaf, raw, createdAt }) => ({ state, amountXaf: amountXaf ?? 0, kind: answerKindOf(raw), max: maxOf(raw), createdAt }));
    const next = nextStatus({ ...row, status }, operations, now);
    if (!next) return null;
    await tx.disbursement.update({ where: { id: disbursementId }, data: dataOf(next, now) });

    const paidXaf = paidOf(operations);
    const { kind, originId, amountXaf } = row;
    const facts = { id: disbursementId, kind, originId, amountXaf, paidXaf, unpaidXaf: amountXaf - paidXaf };
    const outcome: DisbursementOutcome | null =
      next.status === 'SUCCEEDED' ? { ...facts, outcome: 'paid' }
      : next.status === 'FAILED' ? { ...facts, outcome: 'failed', reason: next.reason }
      : next.status === 'HELD' ? { ...facts, outcome: 'held', reason: next.reason }
      : next.status === 'UNKNOWN' ? { ...facts, outcome: 'held', reason: 'UNKNOWN' }
      : null;
    if (outcome) {
      const hook = this.hookOf(kind);
      await hooked(() => hook.settled(tx, outcome));
    }
    return { status: next.status, reason: 'reason' in next ? next.reason : undefined, operationId: row.operations.at(-1)?.id };
  }

  /** A row whose transaction failed, set aside 5 min so the others go on. */
  private async setAside(id: string, error: unknown, statuses: DisbursementStatus[], clock: Clock, code: string): Promise<void> {
    const errorCode = error instanceof HookFailed ? 'DISBURSEMENT_HOOK_FAILED' : code;
    const thrown = error instanceof HookFailed ? error.thrown : error;
    this.logger.error(`Disbursement ${id}: ${errorCode} (${nameOf(thrown)})`);
    this.reporter.capture(thrown, { source: 'payment', errorCode });
    try {
      const now = await this.timeOf(clock);
      await this.prisma.disbursement.updateMany({ where: { id, status: { in: statuses } }, data: { nextStepAt: after(now, HOOK_RETRY_MS) } });
    } catch (failure) {
      this.logger.warn(`Disbursement ${id}: could not be set aside (${nameOf(failure)})`);
    }
  }

  private tell(disbursementId: string, errorCode: 'DISBURSEMENT_HELD' | 'DISBURSEMENT_UNKNOWN' | 'DISBURSEMENT_LATE', reason?: string, operationId?: string): void {
    this.logger.warn(`Disbursement ${disbursementId}: ${errorCode}${reason ? ` (${reason})` : ''}`);
    this.reporter.capture(new PaymentOperationProblem(errorCode), { source: 'payment', errorCode, ...(operationId ? { operationId } : {}) });
  }

  /** Numbers 30 days after the end keep their last two digits, for everyone. */
  async maskNumbers(clock: Clock): Promise<void> {
    const now = await this.timeOf(clock);
    await this.prisma.$executeRaw`
      UPDATE "Disbursement" SET "msisdn" = '*******' || right("msisdn", 2), "updatedAt" = ${now}
      WHERE "id" IN (SELECT "id" FROM "Disbursement" WHERE "settledAt" <= ${after(now, -MASK_AFTER_MS)} AND "msisdn" !~ '^[*]' LIMIT ${BATCH})`;
  }

  /**
   * What lasts (a stop, a held or unknown one, a queued one 2 h late) is reported when nothing was
   * yet, then once per 24 h: also what a process that died never reported. `told`: reported in this run.
   */
  async remind(clock: Clock, told: ReadonlySet<string>): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const gate = await lockGate(tx);
      const now = await this.now(tx, clock);
      const waiting = await tx.disbursement.findMany({
        where: { OR: [{ status: { in: ['HELD', 'UNKNOWN'] } }, { status: 'QUEUED', nextStepAt: { lte: after(now, -LATE_AFTER_MS) } }] },
        select: { id: true, status: true, operations: { orderBy: { createdAt: 'desc' }, take: 1, select: { id: true } } },
        take: BATCH,
      });
      if (gate && !gate.stoppedAt && waiting.length === 0) {
        if (gate.alertedAt) await tx.moneyOutGate.update({ where: { id: MONEY_OUT_GATE_ID }, data: { alertedAt: null } });
        return;
      }
      const last = gate ? (gate.alertedAt?.getTime() ?? 0) : this.gateMissingToldAt;
      if (last > now.getTime() - REMIND_EVERY_MS) return;
      if (!gate || gate.stoppedAt) {
        const errorCode = `MONEY_OUT_STOPPED_${gate?.stopCode ?? 'GATE_MISSING'}`;
        this.logger.warn(`Money going out is stopped: ${errorCode}`);
        this.reporter.capture(new PaymentOperationProblem(errorCode), { source: 'payment', errorCode });
      }
      for (const { id, status, operations } of waiting)
        if (!told.has(id)) this.tell(id, status === 'QUEUED' ? 'DISBURSEMENT_LATE' : status === 'HELD' ? 'DISBURSEMENT_HELD' : 'DISBURSEMENT_UNKNOWN', undefined, operations[0]?.id);
      if (gate) await tx.moneyOutGate.update({ where: { id: MONEY_OUT_GATE_ID }, data: { alertedAt: now } });
      else this.gateMissingToldAt = now.getTime();
    });
  }
}

/** A 311's capacity, as the row's `raw` keeps it. */
function maxOf(raw: unknown): number | null {
  return typeof raw === 'object' && raw !== null && 'max' in raw && typeof raw.max === 'number' ? raw.max : null;
}

/** The columns a next status writes. */
function dataOf(next: Next, now: Date): Prisma.DisbursementUpdateInput {
  if (next.status === 'QUEUED') return { status: next.status, reason: null, nextStepAt: next.nextStepAt, pieceMaxXaf: next.pieceMaxXaf };
  if (next.status === 'HELD') return { status: next.status, reason: next.reason };
  if (next.status === 'FAILED') return { status: next.status, reason: next.reason, settledAt: now };
  return { status: next.status, reason: null, ...(next.status === 'SUCCEEDED' ? { settledAt: now } : {}) };
}
