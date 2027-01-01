import type { Prisma } from '../../generated/prisma/client.js';
import { bookedOrigins, cashOutOf, type CollectionEntry, collectionEntries, totals } from '../../ledger/public/index.js';
import { databaseNow } from '../database-clock.js';

/*
 * Our side of a comparison (story 08-09), read inside the caller's snapshot: reads only. The payments'
 * tables are read here, the ledger's through `ledger/public`, and the two are compared here.
 */

/** What moves while MMGate is asked: read before and after, the same twice or not compared. */
export type Money = { cashXaf: bigint; paidNotBookedXaf: bigint; inFlightOutXaf: bigint; inFlightInXaf: bigint };

/** One thing that does not add up: its ids (ours, never a name or a number), and the real count. */
export type Found = { count: number; ids: string[] };

/**
 * `unbooked`: payments received with no entry. `stray`: entries with no such payment, or not the one
 * they say (their operation's id). `payouts`: ended disbursements whose cash out is not what MMGate
 * paid. `old`: operations not final after 24 h, listed only.
 */
export type Gaps = { unbooked: Found; stray: Found; payouts: Found; old: Found };

export type Facts = Money & { feeMaxXaf: bigint; gaps: Gaps };

/** Ids kept for each list of a run. */
export const IDS_KEPT = 100;
/** Rows read at a time when a whole table is walked. */
const PAGE = 1_000;
/**
 * Money under way explains a difference for this long, and no more: an Orange code nobody dialed stays
 * « waiting » for ever, and a payout nobody can answer for would hide a loss of its amount without end.
 */
const IN_FLIGHT_HOURS = 48;
const OLD_AFTER_HOURS = 24;

const found = (): Found => ({ count: 0, ids: [] });
function add(list: Found, id: string): void {
  list.count++;
  if (list.ids.length < IDS_KEPT) list.ids.push(id);
}

export const sameMoney = (a: Money, b: Money): boolean =>
  a.cashXaf === b.cashXaf && a.paidNotBookedXaf === b.paidNotBookedXaf && a.inFlightOutXaf === b.inFlightOutXaf && a.inFlightInXaf === b.inFlightInXaf;

/** Our figures, and M: `feeMaxBps` of each operation that succeeded, rounded up one by one. */
async function figures(tx: Prisma.TransactionClient, feeMaxBps: number): Promise<Money & { feeMaxXaf: bigint }> {
  const now = await databaseNow(tx);
  const recent = new Date(now.getTime() - IN_FLIGHT_HOURS * 3_600_000);
  const [row] = await tx.$queryRaw<{ paid: bigint; out: bigint; inn: bigint; fee: bigint }[]>`
    SELECT
      COALESCE(SUM(o."amountXaf") FILTER (WHERE o."kind" = 'DISBURSE' AND o."state" = 'SUCCEEDED' AND d."status" NOT IN ('SUCCEEDED', 'FAILED')), 0)::bigint AS "paid",
      COALESCE(SUM(o."amountXaf") FILTER (WHERE o."kind" = 'DISBURSE' AND o."state" IN ('SENDING', 'ACCEPTED', 'PENDING', 'UNKNOWN', 'REQUIRES_REVIEW') AND o."createdAt" > ${recent}), 0)::bigint AS "out",
      COALESCE(SUM(i."amountXaf") FILTER (WHERE o."kind" = 'COLLECT' AND o."state" IN ('SENDING', 'ACCEPTED', 'PENDING', 'UNKNOWN', 'REQUIRES_REVIEW') AND o."createdAt" > ${recent}), 0)::bigint AS "inn",
      -- Fees not booked: every success. 08-16 will leave out the days whose fee is recorded.
      COALESCE(SUM((COALESCE(o."amountXaf", i."amountXaf")::bigint * ${feeMaxBps}::int + 9999) / 10000) FILTER (WHERE o."state" = 'SUCCEEDED'), 0)::bigint AS "fee"
    FROM "ProviderOperation" o
    LEFT JOIN "Disbursement" d ON d."id" = o."disbursementId"
    LEFT JOIN "PaymentIntent" i ON i."id" = o."intentId"`;
  const cash = (await totals(tx)).PROVIDER_CASH;
  return { cashXaf: BigInt(cash), paidNotBookedXaf: row!.paid, inFlightOutXaf: row!.out, inFlightInXaf: row!.inn, feeMaxXaf: row!.fee };
}

export async function moneyOf(tx: Prisma.TransactionClient): Promise<Money> {
  const { feeMaxXaf: _, ...money } = await figures(tx, 0);
  return money;
}

