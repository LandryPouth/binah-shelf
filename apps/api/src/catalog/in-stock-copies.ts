import { Prisma } from '../generated/prisma/client.js';
import { approvedShop, inApprovedShop } from '../shops/public/index.js';

/*
 * The one place the catalog (the search, the public home and the book page) reads copies and
 * shops. Listings belong to epic 04 and shops to epic 03. These fragments are the seam: the
 * search, the home and the book page call them by these names and read the columns they name,
 * nothing else of theirs. Only an approved shop exists for a visitor (story 03-01): every
 * fragment keeps the shops `approvedShop()` of `shops/public` accepts (`inApprovedShop()` in
 * the two scans of every copy in stock, where a join on the status misled the planner), so a
 * pending shop's copies are in no answer. No fragment knows the caller's query: each reads a CTE the caller
 * names (or the tables alone) and answers with its own columns. The in-stock rule (P3) and
 * the shop's columns are written once, below.
 *
 * Two fragments, not one, for the cost of a broad search (« de » on a large catalogue):
 * ordering and counting need only ids, price and rank, so every matching copy is carried
 * narrow, and only the page's copies are read in full (review round 2: execution halved).
 */

/**
 * A copy of an approved reference (story 04-04, decided by the human on 02/12/2026): its edition
 * and its work both APPROVED. A copy of a reference a seller proposed waits « En attente de
 * vérification » and is no reader's until Binah Shelf approves it; then it is public with no
 * write on the copy. Read as « no unapproved edition or work by this id » (the partial indexes
 * Book_unapproved_idx and BookEdition_unapproved_idx hold only the few waiting or refused ones,
 * so the broadest search does not read every edition). Read from `l` (Listing).
 */
const APPROVED_REFERENCE = Prisma.sql`NOT EXISTS (SELECT 1 FROM "BookEdition" ue WHERE ue."id" = l."editionId" AND ue."status" <> 'APPROVED'::"ReferenceStatus")
  AND NOT EXISTS (SELECT 1 FROM "Book" ub WHERE ub."id" = l."bookId" AND ub."status" <> 'APPROVED'::"ReferenceStatus")`;

/**
 * A copy its seller published (story 04-02): a DRAFT, or a copy WITHDRAWN (story 04-06), is
 * no reader's; nor, from story 04-04, a copy of a reference not approved. Read from `l` (Listing).
 */
const PUBLISHED = Prisma.sql`l."status" = 'PUBLISHED'::"ListingStatus" AND ${APPROVED_REFERENCE}`;

/**
 * A public copy in stock (decided by the human on 02/12/2026): published (of an approved
 * reference), and rule P3, its quantity above zero. Every fragment below also keeps only
 * approved shops. Read from `l` (Listing).
 */
const IN_STOCK = Prisma.sql`${PUBLISHED} AND l."quantity" > 0`;

/**
 * Rule P3 for a copy already read, the TypeScript twin of `IN_STOCK`'s quantity test: in stock
 * while its quantity is above zero (« En ligne », else « Épuisé » in « Mes livres », 04-06). The two change together: epic 05 makes it « available = on hand −
 * reserved » (inventory), here and in `IN_STOCK`, nowhere else.
 */
export const hasStock = (copy: { quantity: number }): boolean => copy.quantity > 0;

/** What a reader sees of a copy's shop, read from `s` (Store), under the names of `CopyDetails`. */
const STORE_COLUMNS = Prisma.sql`s."slug" AS "storeSlug", s."name" AS "storeName", s."district"`;

/** The name of a CTE the caller defines; a fixed identifier, never a value. */
export type CteName = Prisma.Sql & { readonly __cte: true };

export function cte(name: string): CteName {
  if (!/^[a-z_]+$/.test(name)) throw new Error(`Not a CTE name: ${name}`);
  return Prisma.raw(name) as CteName;
}

