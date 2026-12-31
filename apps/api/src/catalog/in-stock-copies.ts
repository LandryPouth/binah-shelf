import { Prisma } from '../generated/prisma/client.js';
import { approvedShop, inApprovedShop, offerHandovers, type OfferHandover, ordersPausedUntil } from '../shops/public/index.js';
import { booksOfWork } from './works.js';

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
 * A copy its seller published (story 04-02): a DRAFT, or a copy WITHDRAWN (story 04-06), is
 * no reader's. Its book needs no review (story 04-08, decided by the owner on 05/12/2026): a
 * published copy of any reference is public. Read from `l` (Listing).
 */
const PUBLISHED = Prisma.sql`l."status" = 'PUBLISHED'::"ListingStatus"`;

/**
 * A copy's available stock (story 05-02, decided by the human on 05/12/2026): on hand minus the
 * copies a checkout holds (`reservedQuantity`, written by `inventory`, never negative nor above
 * on hand). Every count a reader sees reads this, never `quantity` alone. Read from `l` (Listing).
 */
const AVAILABLE = Prisma.sql`(l."quantity" - l."reservedQuantity")`;

/**
 * A public copy in stock (decided by the human on 02/12/2026): published, and rule P3, its
 * available stock above zero (story 05-02: a copy fully held reads « Épuisé », as one at 0). Every
 * fragment below also keeps only approved shops. Read from `l` (Listing).
 *
 * Its SQL twin (story 05-06): `public.binah_refresh_book_stock` (migration
 * 20261207130000_book_stock_summary) keeps the search's stock summary with this same rule and
 * `approvedShop()`, for the no-word searches (`book-stock-summary.ts`). A change here changes that
 * function in a new migration; the equivalence test of search.e2e-spec.ts fails otherwise.
 */
const IN_STOCK = Prisma.sql`${PUBLISHED} AND ${AVAILABLE} > 0`;

/**
 * Rule P3 for a copy already read, the TypeScript twin of `IN_STOCK`'s stock test: in stock for a
 * READER while its available stock (on hand − held, story 05-02) is above zero. The two change
 * together, here and nowhere else. The seller's own state (« En ligne » / « Épuisé » in « Mes
 * livres ») reads stock on hand instead (`listings/listing-status.ts`, board `Vendeur-stock`).
 */
export const hasStock = (copy: { quantity: number; reservedQuantity: number }): boolean => copy.quantity - copy.reservedQuantity > 0;

/**
 * The shop of `storeColumn` is approved (rule of epic 03), for a catalogue read outside this file
 * (the connected home's, story 11-07): the catalogue reads shops here only.
 */
export const shopIsApproved = (storeColumn: Prisma.Sql): Prisma.Sql => inApprovedShop(storeColumn);

/**
 * A copy its seller published at least once, in an approved shop (story 14-06, the sitemap's
 * books): in stock, sold out or withdrawn, the book's page still answers (« Plus aucune boutique
 * ne l'a », rule P5). A draft never published, or a copy of a shop not approved, is not one.
 * Read from `l` (Listing).
 */
export const EVER_PUBLISHED_IN_APPROVED_SHOP = Prisma.sql`l."status" IN ('PUBLISHED'::"ListingStatus", 'WITHDRAWN'::"ListingStatus") AND l."publishedAt" IS NOT NULL AND ${inApprovedShop(Prisma.sql`l."storeId"`)}`;

/** What a reader sees of a copy's shop, read from `s` (Store), under the names of `CopyDetails`. */
const STORE_COLUMNS = Prisma.sql`s."slug" AS "storeSlug", s."name" AS "storeName", s."district"`;

/** The name of a CTE the caller defines; a fixed identifier, never a value. */
export type CteName = Prisma.Sql & { readonly __cte: true };

export function cte(name: string): CteName {
  if (!/^[a-z_]+$/.test(name)) throw new Error(`Not a CTE name: ${name}`);
  return Prisma.raw(name) as CteName;
}

/**
 * The copies in stock (rule P3: available stock above zero) of the books in the CTE `books`, which
 * has an `id` column. Columns: `listingId`, `priceXaf`, `bookId`, `storeId`, `condition`,
 * `createdAt` (its publication: read as whole milliseconds only for the page, never for every
 * copy, which cost the broadest searches their p95; review 06-02, P2-3), plus the
 * columns of `books` the caller lists in `bookColumns`, read from it as `f`. Each copy names
 * its own shop (rule P5). Only published copies (story 04-02).
 */
