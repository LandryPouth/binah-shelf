import { Prisma } from '../../generated/prisma/client.js';

/**
 * Only an APPROVED shop exists for a visitor (decision of 01/12/2026): its copies, its name,
 * its page. Read from `s` (Store). A pending, refused or draft shop is in no search, home or
 * book page answer.
 */
export function approvedShop(): Prisma.Sql {
  return Prisma.sql`s."status" = 'APPROVED'::"StoreStatus"`;
}
