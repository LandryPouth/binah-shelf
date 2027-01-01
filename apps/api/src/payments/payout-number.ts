import type { AuditService } from '../audit/public/index.js';
import { type PayoutNumber, Prisma } from '../generated/prisma/client.js';
import type { PaymentOperator, PayoutNumberStatus } from '../generated/prisma/enums.js';
import { maskPhone } from '../phone-verification/public/index.js';
import { approvedShop } from '../shops/public/index.js';

/*
 * A shop's payout number (story 08-05): the rules every writer of `PayoutNumber` shares. The states
 * and who moves them are in the story's plan; the database's own guards in the migration.
 */

export const PAYOUT_NUMBER_SET = 'PAYOUT_NUMBER_SET';
export const PAYOUT_NUMBER_CHANGED = 'PAYOUT_NUMBER_CHANGED';
export const PAYOUT_NUMBER_DECIDED = 'PAYOUT_NUMBER_DECIDED';
export const PAYOUT_NUMBER_CANCELLED = 'PAYOUT_NUMBER_CANCELLED';
export const PAYOUT_NUMBER_BLOCKED = 'PAYOUT_NUMBER_BLOCKED';

/** A holder's name left unanswered this long is void: the number is typed again (review 2). */
export const HOLDER_ANSWER_MS = 7 * 24 * 3600_000;

/** A number the admin blocked: refused after it had been confirmed. One refused at its decision never was. */
export const isBlocked = (row: Pick<PayoutNumber, 'status' | 'confirmedAt'>) => row.status === 'REFUSED' && row.confirmedAt !== null;

/** Rule A7: a change takes effect 72 h after it is confirmed. */
export const CHANGE_PROTECTION_MS = 72 * 3600_000;

/** A shop has at most one row in these states (`PayoutNumber_one_in_progress`). */
export const IN_PROGRESS: readonly PayoutNumberStatus[] = ['CODE_SENT', 'HOLDER_PENDING', 'AWAITING_SHOP', 'NEEDS_OWNER', 'SCHEDULED'];

export const e164Of = (msisdn: string) => `+237${msisdn}`;
export const maskedNumber = (msisdn: string) => maskPhone(e164Of(msisdn));

/**
 * One write of a shop's numbers at a time, held to the transaction's end: taken before any read a
 * write rests on, so two changes, or a change and a cancel, happen one after the other.
 *
 * Lock order: this lock first, then any row (`User`, `Store`, `PayoutNumber`, a code). A
 * transaction that locks the shop's row and takes this one after may deadlock with a writer; the
 * account's deletion takes it before anything else (`AccountDeletionHooks.registerLock`).
 */
