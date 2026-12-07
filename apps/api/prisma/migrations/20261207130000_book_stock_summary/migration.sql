-- Story 05-06: the search's per-book stock summary, kept by the database.
--
-- Two read-model tables (models BookStockSummary and BookOfferSummary of schema.prisma), written
-- ONLY by the functions below, which the triggers on "Listing" and "Store" call in the transaction
-- of every write that changes what they hold. No TypeScript writes them (catalog/summary-writes.spec.ts).
-- They hold, per book (and per book, shop and condition), the public copies in stock: published,
-- available stock (quantity − reservedQuantity) above 0, in an APPROVED shop. That is the rule of
-- `IN_STOCK` + `approvedShop()` in apps/api/src/catalog/in-stock-copies.ts, restated here in SQL:
-- a change of the rule there changes `binah_refresh_book_stock` in a new migration (the
-- equivalence test of search.e2e-spec.ts and book-stock-summary.e2e-spec.ts fail otherwise).
--
-- Rollback: prisma/rollbacks/20261207130000_book_stock_summary.down.sql (lossless: derived data).

-- CreateTable
CREATE TABLE "BookStockSummary" (
    "bookId" UUID NOT NULL,
    "shopsCount" INTEGER NOT NULL,
    "minPriceXaf" INTEGER NOT NULL,
    "maxPriceXaf" INTEGER NOT NULL,
    "newestAt" TIMESTAMP(3) NOT NULL,
    "conditionBits" INTEGER NOT NULL,
    "cityBits" INTEGER NOT NULL,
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
-- The cover copy is the cheapest, then the oldest, then by id: story 04-10's `cover`
-- (catalog/search.service.ts `pageCtes`). Bits: a value's position in its enum, minus 1.
-- Names are schema-qualified and the search_path fixed (as binah_book_search_text): a restricted
-- search_path (pg_restore, maintenance) changes nothing.
CREATE FUNCTION public.binah_refresh_book_stock(book_ids uuid[])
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

  DELETE FROM public."BookOfferSummary" WHERE "bookId" = ANY (book_ids);
  INSERT INTO public."BookOfferSummary"
    ("bookId", "storeId", "condition", "city", "minPriceXaf", "maxPriceXaf", "newestAt", "coverListingId", "coverCreatedAt")
  SELECT l."bookId", l."storeId", l."condition", s."city", min(l."priceXaf"), max(l."priceXaf"), max(l."createdAt"),
         (array_agg(l."id" ORDER BY l."priceXaf", l."createdAt", l."id"))[1],
         (array_agg(l."createdAt" ORDER BY l."priceXaf", l."createdAt", l."id"))[1]
  FROM public."Listing" l
  JOIN public."Store" s ON s."id" = l."storeId" AND s."status" = 'APPROVED'::public."StoreStatus"
  WHERE l."bookId" = ANY (book_ids)
    AND l."status" = 'PUBLISHED'::public."ListingStatus"
    AND l."quantity" - l."reservedQuantity" > 0
  GROUP BY l."bookId", l."storeId", l."condition", s."city";

  DELETE FROM public."BookStockSummary" WHERE "bookId" = ANY (book_ids);
  INSERT INTO public."BookStockSummary"
    ("bookId", "shopsCount", "minPriceXaf", "maxPriceXaf", "newestAt", "conditionBits", "cityBits", "coverListingId", "coverCreatedAt")
  SELECT o."bookId", count(DISTINCT o."storeId")::int, min(o."minPriceXaf"), max(o."maxPriceXaf"), max(o."newestAt"),
         bit_or(1 << (array_position(enum_range(NULL::public."BookCondition"), o."condition") - 1)),
         bit_or(1 << (array_position(enum_range(NULL::public."City"), o."city") - 1)),
         (array_agg(o."coverListingId" ORDER BY o."minPriceXaf", o."coverCreatedAt", o."coverListingId"))[1],
         (array_agg(o."coverCreatedAt" ORDER BY o."minPriceXaf", o."coverCreatedAt", o."coverListingId"))[1]
  FROM public."BookOfferSummary" o
  WHERE o."bookId" = ANY (book_ids)
  GROUP BY o."bookId";
END;
$$;

-- After each statement on "Listing" (set-based: a createMany of 20 000 copies refreshes once):
-- the books of the copies whose public-in-stock state changed, or that were or are in stock and
-- changed what the summary holds (price, condition, publication, book, shop). A copy moved to
-- another book refreshes both. A threshold, a description, a photo, a hold that leaves stock
-- available: nothing (no lock, no work). The shop's approval is "Store"'s trigger.
CREATE FUNCTION public.binah_listing_stock_changed()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  books uuid[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT array_agg(DISTINCT n."bookId") INTO books FROM new_rows n
    WHERE n."status" = 'PUBLISHED'::public."ListingStatus" AND n."quantity" - n."reservedQuantity" > 0;
  ELSIF TG_OP = 'DELETE' THEN
    SELECT array_agg(DISTINCT o."bookId") INTO books FROM old_rows o
    WHERE o."status" = 'PUBLISHED'::public."ListingStatus" AND o."quantity" - o."reservedQuantity" > 0;
  ELSE
    SELECT array_agg(DISTINCT x."bookId") INTO books
    FROM (
      SELECT o."bookId" AS "left", n."bookId" AS "joined"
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
    CROSS JOIN LATERAL (VALUES (c."left"), (c."joined")) x("bookId");
  END IF;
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

-- Backfill: every book with a public copy in stock, through the same function, so the summary is
-- right from the first deploy.
SELECT public.binah_refresh_book_stock(array_agg(DISTINCT l."bookId"))
FROM "Listing" l
WHERE l."status" = 'PUBLISHED'::"ListingStatus" AND l."quantity" - l."reservedQuantity" > 0;
