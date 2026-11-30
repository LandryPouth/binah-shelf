import { Prisma } from '../generated/prisma/client.js';

/*
 * The one place the search reads copies and shops. Listings belong to epic 04 and shops to
 * epic 03, which do not exist as modules yet. These two fragments are the seam: when they
 * do, they move behind their public interface (a read model or a view they own) and the
 * search keeps calling them by these names and reading the columns they name, nothing else
 * of theirs. Neither fragment knows the caller's query: each reads a CTE the caller names
 * and answers with its own columns.
 *
 * Two fragments, not one, for the cost of a broad search (« de » on a large catalogue):
 * ordering and counting need only ids, price and rank, so every matching copy is carried
 * narrow, and only the page's copies are read in full (review round 2: execution halved).
 */

/** The name of a CTE the caller defines; a fixed identifier, never a value. */
export type CteName = Prisma.Sql & { readonly __cte: true };

export function cte(name: string): CteName {
  if (!/^[a-z_]+$/.test(name)) throw new Error(`Not a CTE name: ${name}`);
  return Prisma.raw(name) as CteName;
}

/**
 * The copies in stock (rule P3: quantity above zero) of the books in the CTE `books`, which
 * has an `id` column. Columns: `listingId`, `priceXaf`, `bookId`, `storeId`, plus the columns
 * of `books` the caller lists in `bookColumns`, read from it as `f`. Each copy names its own
 * shop (rule P5).
 */
export function inStockCopies(books: CteName, bookColumns: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`
    SELECT l."id" AS "listingId", l."priceXaf", l."bookId", l."storeId", ${bookColumns}
    FROM ${books} f
    JOIN "Listing" l ON l."bookId" = f."id" AND l."quantity" > 0`;
}

/** What `copyDetails` answers for each copy, under these column names. */
export type CopyDetails = {
  listingId: string;
  condition: string;
  photoUrl: string | null;
  storeSlug: string;
  storeName: string;
  district: string;
};

/**
 * What a reader sees of the copies in the CTE `copies` (which has `listingId`): one row each,
 * with the columns of `CopyDetails` (condition, photo, and the shop's slug, name, district).
 */
export function copyDetails(copies: CteName): Prisma.Sql {
  return Prisma.sql`
    SELECT c."listingId", l."condition", l."photoUrl",
           s."slug" AS "storeSlug", s."name" AS "storeName", s."district"
    FROM ${copies} c
    JOIN "Listing" l ON l."id" = c."listingId"
    JOIN "Store" s ON s."id" = l."storeId"`;
}