export async function lockStore(tx: Pick<Prisma.TransactionClient, '$executeRaw'>, storeId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`payout-number:${storeId}`}))`;
}

/**
 * A change whose 72 h passed, on the database's clock, becomes the active number. Under
 * `lockStore`. Reads never wait for this: they compute the same from the clock.
 */
export async function promoteDue(tx: Prisma.TransactionClient, storeId: string): Promise<void> {
  const [due] = await tx.$queryRaw<{ id: string; activeFrom: Date }[]>`
    SELECT "id", "activeFrom" FROM "PayoutNumber"
    WHERE "storeId" = ${storeId}::uuid AND "status" = 'SCHEDULED' AND "activeFrom" <= clock_timestamp() AT TIME ZONE 'UTC'`;
  if (!due) return;
  await tx.payoutNumber.updateMany({ where: { storeId, status: 'ACTIVE' }, data: { status: 'REPLACED', replacedAt: due.activeFrom } });
  await tx.payoutNumber.updateMany({ where: { id: due.id, status: 'SCHEDULED' }, data: { status: 'ACTIVE' } });
}

/** The number paid at `now`, and the one still on its way, out of a shop's rows. */
export function effective(rows: readonly PayoutNumber[], now: Date): { active: PayoutNumber | null; pending: PayoutNumber | null } {
  const due = (row: PayoutNumber) => row.status === 'SCHEDULED' && row.activeFrom !== null && row.activeFrom <= now;
  const active = rows.find(due) ?? rows.find((row) => row.status === 'ACTIVE') ?? null;
  const pending = rows.find((row) => IN_PROGRESS.includes(row.status) && !due(row)) ?? null;
  return { active, pending };
}

/** A confirmed or blocked number is said on the seller's pages this long, whatever became of its email. */
export const CONFIRMED_NOTICE_MS = 7 * 24 * 3600_000;

/** What 08-06 pays to. */
export type ReadyPayoutNumber = { payoutNumberId: string; operator: PaymentOperator; msisdn: string };

/** A transaction's client: the bare one has `$connect`, which this refuses. */
type InTransaction = Pick<Prisma.TransactionClient, '$queryRaw' | '$executeRaw'> & { $connect?: never };

/**
 * The number the shop may be paid on now, on the database's clock, or null: the only way another
 * module reads one. Null means « pay nothing ». A change not yet due leaves the old number; a number
 * waiting for its code, its holder check or the admin is never answered, nor one the admin blocked,
 * nor any of a shop that is not approved (pending, suspended): its row is locked `FOR SHARE`, so a
 * suspension waits for the caller's transaction.
 *
 * It takes the shop's lock, so a cancel still being written is waited for. The caller's contract:
 * - inside the transaction that records the payout: the number then cannot move before it commits.
 *   A call outside one is refused, by the type and, where a caller's type widened the client, at
 *   run time (both locks would be gone before the caller writes);
 * - as that transaction's first statement, before any row lock (`lockStore`'s order): the account's
 *   deletion takes the shop's lock, then the `User` row, then payment rows, so a transaction already
 *   holding one of them may deadlock with it;
 * - one shop per transaction, or several shops in a fixed order;
 * - a short transaction, with no provider call in it: the shop's writes and its suspension wait.
 *
 * READ COMMITTED only: an older snapshot would answer a number replaced or cancelled since, so it
 * throws.
 */
export async function payoutNumberReady(db: InTransaction, storeId: string): Promise<ReadyPayoutNumber | null> {
  // Only the bare client can connect: Prisma hides `$connect` from a transaction's.
  if (typeof (db as { $connect?: unknown }).$connect === 'function') throw new Error('payoutNumberReady: call it inside a transaction');
  const [level] = await db.$queryRaw<{ isolation: string }[]>`SELECT current_setting('transaction_isolation') AS "isolation"`;
  if (level?.isolation !== 'read committed') throw new Error(`payoutNumberReady: READ COMMITTED only, not ${level?.isolation}`);
  await lockStore(db, storeId);
  return payableNumber(db, storeId, true);
}

/**
 * The number `payoutNumberReady` would answer, read with no lock at all: for what only reads it (the
 * disbursement's `maySend` and the shop's « Prochain versement », story 08-06). It records no payout:
 * the number may move as soon as it is read.
 */
export async function payableNumberNow(db: Pick<Prisma.TransactionClient, '$queryRaw'>, storeId: string): Promise<ReadyPayoutNumber | null> {
  return payableNumber(db, storeId, false);
}

/** The one text of « which number may be paid now », `lock` holding the shop's row `FOR SHARE`. */
async function payableNumber(db: Pick<Prisma.TransactionClient, '$queryRaw'>, storeId: string, lock: boolean): Promise<ReadyPayoutNumber | null> {
  const [row] = await db.$queryRaw<ReadyPayoutNumber[]>`
    SELECT p."id" AS "payoutNumberId", p."operator"::text AS "operator", p."msisdn" FROM "PayoutNumber" p
    JOIN "Store" s ON s."id" = p."storeId" AND ${approvedShop()}
    WHERE p."storeId" = ${storeId}::uuid AND p."status" IN ('ACTIVE', 'SCHEDULED')
      AND p."activeFrom" <= clock_timestamp() AT TIME ZONE 'UTC' AND p."msisdn" ~ '^6[0-9]{8}$'
    ORDER BY p."activeFrom" DESC LIMIT 1
    ${lock ? Prisma.sql`FOR SHARE OF s` : Prisma.empty}`;
  return row ?? null;
}

/** Who confirmed: the shop (« Oui ») or the admin's decision. */
export type Confirmation = { confirmedByShopAt: Date } | { decidedAt: Date; decidedById: string; decisionReason: string };

/**
 * The confirmation, the one place a number becomes payable: the shop's first is paid at once, any
 * later one 72 h after `now` (the database's clock), the old one paid until then. Writes the
 * journal line (the masked number, never the holder's name). Under `lockStore`.
 */
export async function confirmNumber(tx: Prisma.TransactionClient, audit: AuditService, row: PayoutNumber, actorId: string, by: Confirmation, now: Date): Promise<PayoutNumber> {
  const change = (await tx.payoutNumber.count({ where: { storeId: row.storeId, activeFrom: { not: null } } })) > 0;
  const current = change ? await tx.payoutNumber.findFirst({ where: { storeId: row.storeId, status: 'ACTIVE' }, select: { id: true, msisdn: true } }) : null;
  const activeFrom = change ? new Date(now.getTime() + CHANGE_PROTECTION_MS) : now;
  const confirmed = await tx.payoutNumber.update({
    where: { id: row.id },
    data: { ...by, confirmedAt: now, change, replacesId: current?.id ?? null, activeFrom, status: change ? 'SCHEDULED' : 'ACTIVE' },
  });
  await audit.record(tx, {
    actorId,
    action: change ? PAYOUT_NUMBER_CHANGED : PAYOUT_NUMBER_SET,
    subjectType: 'Store',
    subjectId: row.storeId,
    ...(current && { before: { phone: maskedNumber(current.msisdn) } }),
    after: { phone: maskedNumber(row.msisdn), operator: row.operator, activeFrom: activeFrom.toISOString() },
  });
  return confirmed;
}
