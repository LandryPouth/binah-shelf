import type { Prisma } from '../generated/prisma/client.js';

/*
 * What is read of the ledger beyond an account's balance (story 08-16; 08-09's view reads it too).
 * Reads only.
 */

/**
 * What the shops owe the platform: the sum of their `SHOP_AVAILABLE` balances below 0 (a refund after
 * a payout), as a positive figure. A shop the platform owes adds nothing.
 */
export async function owedByShops(db: Pick<Prisma.TransactionClient, 'ledgerEntry'>): Promise<number> {
  const shops = await db.ledgerEntry.groupBy({ by: ['storeId'], where: { account: 'SHOP_AVAILABLE' }, _sum: { amountXaf: true } });
  // As stored, a debit is positive: on this account, what the shop owes.
  const owed = shops.reduce((sum, { _sum }) => ((_sum.amountXaf ?? 0n) > 0n ? sum + _sum.amountXaf! : sum), 0n);
  if (owed > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError(`A ledger sum of ${owed} is above what a number holds exactly`);
  return Number(owed);
}

/** When the first payment was received, or null: before it, MMGate has taken no fee. */
export async function firstCollectionAt(db: Pick<Prisma.TransactionClient, 'ledgerTransaction'>): Promise<Date | null> {
  const first = await db.ledgerTransaction.findFirst({ where: { originKind: 'COLLECTION' }, orderBy: { createdAt: 'asc' }, select: { createdAt: true } });
  return first?.createdAt ?? null;
}
