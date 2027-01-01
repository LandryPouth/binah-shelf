import type { Prisma } from '../generated/prisma/client.js';
import type { Locale } from '../generated/prisma/enums.js';

/** A shop as another module's admin decision needs it: its name, whose it is, and where to email them. */
export type ShopContact = {
  id: string;
  slug: string;
  name: string;
  ownerId: string | null;
  /** Null when the owner deleted their account (or the shop has none, a seed shop): nobody is emailed. */
  ownerEmail: string | null;
  /** The owner's account language (story 12-01), null when unset or nobody is emailed: the email's language. */
  ownerLocale: Locale | null;
  /** The owner's account name when the shop was approved (story 08-05), null when none was recorded. */
  ownerNameAtApproval: string | null;
};

/**
 * The shops `storeIds` by id, for the desk's book references (story 04-05: « Créée par <shop> »,
 * the admin's own shop, the email of a refusal or a merge) and the owner's new-order email
 * (story 14-05: orders never read the owner's account itself). Read with `db` (a transaction's
 * client inside a decision).
 */
export async function shopContacts(db: Pick<Prisma.TransactionClient, 'store'>, storeIds: string[]): Promise<Map<string, ShopContact>> {
  const unique = [...new Set(storeIds)];
  if (unique.length === 0) return new Map();
  const rows = await db.store.findMany({
    where: { id: { in: unique } },
    select: { id: true, slug: true, name: true, ownerId: true, ownerNameAtApproval: true, owner: { select: { email: true, deletedAt: true, locale: true } } },
  });
  return new Map(
    rows.map(({ owner, ...row }) => {
      const live = owner && !owner.deletedAt ? owner : null;
      return [row.id, { ...row, ownerEmail: live?.email ?? null, ownerLocale: live?.locale ?? null }];
    }),
  );
}
