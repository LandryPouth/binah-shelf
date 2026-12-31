-- Rollback of migration 20261230120000_one_book_one_result (story 15-11): the triggers, functions,
-- tables and columns it added are dropped, and 05-06's three function bodies are put back word for
-- word. Lossless: derived data only (each printing keeps its row, address, editions and copies).
-- Not run by Prisma. On a database where the merge of 15-11 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261230120000_one_book_one_result.down.sql
-- One transaction (`-1`): the last statement forgets the migration, so a later
-- `prisma migrate deploy` applies it again (and groups and fills again).

-- As the migration: no write while this runs (one in flight would end on the dropped functions).
-- "Store" too in ACCESS EXCLUSIVE mode: dropping its foreign key takes it anyway. A transaction that
-- crosses these is a deadlock, as for the migration and more easily here (one that holds its shop
-- FOR SHARE and then locks its copy): if this one is cancelled, nothing is applied, run it again.
LOCK TABLE "Listing" IN EXCLUSIVE MODE;
LOCK TABLE "Store", "Book" IN ACCESS EXCLUSIVE MODE;

DROP TRIGGER IF EXISTS "Book_stock_summary_insert" ON "Book";
DROP TRIGGER IF EXISTS "Book_stock_summary_delete" ON "Book";
DROP TRIGGER IF EXISTS "Book_work_default" ON "Book";

CREATE OR REPLACE FUNCTION public.binah_book_stock_changed()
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

CREATE OR REPLACE FUNCTION public.binah_lock_book_keys(book_ids uuid[])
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

CREATE OR REPLACE FUNCTION public.binah_refresh_book_stock(book_ids uuid[])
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

DROP TABLE IF EXISTS "WorkOfferSummary";
DROP TABLE IF EXISTS "WorkStockSummary";

-- The columns first: the generated ones depend on their functions.
ALTER TABLE "Book"
  DROP COLUMN IF EXISTS "workAuthor",
  DROP COLUMN IF EXISTS "workKey",
  DROP COLUMN IF EXISTS "workId",
  DROP COLUMN IF EXISTS "workRayon";

DROP FUNCTION IF EXISTS public.binah_book_work_default();
DROP FUNCTION IF EXISTS public.binah_regroup_books(text[], uuid[]);
DROP FUNCTION IF EXISTS public.binah_refresh_work_stock(uuid[]);
DROP FUNCTION IF EXISTS public.binah_lock_works(uuid[], text, text);
DROP FUNCTION IF EXISTS public.binah_lock_work_keys(text[]);
DROP FUNCTION IF EXISTS public.binah_work_key(text, text);
DROP FUNCTION IF EXISTS public.binah_work_author(text);

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261230120000_one_book_one_result';
