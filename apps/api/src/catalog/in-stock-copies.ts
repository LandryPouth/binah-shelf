import { Prisma } from '../generated/prisma/client.js';

/*
 * The one place the search reads copies and shops. Listings belong to epic 04 and shops to
 * epic 03, which do not exist as modules yet. These two fragments are the seam: when they
 * do, they move behind their public interface (a read model or a view they own) and the
 * search keeps calling them by these names, nothing else of theirs.
 *
 * Two fragments, not one, for the cost of a broad search (« de » on a large catalogue):
 * ordering and counting need only ids, price and rank, so every matching copy is carried
 * narrow, and only the page's copies are read in full (review round 2: execution halved).
 */

/**
 * The copies in stock (rule P3: quantity above zero) of the books in the CTE `found`.
 * Columns: listingId, priceXaf, bookId, storeId, plus every column of `found` the caller
 * lists in `bookColumns`. Each copy names its own shop (rule P5).
 */
export function inStockCopies(bookColumns: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`
    SELECT l."id" AS "listingId", l."priceXaf", l."bookId", l."storeId", ${bookColumns}
    FROM found f
    JOIN "Listing" l ON l."bookId" = f."id" AND l."quantity" > 0`;
}

/**
 * What a reader sees of the copies in `page` (a CTE with listingId and storeId): condition,
 * photo, and the shop's slug, name and district. Joined as `l` (listing) and `s` (shop).
 */
export function copyDetails(): Prisma.Sql {
  return Prisma.sql`
    JOIN "Listing" l ON l."id" = p."listingId"
    JOIN "Store" s ON s."id" = p."storeId"`;
}
