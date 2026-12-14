import type { Prisma } from '../generated/prisma/client.js';

/**
 * « Vous l'avez déjà eu en stock » (story 11-05, the green dot of « Demandes »): the books the shop
 * `storeId` has published a copy of, whatever became of it since (sold out, withdrawn), never a
 * draft it never published. A filter on `Book` for `requests`, which never reads `Listing` itself;
 * one shop's own history only, never another's.
 */
export function everListedBy(storeId: string): Prisma.BookWhereInput {
  return { listings: { some: { storeId, publishedAt: { not: null } } } };
}
