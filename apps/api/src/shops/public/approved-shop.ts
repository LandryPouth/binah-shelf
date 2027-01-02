import { Prisma } from '../../generated/prisma/client.js';

/**
 * Only an APPROVED shop exists for a visitor (decision of 01/12/2026): its copies, its name,
 * its page. Read from `s` (Store). A pending, refused or draft shop is in no search, home or
 * book page answer.
 */
export function approvedShop(): Prisma.Sql {
  return Prisma.sql`s."status" = 'APPROVED'::"StoreStatus"`;
}

/**
 * The same rule read from a copy's shop id (`storeId`, e.g. `l."storeId"`), without joining
 * the shop: its shop is not among the shops not approved. For the scans of every copy in
 * stock (the search, the home). Written as `NOT IN` the hidden shops, a hashed subplan (one
 * probe per copy, whatever their number), never as a join on `status = 'APPROVED'`: without
 * statistics on `Store.status` (a fresh or small table autovacuum never analyses) the planner
 * took that join for one shop, started from Store_status_submittedAt_idx and read every copy
 * shop by shop then every book by its key (rayon by newest, 20 000 books: 105 ms p50 instead
 * of 55, CI p95 137 ms; plan.md Decisions). Store.id and Listing.storeId are never null, so
 * `NOT IN` keeps exactly the copies of approved shops.
 */
export function inApprovedShop(storeId: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`${storeId} NOT IN (SELECT h."id" FROM "Store" h WHERE h."status" <> 'APPROVED'::"StoreStatus")`;
}

/** The approved shop of `slug`, or null (unknown, or not approved): the public ratings' shop (story 18-04). */
export async function approvedShopBySlug(db: Pick<Prisma.TransactionClient, '$queryRaw'>, slug: string): Promise<{ id: string } | null> {
  const [shop] = await db.$queryRaw<{ id: string }[]>(Prisma.sql`SELECT s."id" FROM "Store" s WHERE s."slug" = ${slug} AND ${approvedShop()}`);
  return shop ?? null;
}
