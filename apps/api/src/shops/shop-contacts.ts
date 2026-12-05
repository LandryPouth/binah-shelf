import type { Prisma } from '../generated/prisma/client.js';

/** A shop as another module's admin decision needs it: its name, whose it is, and where to email them. */
export type ShopContact = {
  id: string;
  slug: string;
  name: string;
  ownerId: string | null;
  /** Null when the owner deleted their account (or the shop has none, a seed shop): nobody is emailed. Admin use only. */
  ownerEmail: string | null;
};

/**
 * The shops `storeIds` by id, for the desk's book references (story 04-05: « Créée par <shop> »,
 * the admin's own shop, the email of a refusal or a merge). Read with `db` (a transaction's
 * client inside a decision).
 */
export async function shopContacts(db: Pick<Prisma.TransactionClient, 'store'>, storeIds: string[]): Promise<Map<string, ShopContact>> {
  const unique = [...new Set(storeIds)];
  if (unique.length === 0) return new Map();
  const rows = await db.store.findMany({
    where: { id: { in: unique } },
    select: { id: true, slug: true, name: true, ownerId: true, owner: { select: { email: true, deletedAt: true } } },
  });
  return new Map(
    rows.map(({ owner, ...row }) => [row.id, { ...row, ownerEmail: owner && !owner.deletedAt ? owner.email : null }]),
  );
}
