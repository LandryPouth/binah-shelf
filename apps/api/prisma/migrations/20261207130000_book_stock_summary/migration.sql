-- Story 05-06: the search's per-book stock summary, kept by the database.
--
-- Two read-model tables (models BookStockSummary and BookOfferSummary of schema.prisma), written
-- ONLY by the functions below, which the triggers on "Listing", "Store" and "Book" call in the transaction
-- of every write that changes what they hold. No TypeScript writes them (catalog/summary-writes.spec.ts).
-- They hold, per book (and per book, shop and condition), the public copies in stock: published,
-- available stock (quantity − reservedQuantity) above 0, in an APPROVED shop. That is the rule of
-- `IN_STOCK` + `approvedShop()` in apps/api/src/catalog/in-stock-copies.ts, restated here in SQL:
-- a change of the rule there changes `binah_refresh_book_stock` in a new migration (the
-- equivalence test of search.e2e-spec.ts and book-stock-summary.e2e-spec.ts fail otherwise).
--
-- Each row also carries its book's "rayon" and "language" (copied from "Book", kept by the trigger
-- "Book_stock_summary"): a no-word search filters and counts them without joining "Book" (20 000
-- books: the two joins were 25 ms of a 66 ms search). And two bit sets so a city or condition
-- filter's facets need no grouping per book or per (book, shop) (catalog/search.service.ts
-- `summaryPath`): per book, "conditionsByCity", the conditions present in each city (element i:
-- the city of enum position i); per (book, shop, condition) row, "shopConditionBits", the
-- conditions the book has in that shop.
--
-- Rollback: prisma/rollbacks/20261207130000_book_stock_summary.down.sql (lossless: derived data).

-- CreateTable
CREATE TABLE "BookStockSummary" (
    "bookId" UUID NOT NULL,
    "rayon" "Rayon",
    "language" TEXT,
    "shopsCount" INTEGER NOT NULL,
    "minPriceXaf" INTEGER NOT NULL,
    "maxPriceXaf" INTEGER NOT NULL,
    "newestAt" TIMESTAMP(3) NOT NULL,
    "conditionBits" INTEGER NOT NULL,
    "cityBits" INTEGER NOT NULL,
    "conditionsByCity" INTEGER[] NOT NULL,
    "coverListingId" UUID NOT NULL,
    "coverCreatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BookStockSummary_pkey" PRIMARY KEY ("bookId")
);

-- CreateTable
CREATE TABLE "BookOfferSummary" (
    "bookId" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "condition" "BookCondition" NOT NULL,
    "city" "City" NOT NULL,
    "rayon" "Rayon",
    "language" TEXT,
    "shopConditionBits" INTEGER NOT NULL,
    "minPriceXaf" INTEGER NOT NULL,
    "maxPriceXaf" INTEGER NOT NULL,
    "newestAt" TIMESTAMP(3) NOT NULL,
    "coverListingId" UUID NOT NULL,
    "coverCreatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BookOfferSummary_pkey" PRIMARY KEY ("bookId","storeId","condition")
);

-- CreateIndex
CREATE INDEX "BookOfferSummary_storeId_idx" ON "BookOfferSummary"("storeId");

-- AddForeignKey
ALTER TABLE "BookStockSummary" ADD CONSTRAINT "BookStockSummary_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookOfferSummary" ADD CONSTRAINT "BookOfferSummary_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookOfferSummary" ADD CONSTRAINT "BookOfferSummary_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Takes the summary's lock of each book of `book_ids`, in key order (see below). Re-entrant: a
-- transaction that already holds a key takes it again at no cost.
CREATE FUNCTION public.binah_lock_book_keys(book_ids uuid[])
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  lock_key integer;
BEGIN
  IF book_ids IS NULL OR cardinality(book_ids) = 0 THEN
    RETURN;
  END IF;
  FOR lock_key IN SELECT DISTINCT pg_catalog.hashtext(b::text) & 1023 FROM unnest(book_ids) b ORDER BY 1 LOOP
    PERFORM pg_catalog.pg_advisory_xact_lock(506, lock_key);
  END LOOP;
END;
$$;

