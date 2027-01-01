import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AuditService, SYSTEM_ACTOR_ID } from '../../audit/public/index.js';
import { ErrorReporter } from '../../common/reporting/error-reporter.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { DisbursementStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { databaseNow } from '../database-clock.js';
import { OperationBook, PaymentOperationProblem, WRITE_RETRY_MS } from '../operation-book.js';
import { stepAfterStatus, type StoredAnswer, storedAnswer } from '../operation-step.js';
import { answerKindOf } from '../payment-state.js';
import { nextPollAt, SENDING_STALE_AFTER_MS } from '../poll-schedule.js';
import type { Mismatch, ProviderAnswer } from '../provider/normalise.js';
import { type DisbursementHook, DisbursementHooks, type DisbursementOutcome } from './disbursement-hooks.js';
import { type AnswerDecision, decideAnswer, type DisburseAnswer, type GateStopCode, type Next, nextPiece, nextStatus, NO_PIECE_WAIT_MS, paidOf, TWIN_WINDOW_MS } from './disbursement-rule.js';

/** The one row of `MoneyOutGate` (a CHECK), written by the migration. */
export const MONEY_OUT_GATE_ID = 'c0ffee00-0814-4000-8000-000000000001';

/** A test adds an offset to the database's time; the job reads it as it is. */
export type Clock = (databaseTime: Date) => Date;
export const DATABASE_CLOCK: Clock = (time) => time;

/** After a hook that threw: the row is not tried again before, so it holds up no other. */
const HOOK_RETRY_MS = 5 * 60_000;
/**
 * Past 24 h, a status read without an answer gives nothing up at once: it may be the first after a
 * long stop of the API. It is read again every 5 min, this many times, then goes to the owner.
 */
const UNANSWERED_READS_MAX = 12;
const UNANSWERED_RETRY_MS = 5 * 60_000;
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
/** How long a report may stay on its way before it is left owed: the job is not held by the error service. */
const REPORT_FLUSH_MS = 2_000;
/** A report not seen to leave is flushed again at each run, and captured again only after this long. */
const RECAPTURE_AFTER_MS = 30 * 60_000;
/** Reports remembered as on their way; past it the oldest is forgotten, and may be captured once more. */
const REMEMBERED_MAX = 1_000;
/** The causes a serious one (nobody knows, or another amount or number) replaces on the gate. */
const BENIGN_STOPS: ReadonlySet<string> = new Set<GateStopCode>(['CEILING', 'BALANCE', 'AUTH', 'IDENTIFICATION', 'DAILY_LIMIT']);
const SERIOUS_STOPS: ReadonlySet<GateStopCode> = new Set<GateStopCode>(['UNKNOWN_ANSWER', 'MISMATCH']);

export type Gate = { stoppedAt: Date | null; stopCode: string | null; stopId: string | null; alertedAt: Date | null };
/** What a cause to stop, or a report, is about. */
type Subject = { operationId?: string; disbursementId?: string };

/** The gate under its row lock; null when the row is missing, which reads as stopped. */
export async function lockGate(tx: Prisma.TransactionClient): Promise<Gate | null> {
  const [gate] = await tx.$queryRaw<Gate[]>`SELECT "stoppedAt", "stopCode", "stopId", "alertedAt" FROM "MoneyOutGate" WHERE "id" = ${MONEY_OUT_GATE_ID}::uuid FOR UPDATE`;
  return gate ?? null;
}

const lockDisbursement = (tx: Prisma.TransactionClient, id: string) => tx.$queryRaw`SELECT "id" FROM "Disbursement" WHERE "id" = ${id}::uuid FOR UPDATE`;
const lockOperation = (tx: Prisma.TransactionClient, id: string) => tx.$queryRaw`SELECT "id" FROM "ProviderOperation" WHERE "id" = ${id}::uuid FOR UPDATE`;
const after = (time: Date, ms: number) => new Date(time.getTime() + ms);

/**
 * The day's sum, as one SQL value: what was asked of the provider in the 24 h before `now`, cancelled
 * pieces apart. SQL, so that `roomLeft` reads it in the same statement as what still waits.
 */
