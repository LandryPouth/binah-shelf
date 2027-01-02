import type { Prisma } from '../generated/prisma/client.js';
import type { LedgerAccount, LedgerOriginKind } from '../generated/prisma/enums.js';

/*
 * What is read of the ledger beyond an account's balance (story 08-09; 08-16 writes `owedByShops` the
 * same way). Reads only. `ledger` may not read the payments' tables: the caller compares.
 */

/** A sum as a number; one no number holds exactly is an error, never rounded. */
function francs(sum: bigint): number {
  if (sum > BigInt(Number.MAX_SAFE_INTEGER) || sum < -BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError(`A ledger sum of ${sum} is above what a number holds exactly`);
  return Number(sum);
}

/**
 * What the shops owe the platform: the sum of their `SHOP_AVAILABLE` balances below 0 (a refund after
 * a payout), as a positive figure. A shop the platform owes adds nothing.
 */
export async function owedByShops(db: Pick<Prisma.TransactionClient, 'ledgerEntry'>): Promise<number> {
  const shops = await db.ledgerEntry.groupBy({ by: ['storeId'], where: { account: 'SHOP_AVAILABLE' }, _sum: { amountXaf: true } });
  // As stored, a debit is positive: on this account, what the shop owes.
  return francs(shops.reduce((sum, { _sum }) => ((_sum.amountXaf ?? 0n) > 0n ? sum + _sum.amountXaf! : sum), 0n));
}

/** One entry of a payment received, its lines as stored (a debit positive). */
export type CollectionEntry = { id: string; originId: string; lines: { account: LedgerAccount; amountXaf: bigint; orderId: string | null }[] };

/** The `COLLECTION` entries, `take` at a time after the one whose `id` is given, for a walk of them all. */
export async function collectionEntries(db: Pick<Prisma.TransactionClient, 'ledgerTransaction'>, after: string | null, take: number): Promise<CollectionEntry[]> {
  const rows = await db.ledgerTransaction.findMany({
    where: { originKind: 'COLLECTION', ...(after ? { id: { gt: after } } : {}) },
    orderBy: { id: 'asc' },
    take,
    select: { id: true, originId: true, entries: { select: { account: true, amountXaf: true, orderId: true } } },
  });
  return rows.map(({ id, originId, entries }) => ({ id, originId, lines: entries }));
}

/** Which of `originIds` have an entry of `originKind`. */
export async function bookedOrigins(db: Pick<Prisma.TransactionClient, 'ledgerTransaction'>, originKind: LedgerOriginKind, originIds: string[]): Promise<Set<string>> {
  const rows = await db.ledgerTransaction.findMany({ where: { originKind, originId: { in: originIds } }, select: { originId: true } });
  return new Set(rows.map((row) => row.originId));
}

/** What the ledger took out of the cash for each disbursement of `ids` (its payout or refund settled); 0 when absent. */
export async function cashOutOf(db: Pick<Prisma.TransactionClient, 'ledgerTransaction'>, ids: string[]): Promise<Map<string, bigint>> {
  const rows = await db.ledgerTransaction.findMany({
    where: { originKind: { in: ['PAYOUT_SETTLED', 'REFUND_SETTLED'] }, originId: { in: ids } },
    select: { originId: true, entries: { where: { account: 'PROVIDER_CASH' }, select: { amountXaf: true } } },
  });
  const out = new Map<string, bigint>();
  // The cash line is a credit, stored below 0.
  for (const row of rows) out.set(row.originId, row.entries.reduce((sum, line) => sum - line.amountXaf, out.get(row.originId) ?? 0n));
  return out;
}

/** A shop's money, each on its natural side: available below 0 is what it owes. */
export type ShopBalance = { storeId: string; heldXaf: number; availableXaf: number; inFlightXaf: number };

/** Where a page of shops ended: the last one's available figure and id. */
export type ShopCursor = { availableXaf: bigint; storeId: string };

/**
 * The shops with money, `take` of them after `after`: those that owe first (the most owed first),
 * then by what is available, the most first, then by id. A shop with nothing held, available, owed
 * nor on its way is not listed.
 */
export async function shopBalances(db: Pick<Prisma.TransactionClient, '$queryRaw'>, after: ShopCursor | null, take: number): Promise<ShopBalance[]> {
  // The sort: owing shops in group 0 by what they owe (the available figure rising), the others in
  // group 1 by the available figure falling.
  const rank = (available: bigint) => ({ group: available < 0n ? 0 : 1, key: available < 0n ? available : -available });
  const last = after ? { ...rank(after.availableXaf), storeId: after.storeId } : { group: -1, key: 0n, storeId: '00000000-0000-0000-0000-000000000000' };
  const rows = await db.$queryRaw<{ storeId: string; held: bigint; available: bigint; flying: bigint }[]>`
    WITH shops AS (
      SELECT "storeId",
        COALESCE(-SUM("amountXaf") FILTER (WHERE "account" = 'ESCROW_HELD'), 0)::bigint AS held,
        COALESCE(-SUM("amountXaf") FILTER (WHERE "account" = 'SHOP_AVAILABLE'), 0)::bigint AS available,
        COALESCE(-SUM("amountXaf") FILTER (WHERE "account" = 'PAYOUT_IN_FLIGHT'), 0)::bigint AS flying
      FROM "LedgerEntry"
      WHERE "storeId" IS NOT NULL AND "account" IN ('ESCROW_HELD', 'SHOP_AVAILABLE', 'PAYOUT_IN_FLIGHT')
      GROUP BY "storeId"
    ), ranked AS (
      SELECT *, CASE WHEN available < 0 THEN 0 ELSE 1 END AS grp, CASE WHEN available < 0 THEN available ELSE -available END AS key
      FROM shops WHERE held <> 0 OR available <> 0 OR flying <> 0
    )
    SELECT "storeId", held, available, flying FROM ranked
    WHERE (grp, key, "storeId") > (${last.group}::int, ${last.key}::bigint, ${last.storeId}::uuid)
    ORDER BY grp, key, "storeId" LIMIT ${take}::int`;
  return rows.map((row) => ({ storeId: row.storeId, heldXaf: francs(row.held), availableXaf: francs(row.available), inFlightXaf: francs(row.flying) }));
}

/** When the first payment was received, or null: before it, MMGate has taken no fee. */
export async function firstCollectionAt(db: Pick<Prisma.TransactionClient, 'ledgerTransaction'>): Promise<Date | null> {
  const first = await db.ledgerTransaction.findFirst({ where: { originKind: 'COLLECTION' }, orderBy: { createdAt: 'asc' }, select: { createdAt: true } });
  return first?.createdAt ?? null;
}