export function inStockCopies(books: CteName, bookColumns: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`
    SELECT l."id" AS "listingId", l."priceXaf", l."bookId", l."storeId", l."condition",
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

/**
 * The cover of a copy's edition when its seller kept it (« Utiliser cette couverture », story
 * 15-01) and it is FOUND: rule 2.2 of a copy's own picture. Read from `l` (Listing). A removed
 * cover (`REMOVED`) is none: the copy then shows the generated cover until its seller adds a photo.
 */
const KEPT_COVER = Prisma.sql`(SELECT ec."url" FROM "BookEdition" e
      JOIN "EditionCover" ec ON ec."isbn" = e."isbn" AND ec."status" = 'FOUND'::"CoverStatus"
      WHERE e."id" = l."editionId" AND l."useEditionCover")`;

/**
 * A copy's own picture (story 15-01, rule 2): its main photo (rule P4), else its edition's cover
 * when its seller kept it, else null (the web draws a cover). Read from `l` (Listing), as
 * `photoUrl`, with `photoIsCover`: whether that picture is the edition's cover, not a photo of the
 * copy (review P2-4: the web then never calls it « Photo de l'exemplaire »).
 */
const COPY_PICTURE = Prisma.sql`COALESCE(l."photoUrl", ${KEPT_COVER}) AS "photoUrl",
           (l."photoUrl" IS NULL AND ${KEPT_COVER} IS NOT NULL) AS "photoIsCover"`;

/**
 * A copy's picture URL alone, as `COPY_PICTURE` reads it (its main photo, else its edition's cover
 * when its seller kept it), from `l` (Listing): for the owner's « Catalogue » (story 10-04), which
 * shows the picture readers see.
 */
export const COPY_PICTURE_URL = Prisma.sql`COALESCE(l."photoUrl", ${KEPT_COVER})`;

/** `COPY_PICTURE`, except that a copy the owner removed (story 10-04) has no picture at all. */
const REMOVED_HIDES_PICTURE = Prisma.sql`CASE WHEN l."status" = 'REMOVED'::"ListingStatus" THEN NULL ELSE COALESCE(l."photoUrl", ${KEPT_COVER}) END AS "photoUrl",
           (l."status" <> 'REMOVED'::"ListingStatus" AND l."photoUrl" IS NULL AND ${KEPT_COVER} IS NOT NULL) AS "photoIsCover"`;

/**
 * Each card's edition cover (story 15-01, rules 1.1 and 1.2): among the counted copies of the CTE
 * `copies` (`listingId`, `key`, `priceXaf`, `createdAt`), grouped by `key` (the search's work, story
 * 15-11, or a card's one printing), the FOUND cover of the cheapest copy's edition that has one
 * (then the oldest, then by id), whether its seller kept it or not: `key`, `url`. A card none of
 * whose counted copies' editions has one is absent. The caller restricts `copies` to the cards it shows.
 */
export function editionCovers(copies: CteName, key: 'bookId' | 'workId' = 'bookId'): Prisma.Sql {
  const group = Prisma.raw(`c."${key}"`);
  return Prisma.sql`
    SELECT DISTINCT ON (${group}) ${group}, ec."url"
    FROM ${copies} c
    JOIN "Listing" l ON l."id" = c."listingId"
    JOIN "BookEdition" e ON e."id" = l."editionId"
    JOIN "EditionCover" ec ON ec."isbn" = e."isbn" AND ec."status" = 'FOUND'::"CoverStatus"
    ORDER BY ${group}, c."priceXaf", c."createdAt", c."listingId"`;
}

/**
 * A book card's picture (story 15-01, rule 1, the one place it is written): the edition cover
 * (`editionCovers`, read under `covers`), else the cheapest counted copy's own picture
 * (`copyDetails`, read under `details`), else null: the web draws a cover.
 */
export function cardPicture(covers: string, details: string): Prisma.Sql {
  if (!/^[a-z_]+$/.test(covers) || !/^[a-z_]+$/.test(details)) throw new Error('Not an alias');
  return Prisma.raw(`COALESCE(${covers}."url", ${details}."photoUrl")`);
}

/** Whether `cardPicture` is the edition cover (read under `covers`), not a copy's own picture. */
export function cardPictureIsCover(covers: string): Prisma.Sql {
  if (!/^[a-z_]+$/.test(covers)) throw new Error('Not an alias');
  return Prisma.raw(`(${covers}."url" IS NOT NULL)`);
}

/**
 * The counted copies of the works of the CTE `works` (`workId`): in stock (rule P3) in an approved
 * shop, of any printing, passing `kept` (read from `l`, Listing, `s`, Store, and `b`, the copy's
 * printing: the search's condition, city and language), narrow: `listingId`, `workId`, `language`,
 * `priceXaf`, `createdAt`. For the cards of the searches read from the stock summary (story 05-06),
 * which keeps no edition: their page's covers (`editionCovers`) and languages.
 */
export function countedCopiesOf(works: CteName, kept: Prisma.Sql = Prisma.sql`TRUE`): Prisma.Sql {
  return Prisma.sql`
    SELECT l."id" AS "listingId", b."workId", b."language", l."priceXaf", l."createdAt"
    FROM "Book" b
    JOIN "Listing" l ON l."bookId" = b."id"
    JOIN "Store" s ON s."id" = l."storeId" AND ${approvedShop()}
    WHERE b."workId" IN (SELECT "workId" FROM ${works}) AND ${IN_STOCK} AND ${kept}`;
}

/** What `copyDetails` answers for each copy, under these column names. */
export type CopyDetails = {
  listingId: string;
  condition: string;
  photoUrl: string | null;
  photoIsCover: boolean;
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
    SELECT c."listingId", l."condition", ${COPY_PICTURE}, ${STORE_COLUMNS}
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
           l."condition", ${COPY_PICTURE}, ${STORE_COLUMNS}
    FROM "Listing" l
    JOIN "Store" s ON s."id" = l."storeId"
    WHERE ${IN_STOCK} AND ${inApprovedShop(Prisma.sql`l."storeId"`)}`;
}

