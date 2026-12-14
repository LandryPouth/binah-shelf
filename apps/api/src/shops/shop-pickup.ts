import type { Prisma } from '../generated/prisma/client.js';

/** Where a buyer collects an order at its shop (story 07-01): the shop's address as its seller writes it. */
export type ShopPickup = { slug: string; address: string | null };

/**
 * The pickup point of the shop `storeId` (story 07-01, « Retrait à la boutique · <address> »),
 * read live: the shop may move, the buyer goes to where it is now. Null for an unknown shop.
 * Only for an order's own buyer or seller (`orders` checks who asks); the address of a shop is
 * public on its page anyway (story 03-02).
 */
export async function shopPickup(db: Prisma.TransactionClient, storeId: string): Promise<ShopPickup | null> {
  return db.store.findUnique({ where: { id: storeId }, select: { slug: true, address: true } });
}

/** The slugs of the shops `storeIds` (story 07-05: « Mes commandes » links each row's shop), whatever their status. */
export async function shopSlugs(db: Prisma.TransactionClient, storeIds: string[]): Promise<Map<string, string>> {
  if (storeIds.length === 0) return new Map();
  const rows = await db.store.findMany({ where: { id: { in: storeIds } }, select: { id: true, slug: true } });
  return new Map(rows.map((row) => [row.id, row.slug]));
}

/**
 * The number a buyer writes to on WhatsApp (story 11-08): the shop's `phone` as it is now (it may
 * change it, 03-02), its digits without `+`, only while the shop is APPROVED or SUSPENDED (story
 * 10-03: the buyer of an accepted order can still reach a suspended shop about it). Null otherwise, or
 * without a phone. Only for `orders` once `contactOpen` says so: the number is never public.
 */
export async function shopWhatsApp(db: Prisma.TransactionClient, storeId: string): Promise<string | null> {
  const shop = await db.store.findUnique({ where: { id: storeId }, select: { phone: true, status: true } });
  if (!shop?.phone || (shop.status !== 'APPROVED' && shop.status !== 'SUSPENDED')) return null;
  return shop.phone.replace(/\D/g, '');
}