/**
 * The copies in stock (rule P3: quantity above zero) of the books in the CTE `books`, which
 * has an `id` column. Columns: `listingId`, `priceXaf`, `bookId`, `editionId` (story 04-01), `storeId`, `condition`,
 * `createdAt` (its publication: read as whole milliseconds only for the page, never for every
 * copy, which cost the broadest searches their p95; review 06-02, P2-3), plus the
 * columns of `books` the caller lists in `bookColumns`, read from it as `f`. Each copy names
 * its own shop (rule P5). Only published copies (story 04-02).
 */
export function inStockCopies(books: CteName, bookColumns: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`
    SELECT l."id" AS "listingId", l."priceXaf", l."bookId", l."editionId", l."storeId", l."condition",
           l."createdAt", ${bookColumns}
    FROM ${books} f
    JOIN "Listing" l ON l."bookId" = f."id" AND ${IN_STOCK} AND ${inApprovedShop(Prisma.sql`l."storeId"`)}`;
}

/** Which shops a search keeps (story 06-02): by city, by slug, or both. */
export type ShopFilter = { city: string | null; slug: string | null };

/**
 * The ids of the approved shops `filter` keeps, as a subquery (`"storeId" IN (…)`). An
 * unknown slug, or one not approved, keeps none. Every value is a bound parameter.
 */
export function shopIdsWhere(filter: ShopFilter): Prisma.Sql {
  const conditions = [
    approvedShop(),
    ...(filter.city === null ? [] : [Prisma.sql`s."city" = ${filter.city}::"City"`]),
    ...(filter.slug === null ? [] : [Prisma.sql`s."slug" = ${filter.slug}`]),
  ];
  return Prisma.sql`SELECT s."id" FROM "Store" s WHERE ${Prisma.join(conditions, ' AND ')}`;
}

/**
 * The approved shops of the CTE `counts` (`storeId`, and the count `count` to rank them by), at
 * most `limit` of them, the most first then by name, plus the approved shop of slug `selected`
 * even when it is not among them or not in `counts` at all (its count then 0): one row each,
 * `count`, `slug` and `name`. It reads only the shops in `counts`, plus one by its unique slug.
 * A shop not approved (story 03-01) is never named, not even when `selected` asks for it.
 *
 * Every fragment here accounts for a shop not approved. This one, `shopIdsWhere` and
 * `inStockCopies` leave it out. `copiesWithStock` keeps the copy (the reader's shelf row
 * stays, story 06-06) but answers `inStock = false` and no shop for it, so the shelf shows it
 * dimmed with « Plus en stock », like a sold-out copy, and it comes back once the shop is
 * approved. A copy withdrawn by its seller is kept the same way (« plus disponible », story
 * 04-06); a DRAFT was never public and is left out (story 04-02).
 */
export function topShops(counts: CteName, limit: number, selected: string | null): Prisma.Sql {
  const top = Prisma.sql`(SELECT g."count", s."slug", s."name"
       FROM ${counts} g JOIN "Store" s ON s."id" = g."storeId" AND ${approvedShop()}
       ORDER BY g."count" DESC, s."name", s."slug"
       LIMIT ${limit})`;
  if (selected === null) return top;
  return Prisma.sql`${top}
     UNION
     (SELECT COALESCE(g."count", 0), s."slug", s."name"
       FROM "Store" s LEFT JOIN ${counts} g ON g."storeId" = s."id"
       WHERE s."slug" = ${selected} AND ${approvedShop()})`;
}