-- Recomputes the summary of the books `book_ids` from their copies and shops, after locking them.
--
-- The lock (advisory, class 506; 502 and 606 are the holds' and the shelf's) serialises two
-- transactions refreshing one book, so neither recomputes from a snapshot that missed the other's
-- write (lost update): READ COMMITTED, each statement of this volatile function sees what committed
-- while it waited. The key is the book's hash folded onto 1024 values, so one statement over many
-- books (the p95 fixture's 20 000 copies, a shop's approval) takes at most 1024 locks, within
-- Postgres' shared lock table (max_locks_per_transaction × max_connections); two books that share
-- a key only wait for each other. The keys are taken in their order, so two statements never lock
-- in opposite orders.
--
-- The book's "rayon" and "language" are read from "Book" as they are now: a change of them refreshes
-- the book ("Book_stock_summary").
--
-- "conditionsByCity" has one element per value of "City" when written; a city appended later reads
-- NULL there (no copy of it yet) until the book's next refresh, as 0 would.
--
-- The cover copy is the cheapest, then the oldest, then by id: story 04-10's `cover`
-- (catalog/search.service.ts `pageCtes`). Bits: a value's position in its enum, minus 1. The enums
-- "BookCondition" and "City" are therefore append-only: `ALTER TYPE … ADD VALUE` without BEFORE or
-- AFTER keeps every stored bit; a value placed before another shifts the positions, and that
-- migration must rebuild the summary (`binah_refresh_book_stock` over every book). Checked by
-- book-stock-summary.e2e-spec.ts (« the enums the bits stand for are append-only »).
-- Names are schema-qualified and the search_path fixed (as binah_book_search_text): a restricted
-- search_path (pg_restore, maintenance) changes nothing.
CREATE FUNCTION public.binah_refresh_book_stock(book_ids uuid[])
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  -- Read once per call: `enum_range` evaluated per row cost most of a large batch's refresh.
  conditions public."BookCondition"[] := enum_range(NULL::public."BookCondition");
  cities public."City"[] := enum_range(NULL::public."City");
