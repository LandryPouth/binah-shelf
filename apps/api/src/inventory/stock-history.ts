import { Prisma } from '../generated/prisma/client.js';

/**
 * Of the copies `listingIds`, those whose stock moved after it opened (any movement but
 * `OPENING_BALANCE`): their history is kept forever (story 05-01, plan « kept forever »), so
 * `listings` never deletes them; a copy with only its opening balance (a draft never corrected)
 * still goes, its movement with it (cascade).
 */
export async function withStockHistory(tx: Prisma.TransactionClient, listingIds: string[]): Promise<Set<string>> {
  if (listingIds.length === 0) return new Set();
  const rows = await tx.stockMovement.findMany({
    where: { listingId: { in: listingIds }, type: { not: 'OPENING_BALANCE' } },
    distinct: ['listingId'],
    select: { listingId: true },
  });
  return new Set(rows.map((row) => row.listingId));
}