export async function factsOf(tx: Prisma.TransactionClient, feeMaxBps: number): Promise<Facts> {
  const gaps: Gaps = { unbooked: found(), stray: found(), payouts: found(), old: found() };
  await unbooked(tx, gaps.unbooked);
  await stray(tx, gaps.stray);
  await payouts(tx, gaps.payouts);
  await old(tx, gaps.old);
  return { ...(await figures(tx, feeMaxBps)), gaps };
}

/** Successful collections with no `COLLECTION` entry. */
async function unbooked(tx: Prisma.TransactionClient, list: Found): Promise<void> {
  let after: string | undefined;
  for (;;) {
    const page: { id: string }[] = await tx.providerOperation.findMany({
      where: { kind: 'COLLECT', state: 'SUCCEEDED', ...(after ? { id: { gt: after } } : {}) },
      orderBy: { id: 'asc' },
      take: PAGE,
      select: { id: true },
    });
    const booked = await bookedOrigins(tx, 'COLLECTION', page.map(({ id }) => id));
    for (const { id } of page) if (!booked.has(id)) add(list, id);
    if (page.length < PAGE) return;
    after = page.at(-1)!.id;
  }
}

type Booked = { kind: string; state: string; orderOutcome: string | null; intent: { orderId: string; amountXaf: number } | null };

/** Whether an entry says exactly what its payment did: our cash up by its amount, held for its order when it paid it, set aside otherwise. */
function entryTells(entry: CollectionEntry, operation: Booked | undefined): boolean {
  if (operation?.kind !== 'COLLECT' || operation.state !== 'SUCCEEDED' || !operation.intent) return false;
  const amount = BigInt(operation.intent.amountXaf);
  const kept = operation.orderOutcome === 'PAID' ? 'ESCROW_HELD' : 'SUSPENSE';
  return (
    entry.lines.length === 2 &&
    entry.lines.some((line) => line.account === 'PROVIDER_CASH' && line.amountXaf === amount) &&
    entry.lines.some((line) => line.account === kept && line.amountXaf === -amount && line.orderId === operation.intent!.orderId)
  );
}

/** `COLLECTION` entries whose operation does not exist, is no successful collection, or says something else. */
async function stray(tx: Prisma.TransactionClient, list: Found): Promise<void> {
  let after: string | null = null;
  for (;;) {
    const page: CollectionEntry[] = await collectionEntries(tx, after, PAGE);
    const operations = await tx.providerOperation.findMany({
      where: { id: { in: page.map((entry) => entry.originId) } },
      select: { id: true, kind: true, state: true, orderOutcome: true, intent: { select: { orderId: true, amountXaf: true } } },
    });
    const byId = new Map(operations.map((operation) => [operation.id, operation]));
    for (const entry of page) if (!entryTells(entry, byId.get(entry.originId))) add(list, entry.originId);
    if (page.length < PAGE) return;
    after = page.at(-1)!.id;
  }
}

/** Ended disbursements whose cash out in the ledger is not what their operations paid. */
async function payouts(tx: Prisma.TransactionClient, list: Found): Promise<void> {
  let after: string | undefined;
  for (;;) {
    const page: { id: string; operations: { amountXaf: number | null }[] }[] = await tx.disbursement.findMany({
      where: { status: { in: ['SUCCEEDED', 'FAILED'] }, ...(after ? { id: { gt: after } } : {}) },
      orderBy: { id: 'asc' },
      take: PAGE,
      select: { id: true, operations: { where: { state: 'SUCCEEDED' }, select: { amountXaf: true } } },
    });
    const out = await cashOutOf(tx, page.map(({ id }) => id));
    for (const { id, operations } of page) {
      const paid = operations.reduce((sum, { amountXaf }) => sum + BigInt(amountXaf ?? 0), 0n);
      if ((out.get(id) ?? 0n) !== paid) add(list, id);
    }
    if (page.length < PAGE) return;
    after = page.at(-1)!.id;
  }
}

async function old(tx: Prisma.TransactionClient, list: Found): Promise<void> {
  const where = {
    state: { in: ['SENDING' as const, 'ACCEPTED' as const, 'PENDING' as const, 'UNKNOWN' as const, 'REQUIRES_REVIEW' as const] },
    createdAt: { lt: new Date((await databaseNow(tx)).getTime() - OLD_AFTER_HOURS * 3_600_000) },
  };
  list.count = await tx.providerOperation.count({ where });
  list.ids = (await tx.providerOperation.findMany({ where, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: IDS_KEPT, select: { id: true } })).map(({ id }) => id);
}
