import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AuditService, SYSTEM_ACTOR_ID } from '../../audit/public/index.js';
import { operatorOf } from '../../common/phone/cameroon-phone.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { DisbursementKind, PaymentOperator } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { databaseNow } from '../database-clock.js';
import { askedInADaySql, lockGate, MONEY_OUT_GATE_ID } from './disbursement-book.js';
import { DisbursementHooks } from './disbursement-hooks.js';
import { DISBURSEMENT_MAX_XAF, paidOf } from './disbursement-rule.js';
import { MONEY_OUT_CONFIG, type MoneyOutConfig } from './money-out.config.js';

export type QueueRequest = {
  kind: DisbursementKind;
  originId: string;
  operator: PaymentOperator;
  /** 9 digits, starting with 6, no prefix. */
  msisdn: string;
  amountXaf: number;
  /** A FAILED disbursement of the same origin: this one pays exactly its unpaid part, once. */
  retryOf?: string;
};

export type RefusalCode = 'NO_HOOK' | 'BAD_AMOUNT' | 'BAD_NUMBER' | 'WRONG_OPERATOR' | 'ORIGIN_ALREADY_QUEUED' | 'BAD_RETRY' | 'ALREADY_RETRIED' | 'MISMATCH' | 'NOT_FOUND' | 'NOT_HELD' | 'NOT_CANCELLABLE' | 'STOP_CHANGED' | 'NOT_BY_HAND';

/** A request refused before any write. Its code only: never a number. */
export class DisbursementRefused extends Error {
  constructor(readonly code: RefusalCode) {
    super(`disbursement refused: ${code}`);
    this.name = 'DisbursementRefused';
  }
}

const NATIONAL_MOBILE = /^6[0-9]{8}$/;

/**
 * The doors of the money going out (story 08-14), for 08-06, 08-07 and 08-09. None calls MMGate:
 * the job sends (`DisbursementJob`). `queue`, `resume` and `cancel` run in the caller's transaction,
 * which calls them before it locks its own rows, or it could cross the job; they never lock the gate.
 */