BEGIN
  IF book_ids IS NULL OR cardinality(book_ids) = 0 THEN
    RETURN;
  END IF;
  PERFORM public.binah_lock_book_keys(book_ids);

  -- The books are joined from `unnest`, never filtered with `= ANY (book_ids)`: over a large batch
  -- (the 20 000 copies of a fixture, a shop's approval) that filter compares each row with the
  -- whole array, and cost seconds (home.e2e-spec.ts' 20 000 copies timed out in CI).
  DELETE FROM public."BookOfferSummary" o USING unnest(book_ids) k("id") WHERE o."bookId" = k."id";
  INSERT INTO public."BookOfferSummary"
    ("bookId", "storeId", "condition", "city", "rayon", "language", "shopConditionBits", "minPriceXaf", "maxPriceXaf", "newestAt", "coverListingId", "coverCreatedAt")
  SELECT l."bookId", l."storeId", l."condition", s."city", b."rayon", b."language",
         bit_or(1 << (array_position(conditions, l."condition") - 1)) OVER (PARTITION BY l."bookId", l."storeId"),
         min(l."priceXaf"), max(l."priceXaf"), max(l."createdAt"),
         (array_agg(l."id" ORDER BY l."priceXaf", l."createdAt", l."id"))[1],
         (array_agg(l."createdAt" ORDER BY l."priceXaf", l."createdAt", l."id"))[1]
  FROM (SELECT DISTINCT k."id" FROM unnest(book_ids) k("id")) k
  JOIN public."Listing" l ON l."bookId" = k."id"
  JOIN public."Store" s ON s."id" = l."storeId" AND s."status" = 'APPROVED'::public."StoreStatus"
  JOIN public."Book" b ON b."id" = l."bookId"
  WHERE l."status" = 'PUBLISHED'::public."ListingStatus"
    AND l."quantity" - l."reservedQuantity" > 0
  GROUP BY l."bookId", l."storeId", l."condition", s."city", b."rayon", b."language";

  -- "conditionsByCity" is built in one pass over the batch (the conditions of each book in each
  -- city, then one array per book in the order of "City"), not by a subquery per book.
  DELETE FROM public."BookStockSummary" t USING unnest(book_ids) k("id") WHERE t."bookId" = k."id";
  INSERT INTO public."BookStockSummary"
    ("bookId", "rayon", "language", "shopsCount", "minPriceXaf", "maxPriceXaf", "newestAt", "conditionBits", "cityBits", "conditionsByCity", "coverListingId", "coverCreatedAt")
  WITH offers AS (
    SELECT o.*
    FROM (SELECT DISTINCT k."id" FROM unnest(book_ids) k("id")) k
    JOIN public."BookOfferSummary" o ON o."bookId" = k."id"
  ), by_city AS (
    SELECT o."bookId", o."city", bit_or(1 << (array_position(conditions, o."condition") - 1)) AS "bits"
    FROM offers o
    GROUP BY o."bookId", o."city"
  ), per_book AS (
    SELECT b."bookId", array_agg(COALESCE(c."bits", 0) ORDER BY e."i") AS "conditionsByCity"
    FROM (SELECT DISTINCT o."bookId" FROM by_city o) b
    CROSS JOIN unnest(cities) WITH ORDINALITY e("city", "i")
    LEFT JOIN by_city c ON c."bookId" = b."bookId" AND c."city" = e."city"
    GROUP BY b."bookId"
  )
  SELECT o."bookId", o."rayon", o."language", count(DISTINCT o."storeId")::int, min(o."minPriceXaf"), max(o."maxPriceXaf"), max(o."newestAt"),
         bit_or(1 << (array_position(conditions, o."condition") - 1)),
         bit_or(1 << (array_position(cities, o."city") - 1)),
         p."conditionsByCity",
         (array_agg(o."coverListingId" ORDER BY o."minPriceXaf", o."coverCreatedAt", o."coverListingId"))[1],
         (array_agg(o."coverCreatedAt" ORDER BY o."minPriceXaf", o."coverCreatedAt", o."coverListingId"))[1]
  FROM offers o
  JOIN per_book p ON p."bookId" = o."bookId"
  GROUP BY o."bookId", o."rayon", o."language", p."conditionsByCity";
END;
$$;

-- After each statement on "Listing" (set-based: a createMany of 20 000 copies refreshes once):
-- the books of the copies whose public-in-stock state changed, or that were or are in stock and
-- changed what the summary holds (price, condition, publication, book, shop). A copy moved to
-- another book refreshes both. A threshold, a description, a photo, a hold that leaves stock
-- available: nothing (no lock, no work). The shop's approval is "Store"'s trigger.
--
-- Before refreshing, the shops of those copies are locked FOR SHARE, in id order (review P2-1): a
-- shop's approval or city change (an UPDATE, FOR NO KEY UPDATE on its row) and a copy write in that
-- shop then run one after the other. Without it, the shop's trigger chose its books from a snapshot
-- missing the copy's uncommitted write while the copy's refresh read the shop's old status, and
-- the book was left out (or a shop no longer approved kept a copy in the summary) until the next
-- write. Whichever waits re-reads: each statement of these functions takes a fresh snapshot.
-- Lock order everywhere: the copies' rows, then their shops, then the books' keys.
CREATE FUNCTION public.binah_listing_stock_changed()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  books uuid[];
  shops uuid[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT array_agg(DISTINCT n."bookId"), array_agg(DISTINCT n."storeId") INTO books, shops FROM new_rows n
    WHERE n."status" = 'PUBLISHED'::public."ListingStatus" AND n."quantity" - n."reservedQuantity" > 0;
  ELSIF TG_OP = 'DELETE' THEN
    SELECT array_agg(DISTINCT o."bookId"), array_agg(DISTINCT o."storeId") INTO books, shops FROM old_rows o
    WHERE o."status" = 'PUBLISHED'::public."ListingStatus" AND o."quantity" - o."reservedQuantity" > 0;
  ELSE
    SELECT array_agg(DISTINCT x."bookId"), array_agg(DISTINCT x."storeId") INTO books, shops
    FROM (
      SELECT o."bookId" AS "left", n."bookId" AS "joined", o."storeId" AS "leftShop", n."storeId" AS "joinedShop"
      FROM old_rows o
      JOIN new_rows n ON n."id" = o."id"
      CROSS JOIN LATERAL (SELECT
        o."status" = 'PUBLISHED'::public."ListingStatus" AND o."quantity" - o."reservedQuantity" > 0 AS "was",
        n."status" = 'PUBLISHED'::public."ListingStatus" AND n."quantity" - n."reservedQuantity" > 0 AS "is") p
      WHERE p."was" <> p."is"
         OR ((p."was" OR p."is")
             AND (o."priceXaf", o."condition", o."createdAt", o."bookId", o."storeId")
                 IS DISTINCT FROM (n."priceXaf", n."condition", n."createdAt", n."bookId", n."storeId"))
    ) c
    CROSS JOIN LATERAL (VALUES (c."left", c."leftShop"), (c."joined", c."joinedShop")) x("bookId", "storeId");
  END IF;
  IF books IS NULL THEN
    RETURN NULL;
  END IF;
  PERFORM 1 FROM public."Store" s WHERE s."id" = ANY (shops) ORDER BY s."id" FOR SHARE;
  PERFORM public.binah_refresh_book_stock(books);
  RETURN NULL;
END;
$$;

-- After each statement on "Store": the books with a copy in stock in a shop whose approval or
-- city changed (03-01 approval, 03-04 refusal or change request, 06-02 a move to another city).
CREATE FUNCTION public.binah_store_stock_changed()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  books uuid[];
BEGIN
  SELECT array_agg(DISTINCT l."bookId") INTO books
  FROM old_rows o
  JOIN new_rows n ON n."id" = o."id"
  JOIN public."Listing" l ON l."storeId" = n."id"
    AND l."status" = 'PUBLISHED'::public."ListingStatus" AND l."quantity" - l."reservedQuantity" > 0
  WHERE (o."status" = 'APPROVED'::public."StoreStatus") <> (n."status" = 'APPROVED'::public."StoreStatus")
     OR (n."status" = 'APPROVED'::public."StoreStatus" AND o."city" <> n."city");
  PERFORM public.binah_refresh_book_stock(books);
  RETURN NULL;
END;
$$;

-- After each statement on "Book": the books in the summary whose "rayon" or "language" changed (a
-- shop filling a blank one, story 04-07; a correction). A title, an author, the search text:
-- nothing. The shops of their copies in stock are locked FOR SHARE first, in id order, as a copy's
-- write does: the lock order stays the copies' rows (none here), their shops, then the books' keys,
-- even when the same transaction then writes a copy (a listing that fills its book's blank rayon).
CREATE FUNCTION public.binah_book_stock_changed()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  books uuid[];
BEGIN
  SELECT array_agg(n."id") INTO books
  FROM old_rows o
  JOIN new_rows n ON n."id" = o."id"
  WHERE (o."rayon", o."language") IS DISTINCT FROM (n."rayon", n."language")
    AND EXISTS (SELECT 1 FROM public."BookStockSummary" s WHERE s."bookId" = n."id");
  IF books IS NULL THEN
    RETURN NULL;
  END IF;
  PERFORM 1 FROM public."Store" s
  WHERE s."id" IN (SELECT o."storeId" FROM public."BookOfferSummary" o WHERE o."bookId" = ANY (books))
  ORDER BY s."id" FOR SHARE;
  PERFORM public.binah_refresh_book_stock(books);
  RETURN NULL;
END;
$$;

-- For a transaction that will change the stock of the copies `listing_ids` over several statements
-- (inventory's `reserve`: overdue holds expired, then the new holds): takes, up front and in the
-- order every refresh takes them, the locks those statements' refreshes will take, the copies'
-- shops FOR SHARE then their books' keys (review P2-2). Its later statements then only take
-- again what it holds, so two such transactions, or one and a shop's approval, never wait on each
-- other in a cycle. The caller has locked the copies' rows (the first step of the lock order).
CREATE FUNCTION public.binah_lock_book_stock(listing_ids uuid[])
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  books uuid[];
BEGIN
  PERFORM 1 FROM public."Store" s
  WHERE s."id" IN (SELECT l."storeId" FROM public."Listing" l WHERE l."id" = ANY (listing_ids))
  ORDER BY s."id" FOR SHARE;
  SELECT array_agg(DISTINCT l."bookId") INTO books FROM public."Listing" l WHERE l."id" = ANY (listing_ids);
  PERFORM public.binah_lock_book_keys(books);
END;
$$;

CREATE TRIGGER "Listing_stock_summary_insert" AFTER INSERT ON "Listing"
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.binah_listing_stock_changed();
CREATE TRIGGER "Listing_stock_summary_update" AFTER UPDATE ON "Listing"
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.binah_listing_stock_changed();
CREATE TRIGGER "Listing_stock_summary_delete" AFTER DELETE ON "Listing"
  REFERENCING OLD TABLE AS old_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.binah_listing_stock_changed();
CREATE TRIGGER "Store_stock_summary" AFTER UPDATE ON "Store"
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.binah_store_stock_changed();
CREATE TRIGGER "Book_stock_summary" AFTER UPDATE ON "Book"
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.binah_book_stock_changed();

-- Backfill: every book with a public copy in stock, through the same function, so the summary is
-- right from the first deploy.
SELECT public.binah_refresh_book_stock(array_agg(DISTINCT l."bookId"))
FROM "Listing" l
WHERE l."status" = 'PUBLISHED'::"ListingStatus" AND l."quantity" - l."reservedQuantity" > 0;
