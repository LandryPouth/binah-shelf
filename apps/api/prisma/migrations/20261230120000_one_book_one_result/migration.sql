-- Story 15-11: one book, one result. A "Book" is a work as printed in one language (story 15-03);
-- the printings of one work (same compared title and author) are now grouped, never merged.
--
-- "Book" gains:
--   "workAuthor"  generated: the compared author, null when it names nobody;
--   "workKey"     generated: md5 of the compared title and author, null when either is empty or
--                 names nobody;
--   "workId"      the id of the work's oldest printing ("createdAt", then "id"), its own when alone;
--   "workRayon"   the rayon of the oldest printing of the work that has one.
-- "WorkStockSummary" and "WorkOfferSummary" hold, per work and per "scope" ('*' every copy, or a
-- language: the copies of the printings in it), what "BookStockSummary" and "BookOfferSummary"
-- hold per printing. They are rolled up from "BookOfferSummary" by the same refresh, so the
-- in-stock rule stays written once in SQL. Written ONLY by the functions below.
--
-- The stored columns do not follow a change of their function: a migration that changes
-- binah_work_author or binah_work_key (a word added to the list) drops and adds "workAuthor" and
-- "workKey" again, then regroups every book (binah_regroup_books) and refreshes every work.
--
-- Locks. One advisory class, 506, keyed on the work: a printing's key is its "workKey", or its own
-- id when it has none. Every transaction takes, in this order: the ISBN's facts lock and the
-- edition's row; the copies' rows; their shops FOR SHARE; the works' keys, in key order; then
-- "Book" rows. The app takes the works' keys first (binah_lock_works) before it writes a "Book";
-- the triggers take them again (re-entrant). The trigger of "Book" never locks a shop. What cannot
-- be ordered (an edition's lock against a key) is retried by the app.
--
-- Additive: the API of the previous code runs unchanged on the migrated database.
-- Rollback: prisma/rollbacks/20261230120000_one_book_one_result.down.sql (lossless: derived data).

BEGIN;

-- No write while this runs: one still in flight at COMMIT would finish with the previous refresh,
-- which knows no work table, and leave them wrong. "Listing" first, in EXCLUSIVE mode (row locks
-- wait too, so a write that has locked its copies is waited for while nothing else is held), then
-- the shops, then "Book" in the mode ALTER TABLE takes anyway. "Listing" and "Store" stay readable;
-- reads of "Book" wait until COMMIT. A transaction that still crosses these is a deadlock: one that
-- wrote "Book" before its copy, one that only read "Book" and then locks its copy, or a shop's
-- suspension under way. Postgres cancels it or this whole transaction, never a part of it: if this
-- one is cancelled, nothing is applied, run it again.
LOCK TABLE "Listing" IN EXCLUSIVE MODE;
LOCK TABLE "Store" IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE "Book" IN ACCESS EXCLUSIVE MODE;

-- The compared author: binah_normalise, then `.` `,` `;` `/` `-` `&` and spaces read as one space,
-- the words « et » and « and » left out, the rest in alphabetical order; null when nothing is left,
-- or when what is left names nobody (the list, in its compared form: « plusieurs auteurs » reads
-- « auteurs plusieurs », « n/a » reads « a n »). No [:alnum:]: with a C locale it drops non-Latin
-- letters.
CREATE FUNCTION public.binah_work_author(author text)
RETURNS text
LANGUAGE sql
IMMUTABLE PARALLEL SAFE
SET search_path = pg_catalog, public
AS $$
  SELECT CASE WHEN x.compared = ANY (ARRAY[
      'collectif', 'collectif ouvrage', 'collectif d''auteurs', 'collective', 'anonyme', 'anonymous', 'divers', 'auteurs divers',
      'auteurs plusieurs', 'various', 'authors various', 'inconnu', 'auteur inconnu', 'unknown', 'author unknown', 'a n', 'na'
    ]) THEN NULL ELSE x.compared END
  FROM (
    SELECT pg_catalog.string_agg(w, ' ' ORDER BY w COLLATE "C") AS compared
    FROM pg_catalog.regexp_split_to_table(public.binah_normalise(author), '[[:space:].,;/&-]+') w
    WHERE w <> '' AND w NOT IN ('et', 'and')
  ) x
$$;

-- The compared title (binah_normalise, spaces trimmed and collapsed; a subtitle is part of it) and
-- the compared author, as one key; null when either is empty or the author names nobody.
CREATE FUNCTION public.binah_work_key(title text, author text)
RETURNS text
LANGUAGE sql
IMMUTABLE PARALLEL SAFE
SET search_path = pg_catalog, public
AS $$
  SELECT pg_catalog.md5(
    NULLIF(pg_catalog.btrim(pg_catalog.regexp_replace(public.binah_normalise(title), '\s+', ' ', 'g')), '')
    || pg_catalog.chr(31) || public.binah_work_author(author))
$$;

ALTER TABLE "Book"
  ADD COLUMN "workAuthor" TEXT GENERATED ALWAYS AS (public.binah_work_author("author")) STORED,
  ADD COLUMN "workKey" TEXT GENERATED ALWAYS AS (public.binah_work_key("title", "author")) STORED,
  ADD COLUMN "workId" UUID,
  ADD COLUMN "workRayon" "Rayon";

-- Backfill, in one statement. Raw SQL: "updatedAt" (the sitemap's dates) does not move.
WITH heads AS (
  SELECT "workKey" AS "key",
         (array_agg("id" ORDER BY "createdAt", "id"))[1] AS "head",
         (array_agg("rayon" ORDER BY "createdAt", "id") FILTER (WHERE "rayon" IS NOT NULL))[1] AS "rayon"
  FROM "Book"
  WHERE "workKey" IS NOT NULL
  GROUP BY "workKey"
)
UPDATE "Book" b
SET "workId" = COALESCE(h."head", b."id"), "workRayon" = CASE WHEN h."head" IS NULL THEN b."rayon" ELSE h."rayon" END
FROM "Book" x
LEFT JOIN heads h ON h."key" = x."workKey"
WHERE x."id" = b."id";

ALTER TABLE "Book" ADD CONSTRAINT "Book_workId_set" CHECK ("workId" IS NOT NULL);
CREATE INDEX "Book_workKey_idx" ON "Book"("workKey");
CREATE INDEX "Book_workId_idx" ON "Book"("workId");
-- The works of several printings, read by every search with words (few rows).
CREATE INDEX "Book_work_several_idx" ON "Book"("workId") WHERE "workId" <> "id";

-- A new book is its own work until the statement's trigger groups it.
CREATE FUNCTION public.binah_book_work_default()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  NEW."workId" := NEW."id";
  NEW."workRayon" := NEW."rayon";
  RETURN NEW;
END;
$$;
CREATE TRIGGER "Book_work_default" BEFORE INSERT ON "Book"
  FOR EACH ROW EXECUTE FUNCTION public.binah_book_work_default();

-- CreateTable
CREATE TABLE "WorkStockSummary" (
    "workId" UUID NOT NULL,
    "scope" TEXT NOT NULL,
    "rayon" "Rayon",
    "shopsCount" INTEGER NOT NULL,
    "minPriceXaf" INTEGER NOT NULL,
    "maxPriceXaf" INTEGER NOT NULL,
    "newestAt" TIMESTAMP(3) NOT NULL,
    "conditionBits" INTEGER NOT NULL,
    "cityBits" INTEGER NOT NULL,
    "conditionsByCity" INTEGER[] NOT NULL,
    "coverListingId" UUID NOT NULL,
    "coverCreatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkStockSummary_pkey" PRIMARY KEY ("workId", "scope"),
    CONSTRAINT "WorkStockSummary_scope" CHECK ("scope" = '*' OR "scope" ~ '^[a-z]{2}$')
);

-- CreateTable
CREATE TABLE "WorkOfferSummary" (
    "workId" UUID NOT NULL,
    "scope" TEXT NOT NULL,
    "storeId" UUID NOT NULL,
    "condition" "BookCondition" NOT NULL,
    "city" "City" NOT NULL,
    "rayon" "Rayon",
    "shopConditionBits" INTEGER NOT NULL,
    "minPriceXaf" INTEGER NOT NULL,
    "maxPriceXaf" INTEGER NOT NULL,
    "newestAt" TIMESTAMP(3) NOT NULL,
    "coverListingId" UUID NOT NULL,
    "coverCreatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkOfferSummary_pkey" PRIMARY KEY ("workId", "scope", "storeId", "condition"),
    CONSTRAINT "WorkOfferSummary_scope" CHECK ("scope" = '*' OR "scope" ~ '^[a-z]{2}$')
);

-- CreateIndex
CREATE INDEX "WorkOfferSummary_storeId_idx" ON "WorkOfferSummary"("storeId");

-- AddForeignKey
ALTER TABLE "WorkStockSummary" ADD CONSTRAINT "WorkStockSummary_workId_fkey" FOREIGN KEY ("workId") REFERENCES "Book"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOfferSummary" ADD CONSTRAINT "WorkOfferSummary_workId_fkey" FOREIGN KEY ("workId") REFERENCES "Book"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOfferSummary" ADD CONSTRAINT "WorkOfferSummary_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Takes the lock of each work key of `keys` (null skipped), in lock-key order: the key's hash
-- folded onto 1024 values, class 506 (05-06's: one statement over many books takes at most 1024).
CREATE FUNCTION public.binah_lock_work_keys(keys text[])
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  lock_key integer;
BEGIN
  FOR lock_key IN SELECT DISTINCT pg_catalog.hashtext(k) & 1023 FROM unnest(keys) k WHERE k IS NOT NULL ORDER BY 1 LOOP
    PERFORM pg_catalog.pg_advisory_xact_lock(506, lock_key);
  END LOOP;
END;
$$;

-- The locks of the works of `book_ids` (05-06's name and class): each book's work key, else its own
-- id. Keys are read again after locking: a book whose title changed while this waited has another.
CREATE OR REPLACE FUNCTION public.binah_lock_book_keys(book_ids uuid[])
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  held integer[] := '{}';
  missing integer[];
  lock_key integer;
BEGIN
  IF book_ids IS NULL OR cardinality(book_ids) = 0 THEN
    RETURN;
  END IF;
  LOOP
    -- At most 1 024 integers: comparing 20 000 keys as texts would be quadratic.
    SELECT array_agg(DISTINCT x."h" ORDER BY x."h") INTO missing
    FROM (SELECT pg_catalog.hashtext(COALESCE(b."workKey", b."id"::text)) & 1023 AS "h"
          FROM unnest(book_ids) k("id") JOIN public."Book" b ON b."id" = k."id") x
    WHERE x."h" <> ALL (held);
    EXIT WHEN missing IS NULL;
    FOREACH lock_key IN ARRAY missing LOOP
      PERFORM pg_catalog.pg_advisory_xact_lock(506, lock_key);
    END LOOP;
    held := held || missing;
  END LOOP;
END;
$$;

-- For a transaction that will write "Book" rows: the works of `book_ids` (left or joined) and the
-- work of the title and author it types (null: none), locked up front, together, in key order,
-- before its first lock or write of a "Book". A title that gives no key is locked on its own text,
-- so two shops typing it at once still queue.
CREATE FUNCTION public.binah_lock_works(book_ids uuid[], title text, author text)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  PERFORM public.binah_lock_work_keys(
    ARRAY(SELECT COALESCE(b."workKey", b."id"::text) FROM public."Book" b WHERE b."id" = ANY (book_ids))
    || COALESCE(public.binah_work_key(title, author), public.binah_normalise(title) || pg_catalog.chr(31) || public.binah_normalise(author)));
  PERFORM public.binah_lock_book_keys(book_ids);
END;
$$;

-- Rolls "BookOfferSummary" up to the works `work_ids`, for each scope. The caller holds their keys.
-- The works are joined from `unnest`, never filtered with `= ANY` (see binah_refresh_book_stock).
-- The cover is the cheapest copy, then the oldest, then by id, and "shopConditionBits" the
-- conditions the work has in that shop, both per scope.
CREATE FUNCTION public.binah_refresh_work_stock(work_ids uuid[])
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  conditions public."BookCondition"[] := enum_range(NULL::public."BookCondition");
  cities public."City"[] := enum_range(NULL::public."City");
BEGIN
  IF work_ids IS NULL OR cardinality(work_ids) = 0 THEN
    RETURN;
  END IF;

  DELETE FROM public."WorkOfferSummary" o USING unnest(work_ids) k("id") WHERE o."workId" = k."id";
  INSERT INTO public."WorkOfferSummary"
    ("workId", "scope", "storeId", "condition", "city", "rayon", "shopConditionBits", "minPriceXaf", "maxPriceXaf", "newestAt", "coverListingId", "coverCreatedAt")
  SELECT b."workId", s."scope", o."storeId", o."condition", o."city", b."workRayon",
         bit_or(1 << (array_position(conditions, o."condition") - 1)) OVER (PARTITION BY b."workId", s."scope", o."storeId"),
         min(o."minPriceXaf"), max(o."maxPriceXaf"), max(o."newestAt"),
         (array_agg(o."coverListingId" ORDER BY o."minPriceXaf", o."coverCreatedAt", o."coverListingId"))[1],
         (array_agg(o."coverCreatedAt" ORDER BY o."minPriceXaf", o."coverCreatedAt", o."coverListingId"))[1]
  FROM (SELECT DISTINCT k."id" FROM unnest(work_ids) k("id")) k
  JOIN public."Book" b ON b."workId" = k."id"
  JOIN public."BookOfferSummary" o ON o."bookId" = b."id"
  CROSS JOIN LATERAL (SELECT '*' AS "scope" UNION ALL SELECT o."language" WHERE o."language" IS NOT NULL) s
  GROUP BY b."workId", s."scope", o."storeId", o."condition", o."city", b."workRayon";

  DELETE FROM public."WorkStockSummary" t USING unnest(work_ids) k("id") WHERE t."workId" = k."id";
  INSERT INTO public."WorkStockSummary"
    ("workId", "scope", "rayon", "shopsCount", "minPriceXaf", "maxPriceXaf", "newestAt", "conditionBits", "cityBits", "conditionsByCity", "coverListingId", "coverCreatedAt")
  WITH offers AS (
    SELECT o.*
    FROM (SELECT DISTINCT k."id" FROM unnest(work_ids) k("id")) k
    JOIN public."WorkOfferSummary" o ON o."workId" = k."id"
  ), by_city AS (
    SELECT o."workId", o."scope", o."city", bit_or(1 << (array_position(conditions, o."condition") - 1)) AS "bits"
    FROM offers o
    GROUP BY o."workId", o."scope", o."city"
  ), per_work AS (
    SELECT w."workId", w."scope", array_agg(COALESCE(c."bits", 0) ORDER BY e."i") AS "conditionsByCity"
    FROM (SELECT DISTINCT o."workId", o."scope" FROM by_city o) w
    CROSS JOIN unnest(cities) WITH ORDINALITY e("city", "i")
    LEFT JOIN by_city c ON c."workId" = w."workId" AND c."scope" = w."scope" AND c."city" = e."city"
    GROUP BY w."workId", w."scope"
  )
  SELECT o."workId", o."scope", o."rayon", count(DISTINCT o."storeId")::int, min(o."minPriceXaf"), max(o."maxPriceXaf"), max(o."newestAt"),
         bit_or(1 << (array_position(conditions, o."condition") - 1)),
         bit_or(1 << (array_position(cities, o."city") - 1)),
         p."conditionsByCity",
         (array_agg(o."coverListingId" ORDER BY o."minPriceXaf", o."coverCreatedAt", o."coverListingId"))[1],
         (array_agg(o."coverCreatedAt" ORDER BY o."minPriceXaf", o."coverCreatedAt", o."coverListingId"))[1]
  FROM offers o
  JOIN per_work p ON p."workId" = o."workId" AND p."scope" = o."scope"
  GROUP BY o."workId", o."scope", o."rayon", p."conditionsByCity";
END;
$$;

-- 05-06's refresh of the printings' summaries, then of their works.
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

  PERFORM public.binah_refresh_work_stock(
    ARRAY(SELECT DISTINCT b."workId" FROM unnest(book_ids) k("id") JOIN public."Book" b ON b."id" = k."id"));
END;
$$;

-- Sets "workId" and "workRayon" of every printing of the keys `keys`, and of the printings `lone`
-- (their key became null: alone again), where they differ. Answers the works left and joined.
CREATE FUNCTION public.binah_regroup_books(keys text[], lone uuid[])
RETURNS uuid[]
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  touched uuid[];
BEGIN
  WITH heads AS (
    SELECT b."workKey" AS "key",
           (array_agg(b."id" ORDER BY b."createdAt", b."id"))[1] AS "head",
           (array_agg(b."rayon" ORDER BY b."createdAt", b."id") FILTER (WHERE b."rayon" IS NOT NULL))[1] AS "rayon"
    FROM (SELECT DISTINCT k."key" FROM unnest(keys) k("key") WHERE k."key" IS NOT NULL) q
    JOIN public."Book" b ON b."workKey" = q."key"
    GROUP BY b."workKey"
  ), wanted AS (
    SELECT b."id", b."workId" AS "was", h."head", h."rayon" FROM heads h JOIN public."Book" b ON b."workKey" = h."key"
    UNION ALL
    SELECT b."id", b."workId", b."id", b."rayon" FROM unnest(lone) l("id") JOIN public."Book" b ON b."id" = l."id" AND b."workKey" IS NULL
  ), done AS (
    UPDATE public."Book" b SET "workId" = w."head", "workRayon" = w."rayon"
    FROM wanted w
    WHERE b."id" = w."id" AND (b."workId", b."workRayon") IS DISTINCT FROM (w."head", w."rayon")
    RETURNING w."was", w."head"
  )
  SELECT array_agg(DISTINCT x."id") INTO touched FROM done CROSS JOIN LATERAL (VALUES (done."was"), (done."head")) x("id");
  RETURN COALESCE(touched, '{}');
END;
$$;

-- After each statement on "Book": the books created, deleted, or whose work key, rayon or language
-- changed (a title or author corrected, a rayon or language filled). Their works' keys are locked
-- first (old and new), then they are regrouped, the new rayon and language copied into the
-- printings' summaries, and the works left and joined refreshed. It never locks a shop, and never
-- reads "Listing" or "Store": a change of the book needs neither. The regroup's own UPDATE changes
-- none of the three, so it goes no further.
CREATE OR REPLACE FUNCTION public.binah_book_stock_changed()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  keys text[];
  locks text[];
  lone uuid[];
  works uuid[];
  relabelled uuid[];
  changed uuid[];
  touched uuid[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT array_agg(DISTINCT n."workKey") FILTER (WHERE n."workKey" IS NOT NULL) INTO keys FROM new_rows n;
    locks := keys;
  ELSIF TG_OP = 'DELETE' THEN
    SELECT array_agg(DISTINCT o."workKey") FILTER (WHERE o."workKey" IS NOT NULL),
           array_agg(DISTINCT COALESCE(o."workKey", o."id"::text)),
           array_agg(DISTINCT o."workId")
      INTO keys, locks, works
    FROM old_rows o;
  ELSE
    SELECT array_agg(DISTINCT k."key") FILTER (WHERE k."key" IS NOT NULL),
           array_agg(DISTINCT COALESCE(k."key", n."id"::text)),
           array_agg(DISTINCT n."id") FILTER (WHERE n."workKey" IS NULL),
           array_agg(DISTINCT o."workId"),
           array_agg(DISTINCT n."id") FILTER (WHERE (o."rayon", o."language") IS DISTINCT FROM (n."rayon", n."language")),
           array_agg(DISTINCT n."id")
      INTO keys, locks, lone, works, relabelled, changed
    FROM old_rows o
    JOIN new_rows n ON n."id" = o."id"
    CROSS JOIN LATERAL (VALUES (o."workKey"), (n."workKey")) k("key")
    WHERE (o."workKey", o."rayon", o."language") IS DISTINCT FROM (n."workKey", n."rayon", n."language");
  END IF;
  IF locks IS NULL THEN
    RETURN NULL;
  END IF;
  PERFORM public.binah_lock_work_keys(locks);
  touched := public.binah_regroup_books(keys, lone);
  IF relabelled IS NOT NULL THEN
    UPDATE public."BookOfferSummary" t SET "rayon" = b."rayon", "language" = b."language"
    FROM unnest(relabelled) k("id") JOIN public."Book" b ON b."id" = k."id"
    WHERE t."bookId" = b."id" AND (t."rayon", t."language") IS DISTINCT FROM (b."rayon", b."language");
    UPDATE public."BookStockSummary" t SET "rayon" = b."rayon", "language" = b."language"
    FROM unnest(relabelled) k("id") JOIN public."Book" b ON b."id" = k."id"
    WHERE t."bookId" = b."id" AND (t."rayon", t."language") IS DISTINCT FROM (b."rayon", b."language");
  END IF;
  PERFORM public.binah_refresh_work_stock(ARRAY(
    SELECT DISTINCT x."id"
    FROM unnest(COALESCE(works, '{}') || touched
      || ARRAY(SELECT b."workId" FROM unnest(changed) k("id") JOIN public."Book" b ON b."id" = k."id")) x("id")));
  RETURN NULL;
END;
$$;

-- Every work from the printings' summaries, before the triggers exist.
SELECT public.binah_refresh_work_stock(ARRAY(
  SELECT DISTINCT b."workId" FROM "Book" b JOIN "BookStockSummary" s ON s."bookId" = b."id"));

CREATE TRIGGER "Book_stock_summary_insert" AFTER INSERT ON "Book"
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.binah_book_stock_changed();
CREATE TRIGGER "Book_stock_summary_delete" AFTER DELETE ON "Book"
  REFERENCING OLD TABLE AS old_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.binah_book_stock_changed();

COMMIT;