export const askedInADaySql = (now: Date) =>
  Prisma.sql`(SELECT COALESCE(sum("amountXaf"), 0) FROM "ProviderOperation" WHERE "kind" = 'DISBURSE' AND "state" <> 'CANCELLED' AND "createdAt" > ${after(now, -DAY_MS)})`;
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
export type Turn = { kind: 'send'; taken: Taken } | { kind: 'held'; id: string; reason: 'ORIGIN_REFUSED' | 'ABOVE_DAILY_LIMIT' } | { kind: 'passed' } | { kind: 'done' };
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
  /** Captured, not yet seen to leave: when, in the job's time. A restart forgets, and says it once more. */
  private readonly onTheirWay = new Map<string, number>();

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

  /**
   * Stops the money going out: every cause is journaled, and each gives the stop a new id, so
   * `restart` never lifts a cause its caller was not shown. A serious cause takes a benign one's
   * place, `MISMATCH` also `UNKNOWN_ANSWER`'s, and is told at the next run. Holds the gate's lock.
   */
  private async stop(tx: Prisma.TransactionClient, code: GateStopCode, now: Date, subject: Subject = {}): Promise<void> {
    const gate = await tx.moneyOutGate.findUnique({ where: { id: MONEY_OUT_GATE_ID }, select: { stoppedAt: true, stopCode: true } });
    if (!gate) return;
    // « Another amount or number » also takes the place of « nobody knows »: it says more, never the other way.
    const shown = !gate.stoppedAt || (SERIOUS_STOPS.has(code) && BENIGN_STOPS.has(gate.stopCode!)) || (code === 'MISMATCH' && gate.stopCode === 'UNKNOWN_ANSWER');
    await tx.moneyOutGate.update({ where: { id: MONEY_OUT_GATE_ID }, data: { stopId: randomUUID(), ...(shown ? { stoppedAt: gate.stoppedAt ?? now, stopCode: code, stopDisbursementId: subject.disbursementId ?? null, alertedAt: null } : {}) } });
    this.logger.warn(`Money going out stopped: ${code}${subject.disbursementId ? ` (disbursement ${subject.disbursementId})` : ''}`);
    await this.audit.record(tx, {
      actorId: SYSTEM_ACTOR_ID,
      action: 'MONEY_OUT_STOPPED',
      subjectType: 'MoneyOutGate',
      subjectId: MONEY_OUT_GATE_ID,
      after: { cause: code, ...subject },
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
        select: { id: true, disbursementId: true },
      });
      if (!stale[0]) return;
      for (const { id } of stale) this.logger.warn(`Payout operation ${id}: its call was never answered`);
      await this.stop(tx, 'UNKNOWN_ANSWER', now, { operationId: stale[0].id, disbursementId: stale[0].disbursementId! });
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
  async writeStatus(operationId: string, disbursementId: string, said: ProviderAnswer | 'unreachable', clock: Clock): Promise<void> {
    // A « refused » naming no operation is not taken at its word: final, it would let the payout be
    // asked again. Read as unreadable (a collection still takes it, story 08-01).
    const answer: ProviderAnswer | 'unreachable' =
      said !== 'unreachable' && said.kind === 'cancelled' && said.unnamed ? { kind: 'unknown', raw: { route: 'status', etat: 403, codeInterpretation: null } } : said;
    const step = stepAfterStatus(answer);
    const raw = storedAnswer(answer);
    const report = await this.prisma.$transaction(async (tx) => {
      await lockDisbursement(tx, disbursementId);
      await lockOperation(tx, operationId);
      const operation = await tx.providerOperation.findUniqueOrThrow({ where: { id: operationId }, select: { state: true, raw: true, createdAt: true, disbursement: { select: { mismatch: true } } } });
      // Another read, or another instance, ended it: nothing moves a final operation.
      if (operation.state !== 'ACCEPTED' && operation.state !== 'PENDING') return false;
      const now = await this.now(tx, clock);
      const mismatched = operation.disbursement!.mismatch !== null;
      // The answer that named another amount or number stays: what a read says is noted beside it.
      const { unanswered: _, ...first } = objectOf(operation.raw);
      const noted = (seen: StoredAnswer) => (mismatched ? { ...first, read: seen.kind, ...(seen.unanswered ? { unanswered: seen.unanswered } : {}) } : seen);
      const read = { raw: noted(raw), attempts: { increment: 1 } };
      // « Réussie » after such an answer is not taken at its word: the owner answers (08-09).
      const to = mismatched && step.to === 'SUCCEEDED' ? 'REQUIRES_REVIEW' : step.to;
      if (to === 'SUCCEEDED' || to === 'CANCELLED') {
        await tx.providerOperation.update({ where: { id: operationId }, data: { ...read, state: to, settledAt: now, nextPollAt: null } });
      } else if (to === 'REQUIRES_REVIEW') {
        await tx.providerOperation.update({ where: { id: operationId }, data: { ...read, state: to, nextPollAt: null } });
      } else {
        let next = nextPollAt(operation.createdAt, now);
        let kept = raw;
        const unanswered = unansweredOf(operation.raw) + 1;
        if (next === null && answer === 'unreachable' && unanswered <= UNANSWERED_READS_MAX) {
          next = after(now, UNANSWERED_RETRY_MS);
          kept = { ...raw, unanswered };
        }
        await tx.providerOperation.update({ where: { id: operationId }, data: { ...read, raw: noted(kept), state: next === null ? 'REQUIRES_REVIEW' : to === 'PENDING' ? 'PENDING' : operation.state, nextPollAt: next } });
      }
      // Said once per answer, not at every read of the same operation.
      return step.report && (mismatched ? first.read : answerKindOf(operation.raw)) !== raw.kind;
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
        if (typeof answer !== 'string' && answer.kind === 'accepted' && answer.mismatch) this.tell(disbursementId, 'DISBURSEMENT_MISMATCH', answer.mismatch, operationId);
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
    const operation = await tx.providerOperation.findUniqueOrThrow({ where: { id: operationId }, select: { state: true, idoper: true, raw: true, createdAt: true, amountXaf: true, disbursement: { select: { msisdn: true, mismatch: true } } } });
    const now = await this.now(tx, clock);
    const plain = typeof answer !== 'string' && answer.kind === 'duplicate' && !answer.unexpected;
    const twin = plain && (await this.knownTwin(tx, operationId, operation.disbursement!.msisdn, operation.amountXaf!, now));
    const decision = taken ?? decideAnswer(answer, twin);
    const raw = answer === 'not_called' ? { kind: 'not_called' } : storedAnswer(answer);
    const mismatch = typeof answer !== 'string' && answer.kind === 'accepted' ? answer.mismatch : undefined;
    if (operation.state !== 'SENDING' && operation.state !== 'UNKNOWN') {
      // Learnt late, on an operation this answer can no longer move: the mismatch is kept all the same.
      if (mismatch && operation.disbursement!.mismatch === null) {
        await tx.providerOperation.update({ where: { id: operationId }, data: { raw: { ...objectOf(operation.raw), late: raw } } });
        await this.keepMismatch(tx, disbursementId, mismatch, now);
        await this.stop(tx, 'MISMATCH', now, { operationId, disbursementId });
      }
      // A lost commit's own write, seen by the next try; anything else is an answer we cannot keep.
      const ours = retried && (decision.idoper ? operation.idoper === decision.idoper : operation.state === decision.to && answerKindOf(operation.raw) === raw.kind);
      return { decision, written: ours ? 'before' : 'lost' };
    }
    // Given up as unknown, now answered: the disbursement says the doubt even if its end has not run
    // (a hook that throws, or this very run), so that what is left waits for a hand. An answer that
    // says nothing more keeps the operation unknown: the end says it, and tells the origin.
    if (operation.state === 'UNKNOWN' && decision.to !== 'UNKNOWN') await tx.disbursement.updateMany({ where: { id: disbursementId, status: 'IN_PROGRESS' }, data: { status: 'UNKNOWN', alertedAt: null } });
    if (decision.to === 'ACCEPTED') {
      // An answer later than 24 h is still read once, then reviewed.
      await tx.providerOperation.update({ where: { id: operationId }, data: { state: 'ACCEPTED', idoper: decision.idoper, raw, nextPollAt: nextPollAt(operation.createdAt, now) ?? now } });
    } else {
      await tx.providerOperation.update({ where: { id: operationId }, data: { state: decision.to, raw, nextPollAt: null, ...(decision.to === 'CANCELLED' ? { settledAt: now } : {}) } });
    }
    if (mismatch) await this.keepMismatch(tx, disbursementId, mismatch, now);
    if (decision.stop) await this.stop(tx, decision.stop, now, { operationId, disbursementId });
    // Beside another cause (an IDOPER already taken), the mismatch is journaled too.
    if (mismatch && decision.stop !== 'MISMATCH') await this.stop(tx, 'MISMATCH', now, { operationId, disbursementId });
    return { decision, written: 'now' };
  }

  /**
   * Kept on every row of the origin, a failed one and its retries: none of them sends nor settles as
   * paid until the owner answers. One waiting for a call or a hand goes to its end again, which makes
   * it unknown and tells its origin.
   */
  private async keepMismatch(tx: Prisma.TransactionClient, disbursementId: string, mismatch: Mismatch, now: Date): Promise<void> {
    const { kind, originId } = await tx.disbursement.findUniqueOrThrow({ where: { id: disbursementId }, select: { kind: true, originId: true } });
    // Locked first: a retry being queued holds its failed row, so the writes below see the retry too.
    await tx.$queryRaw`SELECT "id" FROM "Disbursement" WHERE "kind" = ${kind}::"DisbursementKind" AND "originId" = ${originId}::uuid FOR UPDATE`;
    await tx.disbursement.updateMany({ where: { kind, originId }, data: { mismatch } });
    await tx.disbursement.updateMany({ where: { kind, originId, status: { in: ['QUEUED', 'HELD'] } }, data: { status: 'IN_PROGRESS', reason: null, nextStepAt: now, alertedAt: null } });
  }

  /**
   * Whether a 600 repeats a request we know: another operation with an IDOPER, the same number and
   * amount, under 10 min old. A collection's number and amount are kept on its intent for its latest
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
   * `maySend`, then the operation `SENDING` with its amount. `held`: the origin said no, or the next
   * piece alone is above the day's limit, which no wait would let through. `passed`: this row waits,
   * try the next one. `done`: nothing more to send now.
   */
  async takeNext(clock: Clock, dailyMaxXaf: number): Promise<Turn> {
    const kinds = this.hooks.kinds();
    let picked: string | undefined;
    try {
      const next = await this.prisma.$transaction(async (tx): Promise<Turn> => {
        const gate = await lockGate(tx);
        if (!gate || gate.stoppedAt || kinds.length === 0) return { kind: 'done' };
        // One call at a time. An operation left `SENDING` (its answer could not be written, or another
        // instance is calling): nothing leaves beside it; given up as unknown, it stops the gate.
        if (await tx.providerOperation.count({ where: { kind: 'DISBURSE', state: 'SENDING' } })) return { kind: 'done' };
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
          await tx.disbursement.update({ where: { id: row.id }, data: { nextStepAt: after(now, NO_PIECE_WAIT_MS), pieceMaxXaf: null, alertedAt: null } });
          return { kind: 'passed' };
        }
        const { id, originId, msisdn, amountXaf } = row;
        const hold = async (reason: 'ORIGIN_REFUSED' | 'ABOVE_DAILY_LIMIT'): Promise<Turn> => {
          await tx.disbursement.update({ where: { id }, data: { status: 'HELD', reason, alertedAt: null } });
          await hooked(() => this.hookOf(row.kind).settled(tx, { id, kind: row.kind, originId, amountXaf, paidXaf, unpaidXaf: amountXaf - paidXaf, outcome: 'held', reason }));
          return { kind: 'held', id, reason };
        };
        // It would stop everyone at every restart, and nothing behind it would leave: it alone waits for a hand.
        if (piece > dailyMaxXaf) return hold('ABOVE_DAILY_LIMIT');
        const [day] = await tx.$queryRaw<{ asked: bigint }[]>`SELECT ${askedInADaySql(now)}::bigint AS "asked"`;
        if (Number(day?.asked) + piece > dailyMaxXaf) {
          await this.stop(tx, 'DAILY_LIMIT', now, { disbursementId: id });
          return { kind: 'done' };
        }
        const hook = this.hookOf(row.kind);
        if (!(await hooked(() => hook.maySend(tx, { id, originId, msisdn, amountXaf })))) return hold('ORIGIN_REFUSED');
        const operation = await tx.providerOperation.create({ data: { disbursementId: id, kind: 'DISBURSE', state: 'SENDING', amountXaf: piece, createdAt: now }, select: { id: true } });
        await tx.disbursement.update({ where: { id }, data: { status: 'IN_PROGRESS' } });
        return { kind: 'send', taken: { disbursementId: id, operationId: operation.id, msisdn, amountXaf: piece, committedAt: 0 } };
      });
      if (next.kind === 'held') this.tell(next.id, 'DISBURSEMENT_HELD', next.reason);
      // The 10 s a call may wait are counted from the commit.
      if (next.kind === 'send') next.taken.committedAt = performance.now();
      return next;
    } catch (error) {
      if (!picked) throw error;
      // Not even set aside (the database refuses writes): the same row would be picked again at once,
      // until the run's budget. The run ends.
      return (await this.setAside(picked, error, ['QUEUED'], clock, 'DISBURSEMENT_SEND_FAILED')) ? { kind: 'passed' } : { kind: 'done' };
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
        OR (d."status" = 'UNKNOWN' AND NOT EXISTS (SELECT 1 FROM "ProviderOperation" o WHERE o."disbursementId" = d."id" AND o."state" IN ('UNKNOWN', 'REQUIRES_REVIEW'))
          -- With a mismatch and nothing followed, it stays unknown until the owner answers.
          AND (d."mismatch" IS NULL OR EXISTS (SELECT 1 FROM "ProviderOperation" o WHERE o."disbursementId" = d."id" AND o."state" IN ('SENDING', 'ACCEPTED', 'PENDING')))))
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
      select: { kind: true, originId: true, amountXaf: true, status: true, mismatch: true, pieceMaxXaf: true, triesFrom: true, nextStepAt: true, operations: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { id: true, state: true, amountXaf: true, raw: true, createdAt: true } } },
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

  /** A row whose transaction failed, set aside 5 min so the others go on; false when that could not be written either. */
  private async setAside(id: string, error: unknown, statuses: DisbursementStatus[], clock: Clock, code: string): Promise<boolean> {
    const errorCode = error instanceof HookFailed ? 'DISBURSEMENT_HOOK_FAILED' : code;
    const thrown = error instanceof HookFailed ? error.thrown : error;
    this.logger.error(`Disbursement ${id}: ${errorCode} (${nameOf(thrown)})`);
    this.reporter.capture(thrown, { source: 'payment', errorCode, disbursementId: id });
    try {
      const now = await this.timeOf(clock);
      await this.prisma.disbursement.updateMany({ where: { id, status: { in: statuses } }, data: { nextStepAt: after(now, HOOK_RETRY_MS) } });
      return true;
    } catch (failure) {
      this.logger.warn(`Disbursement ${id}: could not be set aside (${nameOf(failure)})`);
      return false;
    }
  }

  private tell(disbursementId: string, errorCode: 'DISBURSEMENT_HELD' | 'DISBURSEMENT_UNKNOWN' | 'DISBURSEMENT_LATE' | 'DISBURSEMENT_MISMATCH', reason?: string, operationId?: string): void {
    this.logger.warn(`Disbursement ${disbursementId}: ${errorCode}${reason ? ` (${reason})` : ''}`);
    this.reporter.capture(new PaymentOperationProblem(errorCode), { source: 'payment', errorCode, disbursementId, ...(operationId ? { operationId } : {}) });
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
   * yet, then once per 24 h: also what a process that died never reported. Each row keeps its own
   * time, so none hides another's. It is marked told only once the reports are no longer on their way
   * (`flush`): a process that dies before, or a slow error service, is flushed again at each run, and
   * captured again after 30 min only. A report the service refused or never received is not
   * detected. `told`: reported in this run.
   */
  async remind(clock: Clock, told: ReadonlySet<string>): Promise<void> {
    const now = await this.timeOf(clock);
    const dayAgo = after(now, -REMIND_EVERY_MS);
    const gate = await this.prisma.moneyOutGate.findUnique({ where: { id: MONEY_OUT_GATE_ID }, select: { stoppedAt: true, stopCode: true, stopId: true, stopDisbursementId: true, alertedAt: true } });
    const gateToldAt = gate ? (gate.alertedAt?.getTime() ?? 0) : this.gateMissingToldAt;
    const gateOwed = (!gate || gate.stoppedAt !== null) && gateToldAt <= dayAgo.getTime();
    if (gateOwed) {
      const errorCode = `MONEY_OUT_STOPPED_${gate?.stopCode ?? 'GATE_MISSING'}`;
      const disbursementId = gate?.stopDisbursementId;
      // By what is shown, not by `stopId`: a benign cause that joins it is not a new thing to say.
      if (this.toCapture(`gate:${gate?.stoppedAt?.getTime()}:${errorCode}`, now)) {
        this.logger.warn(`Money going out is stopped: ${errorCode}${disbursementId ? ` (disbursement ${disbursementId})` : ''}`);
        this.reporter.capture(new PaymentOperationProblem(errorCode), { source: 'payment', errorCode, ...(disbursementId ? { disbursementId } : {}) });
      }
    }

    const owed: Prisma.DisbursementWhereInput = {
      AND: [
        { id: { notIn: [...told] } },
        { OR: [{ status: { in: ['HELD', 'UNKNOWN'] } }, { status: 'QUEUED', nextStepAt: { lte: after(now, -LATE_AFTER_MS) } }] },
        { OR: [{ alertedAt: null }, { alertedAt: { lte: dayAgo } }] },
      ],
    };
    const waiting = await this.prisma.disbursement.findMany({
      where: owed,
      select: { id: true, status: true, operations: { orderBy: { createdAt: 'desc' }, take: 1, select: { id: true } } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: BATCH,
    });
    for (const { id, status, operations } of waiting)
      if (this.toCapture(`row:${id}:${status}`, now))
        this.tell(id, status === 'QUEUED' ? 'DISBURSEMENT_LATE' : status === 'HELD' ? 'DISBURSEMENT_HELD' : 'DISBURSEMENT_UNKNOWN', undefined, operations[0]?.id);
    const more = waiting.length === BATCH ? (await this.prisma.disbursement.count({ where: owed })) - BATCH : 0;
    if (more > 0 && this.toCapture('more', now)) {
      this.logger.warn(`Disbursements waiting: ${more} more, named at the next run`);
      this.reporter.capture(new PaymentOperationProblem('DISBURSEMENT_MORE_WAITING'), { source: 'payment', errorCode: 'DISBURSEMENT_MORE_WAITING' });
    }

    if (!gateOwed && told.size === 0 && waiting.length === 0) return;
    // Those reported at once in this run are on their way too: remembered before the flush and the
    // marks, either of which may fail.
    const rows = await this.prisma.disbursement.findMany({ where: { id: { in: [...told] } }, select: { id: true, status: true } });
    for (const { id, status } of rows) this.remember(`row:${id}:${status}`, now);
    if ((await this.reporter.flush?.(REPORT_FLUSH_MS)) === false) {
      this.logger.warn('Money going out: the reports have not left, flushed again at the next run');
      return;
    }
    if (gateOwed) {
      // Only the stop that was reported: a cause that came meanwhile is owed its own report.
      if (gate) await this.prisma.moneyOutGate.updateMany({ where: { id: MONEY_OUT_GATE_ID, stopId: gate.stopId }, data: { alertedAt: now } });
      else this.gateMissingToldAt = now.getTime();
    }
    if (told.size) await this.prisma.disbursement.updateMany({ where: { id: { in: [...told] }, status: { in: ['HELD', 'UNKNOWN'] } }, data: { alertedAt: now } });
    // Only as it was read: one that moved meanwhile is owed its own report.
    for (const { id, status } of waiting) await this.prisma.disbursement.updateMany({ where: { id, status }, data: { alertedAt: now } });
    // Nothing is on its way any more: what comes next is captured at once. Only once all is marked: a
    // mark that cannot be written would else have the same reports captured again at every run.
    this.onTheirWay.clear();
  }

  /** Whether this report is to be captured now, not merely flushed again; remembered when it is. */
  private toCapture(key: string, now: Date): boolean {
    const at = this.onTheirWay.get(key);
    if (at !== undefined && now.getTime() - at < RECAPTURE_AFTER_MS) return false;
    this.remember(key, now);
    return true;
  }

  private remember(key: string, now: Date): void {
    this.onTheirWay.delete(key);
    this.onTheirWay.set(key, now.getTime());
    if (this.onTheirWay.size > REMEMBERED_MAX) this.onTheirWay.delete(this.onTheirWay.keys().next().value!);
  }
}

/** A row's `raw`, as the object it is. */
function objectOf(raw: Prisma.JsonValue): Prisma.JsonObject {
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? raw : {};
}

/** How many status reads in a row past 24 h had no answer, as the row's `raw` keeps it. */
function unansweredOf(raw: unknown): number {
  return typeof raw === 'object' && raw !== null && 'unanswered' in raw && typeof raw.unanswered === 'number' ? raw.unanswered : 0;
}

/** A 311's capacity, as the row's `raw` keeps it. */
function maxOf(raw: unknown): number | null {
  return typeof raw === 'object' && raw !== null && 'max' in raw && typeof raw.max === 'number' ? raw.max : null;
}

/** The columns a next status writes: a new status is owed its own report (`alertedAt`). */
function dataOf(next: Next, now: Date): Prisma.DisbursementUpdateInput {
  const fresh = { status: next.status, alertedAt: null };
  if (next.status === 'QUEUED') return { ...fresh, reason: null, nextStepAt: next.nextStepAt, pieceMaxXaf: next.pieceMaxXaf };
  if (next.status === 'HELD') return { ...fresh, reason: next.reason };
  if (next.status === 'FAILED') return { ...fresh, reason: next.reason, settledAt: now };
  return { ...fresh, reason: null, ...(next.status === 'SUCCEEDED' ? { settledAt: now } : {}) };
}