/** The copies of the CTE `counts` (`storeId`, `count`) summed per city of their approved shop: `city` (as text) and `count`. */
export function countsByCity(counts: CteName): Prisma.Sql {
  return Prisma.sql`SELECT s."city"::text AS "city", sum(g."count")::int AS "count"
     FROM ${counts} g JOIN "Store" s ON s."id" = g."storeId" AND ${approvedShop()}
     GROUP BY s."city"`;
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
    SELECT c."listingId", l."condition", l."photoUrl", ${STORE_COLUMNS}
    FROM ${copies} c
    JOIN "Listing" l ON l."id" = c."listingId" AND ${PUBLISHED}
    JOIN "Store" s ON s."id" = l."storeId" AND ${approvedShop()}`;
}

/** What `inStockCopyDetails` answers for each copy: `CopyDetails`, plus its book and publication. */
export type InStockCopy = CopyDetails & { bookId: string; createdAt: Date; priceXaf: number };

/**
 * Every copy in stock (rule P3) with what a reader sees of it, each naming its own shop (rule
 * P5): the columns of `InStockCopy`. For lists not drawn from a search (the public home's
 * newest copies and its used example); the caller orders, filters and limits it as a CTE.
 */
export function inStockCopyDetails(): Prisma.Sql {
  return Prisma.sql`
    SELECT l."id" AS "listingId", l."bookId", l."createdAt", l."priceXaf",
           l."condition", l."photoUrl", ${STORE_COLUMNS}
    FROM "Listing" l
    JOIN "Store" s ON s."id" = l."storeId"
    WHERE ${IN_STOCK} AND ${inApprovedShop(Prisma.sql`l."storeId"`)}`;
}

/**
 * The shops with at least one copy in stock, one row each: `storeId`, `slug`, `name`,
 * `district`, and `inStock`, the sum of their copies in stock (so always ≥ 1).
 */
export function shopsInStock(): Prisma.Sql {
  return Prisma.sql`
    SELECT s."id" AS "storeId", s."slug", s."name", s."district", SUM(l."quantity")::int AS "inStock"
    FROM "Store" s
    JOIN "Listing" l ON l."storeId" = s."id" AND ${IN_STOCK}
    WHERE ${approvedShop()}
    GROUP BY s."id"`;
}

/**
 * The copies in stock of each of the shops `storeIds` (story 03-05), one row per shop with
 * any: `storeId`, `inStock` (the sum of their quantities) and `usedInStock` (those not new).
 * Only approved shops (story 03-01). Read by the shop's id (`Listing_storeId_idx`), never by
 * a scan of every copy when only a few shops are asked. The ids are one bound parameter.
 */
export function stockPerShop(storeIds: string[]): Prisma.Sql {
  return Prisma.sql`
    SELECT l."storeId", SUM(l."quantity")::int AS "inStock",
           COALESCE(SUM(l."quantity") FILTER (WHERE l."condition" <> 'NEW'::"BookCondition"), 0)::int AS "usedInStock"
    FROM "Listing" l
    WHERE l."storeId" = ANY(${storeIds}::uuid[]) AND ${IN_STOCK} AND ${inApprovedShop(Prisma.sql`l."storeId"`)}
    GROUP BY l."storeId"`;
}

/**
 * What `copiesWithStock` answers for each copy: `CopyDetails`, its book and price, and whether
 * it is in stock; the shop's columns are null when the shop is not approved.
 */
export type CopyWithStock = Omit<CopyDetails, 'storeSlug' | 'storeName' | 'district'> & {
  storeSlug: string | null;
  storeName: string | null;
  district: string | null;
  bookId: string;
  priceXaf: number;
  inStock: boolean;
  /** Its seller withdrew it (story 04-06): « Plus disponible », never in stock. */
  withdrawn: boolean;
};

/**
 * The copies of the CTE `copies` (which has `listingId`), in stock or not, with the columns
 * of `CopyWithStock`: for a list the reader built (story 06-06's shelf), where a sold-out copy
 * stays and says so. `inStock` is rule P3, the same as everywhere else, and only in a shop
 * `approvedShop()` accepts (story 03-01). A copy of a shop not approved stays (the reader's
 * shelf row is kept, and is whole again once the shop is approved) but answers
 * `inStock = false` and no shop: such a shop is named nowhere public, so neither its slug, nor
 * its name, nor its district leaves this fragment (see the note on `topShops`). A copy of a
 * reference not approved (story 04-04: a seller's proposal under review, or refused) is left out
 * altogether, like a draft: its title, author, price and photo are no reader's, so the shelf can
 * neither keep it nor show it. A copy its seller withdrew (story 04-06) stays, with `withdrawn`
 * (« Plus disponible »), never in stock.
 */
export function copiesWithStock(copies: CteName): Prisma.Sql {
  return Prisma.sql`
    SELECT c."listingId", l."bookId", l."priceXaf", l."condition", l."photoUrl",
           (${IN_STOCK} AND ${approvedShop()}) AS "inStock",
           (l."status" = 'WITHDRAWN'::"ListingStatus") AS "withdrawn",
           CASE WHEN ${approvedShop()} THEN s."slug" END AS "storeSlug",
           CASE WHEN ${approvedShop()} THEN s."name" END AS "storeName",
           CASE WHEN ${approvedShop()} THEN s."district" END AS "district"
    FROM ${copies} c
    JOIN "Listing" l ON l."id" = c."listingId" AND l."status" <> 'DRAFT'::"ListingStatus" AND ${APPROVED_REFERENCE}
    JOIN "Store" s ON s."id" = l."storeId"`;
}

/** What `bookOffers` answers for each offer: `CopyDetails`, plus its edition, shop, stock, price, description and date. */
export type BookOffer = CopyDetails & {
  editionId: string;
  storeId: string;
  city: string;
  priceXaf: number;
  quantity: number;
  description: string | null;
  createdAt: Date;
};

/**
 * The offers of the book `bookId` (the work: every edition, story 04-01), for its page (story
 * 04-09, rule P5 rewritten): every public copy in stock (`IN_STOCK`: published, of an approved
 * reference, quantity above zero) of an approved shop, cheapest first, then the oldest, then by
 * id (two offers never tie). The columns of `BookOffer`, `description` the shop's own words on
 * the copy. Not paged: a book has a handful of offers at pilot scale. The value is a bound parameter.
 */
export function bookOffers(bookId: string): Prisma.Sql {
  return Prisma.sql`
    SELECT l."id" AS "listingId", l."editionId", l."storeId", l."priceXaf", l."quantity", l."condition", l."photoUrl",
           l."description", l."createdAt", ${STORE_COLUMNS}, s."city"::text AS "city"
    FROM "Listing" l
    JOIN "Store" s ON s."id" = l."storeId" AND ${approvedShop()}
    WHERE l."bookId" = ${bookId}::uuid AND ${IN_STOCK}
    ORDER BY l."priceXaf", l."createdAt", l."id"`;
}

/** A copy's photo, as `offerPhotos` reads it. */
export type OfferPhoto = { listingId: string; url: string };

/**
 * The photos of the copies `listingIds` (story 04-03), each copy's in their order, the first its
 * main one (`Listing.photoUrl`). For the book page's offers, once `bookOffers` chose them (so
 * only public copies). The values are bound parameters.
 */
export function offerPhotos(listingIds: string[]): Prisma.Sql {
  return Prisma.sql`
    SELECT p."listingId", p."url" FROM "ListingPhoto" p
    WHERE p."listingId" = ANY(${listingIds}::uuid[])
    ORDER BY p."listingId", p."position"`;
}

/** What `priceRangeOfOthers` answers: how many distinct shops, and their lowest and highest price (null with none). */
export type OthersPriceRange = { shops: number; minXaf: number | null; maxXaf: number | null };

/**
 * The prices of the public copies in stock (`IN_STOCK`, approved shops only) of the work of the
 * edition `editionId`, every edition counted (story 04-07: free-typed editions would leave each
 * one alone), in the condition `condition`, in shops other than `storeId` (story 04-06, « Autres
 * « bon état » »): the number of distinct shops, never of copies, and the lowest and highest
 * price. One row. Every value is a bound parameter.
 */
export function priceRangeOfOthers(editionId: string, condition: string, storeId: string): Prisma.Sql {
  return Prisma.sql`
    SELECT count(DISTINCT l."storeId")::int AS "shops", min(l."priceXaf")::int AS "minXaf", max(l."priceXaf")::int AS "maxXaf"
    FROM "Listing" l
    WHERE l."bookId" = (SELECT e."bookId" FROM "BookEdition" e WHERE e."id" = ${editionId}::uuid) AND l."condition" = ${condition}::"BookCondition" AND l."storeId" <> ${storeId}::uuid
      AND ${IN_STOCK} AND ${inApprovedShop(Prisma.sql`l."storeId"`)}`;
}