/**
 * Every copy in stock (rule P3) of an approved shop, narrow: `listingId`, `bookId`, `storeId`,
 * `priceXaf`, `createdAt`, read from "Listing" alone (the shop only for its approval). For lists
 * that group copies per book before reading what a reader sees of the few they keep
 * (`copyDetails`): the home's arrivals and « Du même rayon » (review P3-3).
 */
export function inStockCopyRows(): Prisma.Sql {
  return Prisma.sql`
    SELECT l."id" AS "listingId", l."bookId", l."storeId", l."priceXaf", l."createdAt"
    FROM "Listing" l
    WHERE ${IN_STOCK} AND ${inApprovedShop(Prisma.sql`l."storeId"`)}`;
}

/**
 * The shops with at least one copy in stock, one row each: `storeId`, `slug`, `name`,
 * `district`, and `inStock`, the sum of their copies available (so always ≥ 1).
 */
export function shopsInStock(): Prisma.Sql {
  return Prisma.sql`
    SELECT s."id" AS "storeId", s."slug", s."name", s."district", SUM(${AVAILABLE})::int AS "inStock"
    FROM "Store" s
    JOIN "Listing" l ON l."storeId" = s."id" AND ${IN_STOCK}
    WHERE ${approvedShop()}
    GROUP BY s."id"`;
}

/**
 * The copies in stock of each of the shops `storeIds` (story 03-05), one row per shop with
 * any: `storeId`, `inStock` (the sum of their available stock) and `usedInStock` (those not new).
 * Only approved shops (story 03-01). Read by the shop's id (`Listing_storeId_idx`), never by
 * a scan of every copy when only a few shops are asked. The ids are one bound parameter.
 */
