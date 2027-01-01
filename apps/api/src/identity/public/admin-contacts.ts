import type { Prisma } from '../../generated/prisma/client.js';
import type { UserLocale } from '../locale.js';

/** An admin's address and language, for a message of the platform to its owners. */
export type AdminContact = { email: string; locale: UserLocale | null };

/**
 * The live `ADMIN` accounts whose address is confirmed (story 08-13's late orders): the only
 * addresses the platform knows for its owner. Never exposed by a route.
 */
export async function adminContacts(db: Pick<Prisma.TransactionClient, 'user'>): Promise<AdminContact[]> {
  return db.user.findMany({ where: { role: 'ADMIN', deletedAt: null, emailVerifiedAt: { not: null } }, orderBy: { email: 'asc' }, select: { email: true, locale: true } });
}
