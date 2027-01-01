import { Prisma } from '../generated/prisma/client.js';

/**
 * « Vous l'avez déjà eu en stock » (story 11-05, the green dot of « Demandes »): of the books
 * `bookIds`, those the shop `storeId` has published a copy of, under either title (story 15-14: a
 * copy of any printing of the work), whatever became of it since (sold out, withdrawn), never a
 * draft it never published. For `requests`, which never reads `Listing` itself; one shop's own
 * history only, never another's.
 */
export async function everListedAmong(db: Pick<Prisma.TransactionClient, '$queryRaw'>, storeId: string, bookIds: readonly string[]): Promise<string[]> {
  if (bookIds.length === 0) return [];
  const rows = await db.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT b."id" FROM "Book" b
    WHERE b."id" = ANY(${[...bookIds]}::uuid[])
      AND b."workId" IN (
        SELECT p."workId" FROM "Listing" l JOIN "Book" p ON p."id" = l."bookId"
        WHERE l."storeId" = ${storeId}::uuid AND l."publishedAt" IS NOT NULL)`);
  return rows.map((row) => row.id);
}