@Injectable()
export class Disbursements {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly hooks: DisbursementHooks,
    @Inject(MONEY_OUT_CONFIG) private readonly money: MoneyOutConfig,
  ) {}

  /** The whole day's limit (08-14): a single amount above it never fits in any day. */
  get dailyMaxXaf(): number {
    return this.money.dailyMaxXaf;
  }

  /**
   * What may still be queued under the day's limit (story 08-07): the limit, less what was asked in the
   * last 24 h and what is queued or under way and not asked yet. Above it the job stops the gate for
   * everyone: a caller who can wait queues only what fits. Reads only, takes no lock: two callers at
   * once see the same room.
   */
  async roomLeft(tx: Prisma.TransactionClient): Promise<number> {
    const now = await databaseNow(tx);
    // One statement, one snapshot: read in two, a piece the job commits between them would count in neither.
    const [row] = await tx.$queryRaw<{ taken: bigint }[]>`
      SELECT (${askedInADaySql(now)} + (
        SELECT COALESCE(sum(d."amountXaf" - (SELECT COALESCE(sum(o."amountXaf"), 0) FROM "ProviderOperation" o WHERE o."disbursementId" = d."id" AND o."state" <> 'CANCELLED')), 0)
        FROM "Disbursement" d WHERE d."status" IN ('QUEUED', 'IN_PROGRESS')
      ))::bigint AS "taken"`;
    return this.money.dailyMaxXaf - Number(row?.taken);
  }

  /**
   * One row, once per `(kind, originId)`: the same call again answers `already`, another number,
   * operator or amount throws; so does any number once the row's is masked. A retry (`retryOf`) is a
   * new row, once per failed row.
   */
  async queue(tx: Prisma.TransactionClient, request: QueueRequest): Promise<{ id: string; outcome: 'queued' | 'already' }> {
    const { kind, originId, operator, msisdn, amountXaf, retryOf } = request;
    if (!this.hooks.get(kind)) throw new DisbursementRefused('NO_HOOK');
    if (!Number.isInteger(amountXaf) || amountXaf < 1 || amountXaf > DISBURSEMENT_MAX_XAF) throw new DisbursementRefused('BAD_AMOUNT');
    if (typeof msisdn !== 'string' || !NATIONAL_MOBILE.test(msisdn)) throw new DisbursementRefused('BAD_NUMBER');
    const known = operatorOf(msisdn);
    if ((operator !== 'MTN' && operator !== 'ORANGE') || (known && known !== operator)) throw new DisbursementRefused('WRONG_OPERATOR');

    if (retryOf) await this.checkRetry(tx, retryOf, kind, originId, amountXaf);
    const id = randomUUID();
    const now = await databaseNow(tx);
    // Two calls for one origin at once: the second waits here for the first, then reads its row.
    const written = await tx.$executeRaw`
      INSERT INTO "Disbursement" ("id", "kind", "originId", "retryOfId", "operator", "msisdn", "amountXaf", "nextStepAt", "triesFrom", "createdAt", "updatedAt")
      VALUES (${id}::uuid, ${kind}::"DisbursementKind", ${originId}::uuid, ${retryOf ?? null}::uuid, ${operator}::"PaymentOperator", ${msisdn}, ${amountXaf}, ${now}, ${now}, ${now}, ${now})
      ON CONFLICT DO NOTHING`;
    if (written === 1) return { id, outcome: 'queued' };
    if (retryOf) throw new DisbursementRefused('ALREADY_RETRIED');
    const first = await tx.disbursement.findFirstOrThrow({ where: { kind, originId, retryOfId: null }, select: { id: true, operator: true, msisdn: true, amountXaf: true } });
    // Masked 30 days after its end, nothing tells whether it is the same number: refused, never « already » for another.
    if (first.msisdn !== msisdn || first.operator !== operator || first.amountXaf !== amountXaf) throw new DisbursementRefused('ORIGIN_ALREADY_QUEUED');
    return { id: first.id, outcome: 'already' };
  }

  /** The failed row, locked first: of the same origin, asked for exactly its unpaid part, never retried yet, no mismatch unanswered. */
  private async checkRetry(tx: Prisma.TransactionClient, retryOf: string, kind: DisbursementKind, originId: string, amountXaf: number): Promise<void> {
    await tx.$queryRaw`SELECT "id" FROM "Disbursement" WHERE "id" = ${retryOf}::uuid FOR UPDATE`;
    const failed = await tx.disbursement.findUnique({ where: { id: retryOf }, select: { kind: true, originId: true, status: true, amountXaf: true, mismatch: true, retry: { select: { id: true } }, operations: { select: { state: true, amountXaf: true } } } });
    if (failed?.status !== 'FAILED' || failed.kind !== kind || failed.originId !== originId) throw new DisbursementRefused('BAD_RETRY');
    if (failed.retry) throw new DisbursementRefused('ALREADY_RETRIED');
    if (failed.mismatch !== null) throw new DisbursementRefused('MISMATCH');
    const unpaid = failed.amountXaf - paidOf(failed.operations.map(({ state, amountXaf: piece }) => ({ state, amountXaf: piece ?? 0 })));
    if (amountXaf !== unpaid) throw new DisbursementRefused('BAD_RETRY');
  }

  /** A HELD one goes again: queued now, its refusals counted from here. */
  async resume(tx: Prisma.TransactionClient, disbursementId: string): Promise<void> {
    const row = await this.locked(tx, disbursementId);
    if (row.status !== 'HELD') throw new DisbursementRefused('NOT_HELD');
    const now = await databaseNow(tx);
    await tx.disbursement.update({ where: { id: disbursementId }, data: { status: 'QUEUED', reason: null, nextStepAt: now, triesFrom: now, alertedAt: null } });
  }

  /** A QUEUED or HELD one is given up, what was paid said to its origin. Refused once a call is under way or unknown. */
  async cancel(tx: Prisma.TransactionClient, disbursementId: string): Promise<void> {
    const row = await this.locked(tx, disbursementId);
    if (row.status !== 'QUEUED' && row.status !== 'HELD') throw new DisbursementRefused('NOT_CANCELLABLE');
    const hook = this.hooks.get(row.kind);
    if (!hook) throw new DisbursementRefused('NO_HOOK');
    await tx.disbursement.update({ where: { id: disbursementId }, data: { status: 'FAILED', reason: 'CANCELLED', settledAt: await databaseNow(tx) } });
    const paidXaf = paidOf(row.operations.map(({ state, amountXaf }) => ({ state, amountXaf: amountXaf ?? 0 })));
    await hook.settled(tx, { id: disbursementId, kind: row.kind, originId: row.originId, amountXaf: row.amountXaf, paidXaf, unpaidXaf: row.amountXaf - paidXaf, outcome: 'failed', reason: 'CANCELLED' });
  }

  private async locked(tx: Prisma.TransactionClient, disbursementId: string) {
    await tx.$queryRaw`SELECT "id" FROM "Disbursement" WHERE "id" = ${disbursementId}::uuid FOR UPDATE`;
    // Read once locked: what the job committed meanwhile is seen.
    const row = await tx.disbursement.findUnique({ where: { id: disbursementId }, select: { kind: true, originId: true, amountXaf: true, status: true, operations: { select: { state: true, amountXaf: true } } } });
    if (!row) throw new DisbursementRefused('NOT_FOUND');
    return row;
  }

  /**
   * The owner lets money leave again, by hand only, journaled. `stopId`: the stop they were shown
   * (`gate`); a newer cause since then throws, so a second click or an old page lifts nothing they
   * never saw. False when it was not stopped.
   */
  async restart(actorId: string, reason: string, stopId: string | null): Promise<boolean> {
    if (actorId === SYSTEM_ACTOR_ID) throw new DisbursementRefused('NOT_BY_HAND');
    return this.prisma.$transaction(async (tx) => {
      const gate = await lockGate(tx);
      if (!gate) throw new DisbursementRefused('NOT_FOUND');
      if (!gate.stoppedAt) return false;
      if (gate.stopId !== stopId) throw new DisbursementRefused('STOP_CHANGED');
      await tx.moneyOutGate.update({ where: { id: MONEY_OUT_GATE_ID }, data: { stoppedAt: null, stopCode: null, stopId: null, stopDisbursementId: null, alertedAt: null } });
      await this.audit.record(tx, { actorId, action: 'MONEY_OUT_RESTARTED', subjectType: 'MoneyOutGate', subjectId: MONEY_OUT_GATE_ID, reason, after: { cause: gate.stopCode } });
      return true;
    });
  }

  /** Whether money is stopped, and why. A missing row reads as stopped. */
  async gate(): Promise<{ stopped: boolean; stopCode: string | null; stopId: string | null; stoppedAt: Date | null }> {
    const row = await this.prisma.moneyOutGate.findUnique({ where: { id: MONEY_OUT_GATE_ID }, select: { stoppedAt: true, stopCode: true, stopId: true } });
    return { stopped: !row || row.stoppedAt !== null, stopCode: row?.stopCode ?? null, stopId: row?.stopId ?? null, stoppedAt: row?.stoppedAt ?? null };
  }
}
