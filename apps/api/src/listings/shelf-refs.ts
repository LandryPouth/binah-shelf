import type { Prisma } from '../generated/prisma/client.js';

/**
 * The seller's own « Votre référence » of the copies `listingIds` (« rayon Jeunesse, étagère 2 »),
 * for the parcel's page (story 07-07): only copies of `storeId`, so another shop's note is never
 * read whatever id is asked. A copy deleted since, or with no note, is absent from the map. Never
 * shown to a reader. One statement, read through `db` (the caller's transaction when it has one).
 */
export async function shelfRefsOf(db: Prisma.TransactionClient, storeId: string, listingIds: readonly string[]): Promise<Map<string, string>> {
  if (listingIds.length === 0) return new Map();
  const rows = await db.listing.findMany({ where: { id: { in: [...listingIds] }, storeId, sellerRef: { not: null } }, select: { id: true, sellerRef: true } });
  return new Map(rows.map((row) => [row.id, row.sellerRef!]));
}
