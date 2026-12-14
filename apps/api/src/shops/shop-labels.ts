import type { Prisma } from '../generated/prisma/client.js';
import type { StoreStatus } from '../generated/prisma/enums.js';

/** A shop as the owner's « Journal » names it (story 10-02): its name, and its status for the guichet's detail. */
export type ShopLabel = { name: string; status: StoreStatus };

/** The shops `storeIds` by id, in one read for a whole page; an id with no shop is absent from the map. */
export async function shopLabels(db: Pick<Prisma.TransactionClient, 'store'>, storeIds: Iterable<string>): Promise<Map<string, ShopLabel>> {
  const unique = [...new Set(storeIds)];
  if (unique.length === 0) return new Map();
  const rows = await db.store.findMany({ where: { id: { in: unique } }, select: { id: true, name: true, status: true } });
  return new Map(rows.map((row) => [row.id, { name: row.name, status: row.status }]));
}