export function stockPerShop(storeIds: string[]): Prisma.Sql {
  return Prisma.sql`
    SELECT l."storeId", SUM(${AVAILABLE})::int AS "inStock",
           COALESCE(SUM(${AVAILABLE}) FILTER (WHERE l."condition" <> 'NEW'::"BookCondition"), 0)::int AS "usedInStock"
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
  /** Its seller withdrew it (story 04-06), or the owner removed it (story 10-04): « Plus disponible », never in stock. */
  withdrawn: boolean;
};

/**
 * The copies of the CTE `copies` (which has `listingId`), in stock or not, with the columns
 * of `CopyWithStock`: for a list the reader built (story 06-06's shelf), where a sold-out copy
 * stays and says so. `inStock` is rule P3, the same as everywhere else, and only in a shop
 * `approvedShop()` accepts (story 03-01). A copy of a shop not approved stays (the reader's
 * shelf row is kept, and is whole again once the shop is approved) but answers
 * `inStock = false` and no shop: such a shop is named nowhere public, so neither its slug, nor
 * its name, nor its district leaves this fragment (see the note on `topShops`). A draft is left
 * out altogether: it was never public. A copy its seller withdrew (story 04-06), or the owner removed
 * (story 10-04), stays, with `withdrawn` (« Plus disponible »), never in stock. A removed copy
 * keeps its row but not its picture (review 10-04 round 1): the owner may have removed it for
 * that very photo, so no shelf or book page shows it. `copyFacts` still reads it, and an order
 * copies it into its snapshot (`photoUrl`): an order paid before the removal keeps the photo in the
 * reader's history and the seller's parcel, since the order is not touched (spec, edge cases).
 */
export function copiesWithStock(copies: CteName): Prisma.Sql {
  return Prisma.sql`
    SELECT c."listingId", l."bookId", l."priceXaf", l."condition", ${REMOVED_HIDES_PICTURE},
           (${IN_STOCK} AND ${approvedShop()}) AS "inStock",
           (l."status" IN ('WITHDRAWN'::"ListingStatus", 'REMOVED'::"ListingStatus")) AS "withdrawn",
           CASE WHEN ${approvedShop()} THEN s."slug" END AS "storeSlug",
           CASE WHEN ${approvedShop()} THEN s."name" END AS "storeName",
           CASE WHEN ${approvedShop()} THEN s."district" END AS "district"
    FROM ${copies} c
    JOIN "Listing" l ON l."id" = c."listingId" AND l."status" <> 'DRAFT'::"ListingStatus"
    JOIN "Store" s ON s."id" = l."storeId"`;
}

/** What `bookOffers` answers for each offer: `CopyDetails`, plus its edition, shop, stock, price, description and date. */
export type BookOffer = CopyDetails & {
  editionId: string;
  storeId: string;
  city: string;
  priceXaf: number;
  /** Available: on hand − held (story 05-02), under the name the book page reads. */
  quantity: number;
  description: string | null;
  /** The language the description is written in (story 12-04); null: unknown (written before). */
  descriptionLang: 'fr' | 'en' | null;
  /** The language of the copy's printing (story 15-11); null: not given. */
  language: string | null;
  /** The title of the copy's printing and its title-and-author key (story 15-12): one work can hold two titles. */
  title: string;
  workKey: string | null;
  /** The copy's printing (story 15-12: what a request was found with). */
  bookId: string;
  createdAt: Date;
  /** Its edition's FOUND cover when its seller kept it (story 15-01), shown after its own photos; null otherwise. */
  keptCoverUrl: string | null;
};

/**
 * The offers of the book `bookId` (the work: every printing, story 15-11, and every edition, story
 * 04-01), for its page (story 04-09, rule P5 rewritten): every public copy in stock (`IN_STOCK`:
 * published, available stock above zero) of an approved shop, cheapest first, then the oldest, then
 * by id (two offers never tie). The columns of `BookOffer`, `description` the shop's own words on
 * the copy, `language` its printing's. Not paged: a book has a handful of offers at pilot scale. The
 * value is a bound parameter.
 */
export function bookOffers(bookId: string): Prisma.Sql {
  return Prisma.sql`
    SELECT l."id" AS "listingId", l."editionId", l."storeId", l."priceXaf", ${AVAILABLE}::int AS "quantity", l."condition", ${COPY_PICTURE},
           l."description", l."descriptionLang"::text AS "descriptionLang", l."createdAt", ${KEPT_COVER} AS "keptCoverUrl",
           ${STORE_COLUMNS}, s."city"::text AS "city", printing."language", printing."title", printing."workKey", l."bookId"
    FROM "Listing" l
    JOIN "Book" printing ON printing."id" = l."bookId"
    JOIN "Store" s ON s."id" = l."storeId" AND ${approvedShop()}
    WHERE l."bookId" IN (${booksOfWork(bookId)}) AND ${IN_STOCK}
    ORDER BY l."priceXaf", l."createdAt", l."id"`;
}

/** A copy's photo, as `offerPhotos` reads it. */
export type OfferPhoto = { listingId: string; url: string; tableOfContents: boolean };

/**
 * The photos of the copies `listingIds` (story 04-03), each copy's main one first (story 15-02:
 * the seller's `isMain`, else the first by position, = `Listing.photoUrl`), then the others in
 * their order, each saying whether it is the table of contents (story 11-05). For the book page's offers, once `bookOffers` chose them (so only public copies).
 * The values are bound parameters.
 */
export function offerPhotos(listingIds: string[]): Prisma.Sql {
  return Prisma.sql`
    SELECT p."listingId", p."url", p."kind" = 'TABLE_OF_CONTENTS' AS "tableOfContents" FROM "ListingPhoto" p
    WHERE p."listingId" = ANY(${listingIds}::uuid[])
    ORDER BY p."listingId", p."isMain" DESC, p."position"`;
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

/**
 * How each shop of the book page hands its copies over (story 07-03): « Livraison dès 1 000 F ·
 * Retrait gratuit », its drawer, and a pause of orders. Read from `shops`, through this seam;
 * so is the pause the reader's cart refuses a copy on (`SHOP_PAUSED`).
 */
export { offerHandovers, type OfferHandover, ordersPausedUntil };

/** What `copyFacts` answers for each copy: what a cart and an order read of it (story 07-01). */
export type CopyFacts = {
  listingId: string;
  storeId: string;
  priceXaf: number;
  /** On hand − held (story 05-02), never below 0. */
  available: number;
  /** Published, in an approved shop: a reader may buy it (the rule `StockHolds.reserve` checks again). */
  public: boolean;
  condition: string;
  photoUrl: string | null;
  /** Read with the picture, left out of the facts: an order keeps the URL alone. */
  photoIsCover: boolean;
  title: string;
  author: string;
  /** The language of the copy's printing (story 15-15); null: not given. */
  language: string | null;
  publisher: string | null;
  format: string | null;
  publishedYear: number | null;
  isbn: string | null;
  storeSlug: string;
  storeName: string;
  storeDistrict: string;
  /** The shop's city (« Bastos, Yaoundé » on `/cart`, story 07-02), as text. */
  storeCity: string;
};

/**
 * The copies of the CTE `copies` (which has `listingId`) that exist and are not drafts, with the
 * columns of `CopyFacts`: their shop (approved or not, `public` says), price, available stock and
 * the facts an order copies into its snapshot (§10.2). For the reader's cart and order only
 * (story 07-01): a copy whose shop is not approved reads `public = false` and is bought by no one.
 */
export function copyFacts(copies: CteName): Prisma.Sql {
  return Prisma.sql`
    SELECT c."listingId", l."storeId", l."priceXaf", GREATEST(${AVAILABLE}, 0)::int AS "available",
           (${PUBLISHED} AND ${approvedShop()}) AS "public",
           l."condition"::text AS "condition", ${COPY_PICTURE}, b."title", b."author", b."language",
           e."publisher", e."format"::text AS "format", e."publishedYear", e."isbn",
           s."slug" AS "storeSlug", s."name" AS "storeName", s."district" AS "storeDistrict",
           s."city"::text AS "storeCity"
    FROM ${copies} c
    JOIN "Listing" l ON l."id" = c."listingId" AND l."status" <> 'DRAFT'::"ListingStatus"
    JOIN "Store" s ON s."id" = l."storeId"
    JOIN "Book" b ON b."id" = l."bookId"
    JOIN "BookEdition" e ON e."id" = l."editionId"`;
}

/**
 * The ids of at most `limit` copies in stock (`IN_STOCK`) of the shop `storeId`, if it is
 * approved, other than `exclude`: the cart's « Aussi chez » (story 07-02), cheapest first, then
 * the newest, then by id (two never tie). Read by the shop's id (`Listing_storeId_idx`). Every
 * value is a bound parameter.
 */
export function shopInStockIds(storeId: string, exclude: readonly string[], limit: number): Prisma.Sql {
  return Prisma.sql`
    SELECT l."id" AS "listingId"
    FROM "Listing" l
    WHERE l."storeId" = ${storeId}::uuid AND ${IN_STOCK} AND ${inApprovedShop(Prisma.sql`l."storeId"`)}
      AND NOT (l."id" = ANY(${[...exclude]}::uuid[]))
    ORDER BY l."priceXaf", l."createdAt" DESC, l."id"
    LIMIT ${limit}`;
}
