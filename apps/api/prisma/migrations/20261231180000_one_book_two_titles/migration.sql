-- Story 15-12: one book, two titles. A French and an English title of one compared author are one
-- work when a link between them is sure; no printing is merged or moved, and a pair is never stored.
--
-- The pair rule (binah_title_pairs, computed from "Book", "BookTitleAlias" and its vouchers):
--   a link is an alias of a French or English printing that names, in the other language, the title
--   of another printing of the same compared author ("workKey"). It is sure when the owner gave it
--   (source OWNER), an open source gave it, or two different shops typed it on a published copy
--   (a voucher's "publishedAt"), counted over both directions. It is refused when a removed alias on
--   a French or English printing of one title names the other, in the other language, or when the
--   volumes differ (binah_title_volume, or binah_title_digits where both titles have digits). Each title has one partner at most: the owner's link first, then
--   a source's, then two shops'; then the one sure first (never before both titles were listed), a
--   translation before a variant, then the alias's id.
--
-- "workId" is now the oldest printing of one "workKey", or of the two keys of a pair; "workRayon" the
-- rayon of the oldest of them that has one. This supersedes 20261230120000's header on both points
-- and on the lock key: class 506 is now keyed on the compared author ("workAuthor", else the
-- printing's id), so one key covers a work whatever the links do. The order is unchanged: the ISBN's
-- facts lock and the edition's row; the copies; their shops FOR SHARE; the authors' keys; "Book"
-- rows; then "BookTitleAlias" and its vouchers; then "BookRequest". A transaction that writes an
-- alias takes the author's key first (binah_lock_works); the triggers take it again (re-entrant).
--
-- No column is added or computed again, so no table is rewritten and readers are never blocked.
-- A write can still cross the table locks (a seller's write between its shop and its edition, a
-- publish between its new edition and its book): Postgres cancels that write or this whole
-- transaction, never a part of it. Cancelled, or refused by lock_timeout, nothing is applied:
-- `prisma migrate resolve --rolled-back 20261231180000_one_book_two_titles`, then deploy again.
--
-- Additive: the API of the previous code runs unchanged on the migrated database.
-- Rollback: prisma/rollbacks/20261231180000_one_book_two_titles.down.sql.

BEGIN;

SET LOCAL lock_timeout = '5s';
-- EXCLUSIVE waits for every writer and every `SELECT … FOR UPDATE / SHARE` (a write takes these
-- before it writes, so none that locked under the old key is still running when the key changes);
-- plain reads pass. The edition before its copies, as every write takes them; then 15-11's order.
LOCK TABLE "BookEdition" IN EXCLUSIVE MODE;
LOCK TABLE "Listing" IN EXCLUSIVE MODE;
LOCK TABLE "Store" IN EXCLUSIVE MODE;
LOCK TABLE "Book" IN EXCLUSIVE MODE;
LOCK TABLE "BookTitleAlias" IN EXCLUSIVE MODE;
LOCK TABLE "BookTitleAliasVoucher" IN EXCLUSIVE MODE;

CREATE INDEX "Book_workAuthor_idx" ON "Book"("workAuthor");

-- The volume numbers of a title, in order of value: those after « tome », « volume », « vol »,
-- « book », « livre », « partie », « part » or « t. », in digits or in Roman numerals from 1 to 39;
-- null when none. A title's first word « vol » is a flight (« Vol 714 »), no volume.
CREATE FUNCTION public.binah_title_volume(title text)
RETURNS integer[]
LANGUAGE sql
IMMUTABLE PARALLEL SAFE STRICT
SET search_path = pg_catalog, public
AS $$
  SELECT pg_catalog.array_agg(x.n ORDER BY x.n)
  FROM (
    SELECT CASE
        WHEN m[1] ~ '^[0-9]+$' THEN CASE WHEN pg_catalog.length(m[1]) <= 9 THEN m[1]::integer END
        ELSE pg_catalog.array_position(ARRAY[
          'i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x',
          'xi', 'xii', 'xiii', 'xiv', 'xv', 'xvi', 'xvii', 'xviii', 'xix', 'xx',
          'xxi', 'xxii', 'xxiii', 'xxiv', 'xxv', 'xxvi', 'xxvii', 'xxviii', 'xxix', 'xxx',
          'xxxi', 'xxxii', 'xxxiii', 'xxxiv', 'xxxv', 'xxxvi', 'xxxvii', 'xxxviii', 'xxxix'], m[1])
      END AS n
    FROM pg_catalog.regexp_matches(
      pg_catalog.regexp_replace(public.binah_normalise(title), '^[^a-z0-9]*vol(?![a-z0-9])', ''),
      '(?:^|[^a-z0-9])(?:(?:tome|volume|vol|book|livre|partie|part)(?:[.[:space:]]*(?=[0-9])|[.[:space:]]+)|t\.[[:space:]]*)([0-9]+|x{1,3}(?:ix|iv|v?i{0,3})|ix|iv|vi{0,3}|i{1,3})(?![a-z0-9])',
      'g') m
  ) x
  WHERE x.n IS NOT NULL
$$;

-- A title's numbers, in order, a thousands separator read through (« 20 000 » is « 20000 »); null when none.
CREATE FUNCTION public.binah_title_digits(title text)
RETURNS text
LANGUAGE sql
IMMUTABLE PARALLEL SAFE STRICT
SET search_path = pg_catalog, public
AS $$
  SELECT NULLIF(pg_catalog.btrim(pg_catalog.regexp_replace(
    pg_catalog.regexp_replace(public.binah_normalise(title), '\y([0-9]{1,3})[\s\u00a0\u202f.,](?=[0-9]{3}\y)', '\1', 'g'),
    '[^0-9]+', ' ', 'g')), '')
$$;

-- The pairs among the printings of the compared authors `authors`: two "workKey"s, the French side first.
CREATE FUNCTION public.binah_title_pairs(authors text[])
RETURNS TABLE ("keyFr" text, "keyEn" text)
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog, public
AS $$
DECLARE
  candidate record;
  taken text[] := '{}';
BEGIN
  FOR candidate IN
    WITH printings AS MATERIALIZED (
      SELECT b."id", b."author", b."title", b."language", b."workKey" AS "key", b."createdAt"
      FROM (SELECT DISTINCT a."author" FROM unnest(authors) a("author")) a
      JOIN public."Book" b ON b."workAuthor" = a."author"
      WHERE b."workKey" IS NOT NULL
    ),
    -- What a title is listed in, when it was first listed, and how (every printing of a key has the same compared title).
    spoken AS (SELECT DISTINCT p."key", p."language" FROM printings p WHERE p."language" IN ('fr', 'en')),
    listed AS (SELECT DISTINCT ON (p."key") p."key", p."title", p."createdAt" AS "born" FROM printings p ORDER BY p."key", p."createdAt", p."id"),
    -- Only the aliases that can count (the owner's, an open source's, removed, or with a voucher): the key they name costs.
    aliases AS MATERIALIZED (
      SELECT t."id", t."source"::text AS "source", t."kind"::text AS "kind", t."createdAt", t."removedAt" IS NOT NULL AS "removed",
             t."language" AS "other", p."language", p."key", public.binah_work_key(t."title", p."author") AS "named"
      FROM printings p
      JOIN public."BookTitleAlias" t ON t."bookId" = p."id"
      WHERE t."language" IN ('fr', 'en')
        AND (t."source"::text IN ('OWNER', 'OPEN_LIBRARY', 'WIKIDATA', 'BNF') OR t."removedAt" IS NOT NULL
          OR EXISTS (SELECT 1 FROM public."BookTitleAliasVoucher" v WHERE v."aliasId" = t."id" AND v."publishedAt" IS NOT NULL))
    ),
    -- A link names a printing of the other language under another title; the two keys unordered, both directions together.
    links AS (
      SELECT LEAST(a."key", a."named") AS "one", GREATEST(a."key", a."named") AS "two",
             CASE WHEN a."language" = 'fr' THEN a."key" ELSE a."named" END AS "french",
             a."id", a."source", a."kind", a."createdAt"
      FROM aliases a
      JOIN spoken s ON s."key" = a."named" AND s."language" = a."other"
      WHERE NOT a."removed" AND a."named" <> a."key" AND a."language" IN ('fr', 'en') AND a."language" <> a."other"
    ),
    refused AS (
      SELECT LEAST(a."key", a."named") AS "one", GREATEST(a."key", a."named") AS "two"
      FROM aliases a
      JOIN spoken s ON s."key" = a."named" AND s."language" = a."other"
      WHERE a."removed" AND a."named" <> a."key" AND a."language" IN ('fr', 'en') AND a."language" <> a."other"
    ),
    -- Two shops: the day the second one typed it on a published copy.
    vouched AS (
      SELECT x."one", x."two", (array_agg(x."at" ORDER BY x."at"))[2] AS "second"
      FROM (
        SELECT l."one", l."two", v."storeId", min(v."publishedAt") AS "at"
        FROM links l JOIN public."BookTitleAliasVoucher" v ON v."aliasId" = l."id" AND v."publishedAt" IS NOT NULL
        GROUP BY l."one", l."two", v."storeId"
      ) x
      GROUP BY x."one", x."two"
    ),
    ranked AS (
      SELECT l.*, CASE WHEN l."source" = 'OWNER' THEN 0 WHEN l."source" IN ('OPEN_LIBRARY', 'WIKIDATA', 'BNF') THEN 1 ELSE 2 END AS "rank"
      FROM links l
    ),
    -- Each pair's evidence: its links of the best kind.
    pairs AS (
      SELECT r."one", r."two", r."rank", min(r."french") AS "french", min(r."createdAt") AS "given",
             bool_and(r."kind" = 'VARIANT') AS "variant", min(r."id"::text) AS "first"
      FROM (SELECT x.*, min(x."rank") OVER (PARTITION BY x."one", x."two") AS "best" FROM ranked x) r
      WHERE r."rank" = r."best"
      GROUP BY r."one", r."two", r."rank"
    )
    SELECT p."one", p."two", p."french"
    FROM pairs p
    JOIN listed a ON a."key" = p."one"
    JOIN listed b ON b."key" = p."two"
    LEFT JOIN vouched v ON v."one" = p."one" AND v."two" = p."two"
    WHERE (p."rank" < 2 OR v."second" IS NOT NULL)
      AND NOT EXISTS (SELECT 1 FROM refused x WHERE x."one" = p."one" AND x."two" = p."two")
      AND public.binah_title_volume(a."title") IS NOT DISTINCT FROM public.binah_title_volume(b."title")
      AND NOT COALESCE(public.binah_title_digits(a."title") <> public.binah_title_digits(b."title"), FALSE)
    -- A book listed after its link never takes a title's partner: the date is never before both titles exist.
    ORDER BY p."rank", GREATEST(CASE WHEN p."rank" = 2 THEN v."second" ELSE p."given" END, a."born", b."born"), p."variant", p."first"
  LOOP
    CONTINUE WHEN candidate."one" = ANY (taken) OR candidate."two" = ANY (taken);
    taken := taken || ARRAY[candidate."one", candidate."two"];
    "keyFr" := candidate."french";
    "keyEn" := CASE WHEN candidate."french" = candidate."one" THEN candidate."two" ELSE candidate."one" END;
    RETURN NEXT;
  END LOOP;
END;
$$;

-- Sets "workId" and "workRayon" of every printing of the compared authors `authors` (their pairs
-- computed again), and of the printings `lone` (no key: alone), where they differ. Locks the
-- authors' keys first. Answers the works left and joined; the caller refreshes those.
CREATE FUNCTION public.binah_regroup_authors(authors text[], lone uuid[])
RETURNS uuid[]
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  touched uuid[];
BEGIN
  PERFORM public.binah_lock_work_keys(authors);
  -- Authors are joined from `unnest`, never `= ANY` (a large batch compared each row with the whole array).
  WITH pairs AS MATERIALIZED (SELECT * FROM public.binah_title_pairs(authors)),
  grouped AS (
    SELECT b."id", b."createdAt", b."rayon", COALESCE(p."group", b."workKey") AS "group"
    FROM (SELECT DISTINCT a."author" FROM unnest(authors) a("author")) a
    JOIN public."Book" b ON b."workAuthor" = a."author"
    LEFT JOIN (
      SELECT k."key", LEAST(x."keyFr", x."keyEn") AS "group" FROM pairs x CROSS JOIN LATERAL (VALUES (x."keyFr"), (x."keyEn")) k("key")
    ) p ON p."key" = b."workKey"
    WHERE b."workKey" IS NOT NULL
  ), heads AS (
    SELECT g."group",
           (array_agg(g."id" ORDER BY g."createdAt", g."id"))[1] AS "head",
           (array_agg(g."rayon" ORDER BY g."createdAt", g."id") FILTER (WHERE g."rayon" IS NOT NULL))[1] AS "rayon"
    FROM grouped g
    GROUP BY g."group"
  ), wanted AS (
    SELECT g."id", h."head", h."rayon" FROM grouped g JOIN heads h ON h."group" = g."group"
    UNION ALL
    SELECT b."id", b."id", b."rayon" FROM unnest(lone) l("id") JOIN public."Book" b ON b."id" = l."id" AND b."workKey" IS NULL
  ), moved AS (
    SELECT b."id", b."workId" AS "was", w."head", w."rayon"
    FROM wanted w JOIN public."Book" b ON b."id" = w."id"
    WHERE (b."workId", b."workRayon") IS DISTINCT FROM (w."head", w."rayon")
  ), done AS (
    UPDATE public."Book" b SET "workId" = m."head", "workRayon" = m."rayon"
    FROM moved m
    WHERE b."id" = m."id"
    RETURNING m."was", m."head"
  )
  SELECT array_agg(DISTINCT x."id") INTO touched FROM done CROSS JOIN LATERAL (VALUES (done."was"), (done."head")) x("id");
  RETURN COALESCE(touched, '{}');
END;
$$;

DROP FUNCTION public.binah_regroup_books(text[], uuid[]);

-- The locks of the works of `book_ids` (05-06's name and class): each book's compared author, else
-- its own id. Keys are read again after locking: a book whose author changed while this waited has another.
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
    FROM (SELECT pg_catalog.hashtext(COALESCE(b."workAuthor", b."id"::text)) & 1023 AS "h"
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

-- For a transaction that will write "Book" rows or their titles: the keys of the books `book_ids`
-- (left or joined) and of the author it types (null: none), locked up front, together, in key order,
-- before its first lock or write of a "Book". A typed author that names nobody is locked on the
-- title and author typed, so two shops typing them at once still queue.
CREATE OR REPLACE FUNCTION public.binah_lock_works(book_ids uuid[], title text, author text)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  PERFORM public.binah_lock_work_keys(
    ARRAY(SELECT COALESCE(b."workAuthor", b."id"::text) FROM public."Book" b WHERE b."id" = ANY (book_ids))
    || COALESCE(public.binah_work_author(author), public.binah_normalise(title) || pg_catalog.chr(31) || public.binah_normalise(author)));
  PERFORM public.binah_lock_book_keys(book_ids);
END;
$$;

-- After each statement on "Book": the books created, deleted, or whose work key, author, rayon or
-- language changed. Their authors are locked first (old and new), then regrouped, the new rayon and
-- language copied into the printings' summaries, and the works left and joined refreshed. It never
-- locks a shop, and never reads "Listing" or "Store". The regroup's own UPDATE changes none of these.
CREATE OR REPLACE FUNCTION public.binah_book_stock_changed()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  authors text[];
  locks text[];
  lone uuid[];
  works uuid[];
  relabelled uuid[];
  changed uuid[];
  touched uuid[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT array_agg(DISTINCT n."workAuthor") FILTER (WHERE n."workAuthor" IS NOT NULL) INTO authors FROM new_rows n;
    locks := authors;
  ELSIF TG_OP = 'DELETE' THEN
    SELECT array_agg(DISTINCT o."workAuthor") FILTER (WHERE o."workAuthor" IS NOT NULL),
           array_agg(DISTINCT COALESCE(o."workAuthor", o."id"::text)),
           array_agg(DISTINCT o."workId")
      INTO authors, locks, works
    FROM old_rows o;
  ELSE
    SELECT array_agg(DISTINCT k."author") FILTER (WHERE k."author" IS NOT NULL),
           array_agg(DISTINCT COALESCE(k."author", n."id"::text)),
           array_agg(DISTINCT n."id") FILTER (WHERE n."workKey" IS NULL),
           array_agg(DISTINCT o."workId"),
           array_agg(DISTINCT n."id") FILTER (WHERE (o."rayon", o."language") IS DISTINCT FROM (n."rayon", n."language")),
           array_agg(DISTINCT n."id")
      INTO authors, locks, lone, works, relabelled, changed
    FROM old_rows o
    JOIN new_rows n ON n."id" = o."id"
    CROSS JOIN LATERAL (VALUES (o."workAuthor"), (n."workAuthor")) k("author")
    WHERE (o."workKey", o."workAuthor", o."rayon", o."language") IS DISTINCT FROM (n."workKey", n."workAuthor", n."rayon", n."language");
  END IF;
  IF locks IS NULL THEN
    RETURN NULL;
  END IF;
  PERFORM public.binah_lock_work_keys(locks);
  touched := public.binah_regroup_authors(COALESCE(authors, '{}'), lone);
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

-- After each statement that may make or end a pair: titles of the owner, of an open source or
-- removed, and the shops' vouchers once a published copy wrote them. Their authors are regrouped. A title deleted with its book (the
-- cascade) finds no book: that book's own trigger regroups its author.
CREATE FUNCTION public.binah_title_links_changed()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  books uuid[];
  authors text[];
BEGIN
  IF TG_TABLE_NAME = 'BookTitleAliasVoucher' THEN
    IF TG_OP IN ('INSERT', 'UPDATE') THEN
      SELECT array_agg(DISTINCT a."bookId") INTO books FROM new_rows v JOIN public."BookTitleAlias" a ON a."id" = v."aliasId"
      WHERE v."publishedAt" IS NOT NULL;
    ELSE
      SELECT array_agg(DISTINCT a."bookId") INTO books FROM old_rows v JOIN public."BookTitleAlias" a ON a."id" = v."aliasId";
    END IF;
  ELSIF TG_OP = 'INSERT' THEN
    SELECT array_agg(DISTINCT n."bookId") INTO books FROM new_rows n
    WHERE n."source"::text IN ('OWNER', 'OPEN_LIBRARY', 'WIKIDATA', 'BNF') OR n."removedAt" IS NOT NULL;
  ELSIF TG_OP = 'DELETE' THEN
    SELECT array_agg(DISTINCT o."bookId") INTO books FROM old_rows o
    WHERE o."source"::text IN ('OWNER', 'OPEN_LIBRARY', 'WIKIDATA', 'BNF') OR o."removedAt" IS NOT NULL;
  ELSE
    SELECT array_agg(DISTINCT k."bookId") INTO books
    FROM old_rows o
    JOIN new_rows n ON n."id" = o."id"
    CROSS JOIN LATERAL (VALUES (o."bookId"), (n."bookId")) k("bookId")
    WHERE (o."source", o."removedAt", o."title", o."language", o."bookId") IS DISTINCT FROM (n."source", n."removedAt", n."title", n."language", n."bookId")
      AND (o."source"::text IN ('OWNER', 'OPEN_LIBRARY', 'WIKIDATA', 'BNF') OR n."source"::text IN ('OWNER', 'OPEN_LIBRARY', 'WIKIDATA', 'BNF')
        OR o."removedAt" IS NOT NULL OR n."removedAt" IS NOT NULL);
  END IF;
  IF books IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT array_agg(DISTINCT b."workAuthor") INTO authors
  FROM unnest(books) k("id") JOIN public."Book" b ON b."id" = k."id"
  WHERE b."workAuthor" IS NOT NULL;
  IF authors IS NULL THEN
    RETURN NULL;
  END IF;
  PERFORM public.binah_refresh_work_stock(public.binah_regroup_authors(authors, '{}'));
  RETURN NULL;
END;
$$;

CREATE TRIGGER "BookTitleAlias_pairs_insert" AFTER INSERT ON "BookTitleAlias"
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.binah_title_links_changed();
CREATE TRIGGER "BookTitleAlias_pairs_update" AFTER UPDATE ON "BookTitleAlias"
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.binah_title_links_changed();
CREATE TRIGGER "BookTitleAlias_pairs_delete" AFTER DELETE ON "BookTitleAlias"
  REFERENCING OLD TABLE AS old_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.binah_title_links_changed();
CREATE TRIGGER "BookTitleAliasVoucher_pairs_insert" AFTER INSERT ON "BookTitleAliasVoucher"
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.binah_title_links_changed();
CREATE TRIGGER "BookTitleAliasVoucher_pairs_update" AFTER UPDATE ON "BookTitleAliasVoucher"
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.binah_title_links_changed();
CREATE TRIGGER "BookTitleAliasVoucher_pairs_delete" AFTER DELETE ON "BookTitleAliasVoucher"
  REFERENCING OLD TABLE AS old_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.binah_title_links_changed();

-- The pairs already sure: the authors that hold a link which can count, regrouped once.
SELECT public.binah_refresh_work_stock(public.binah_regroup_authors(ARRAY(
  SELECT DISTINCT b."workAuthor" FROM "BookTitleAlias" a JOIN "Book" b ON b."id" = a."bookId"
  WHERE b."workAuthor" IS NOT NULL AND a."removedAt" IS NULL
    AND (a."source"::text IN ('OWNER', 'OPEN_LIBRARY', 'WIKIDATA', 'BNF')
      OR EXISTS (SELECT 1 FROM "BookTitleAliasVoucher" v WHERE v."aliasId" = a."id" AND v."publishedAt" IS NOT NULL))), '{}'));

-- Once: every French or English edition with an ISBN never looked up is queued for 15-05's job, so
-- that a title listed later finds its link waiting. Queued again: one looked up and found beside a
-- catalogue match, whose answer the previous code dropped when a shop had typed the title first
-- (a found edition is never asked again otherwise). It fires no trigger.
UPDATE "BookEdition" e SET "titleLinksStatus" = 'UNKNOWN', "titleLinksCheckedAt" = NULL, "titleLinksAttempts" = 0
FROM "Book" b
WHERE b."id" = e."bookId" AND e."isbn" IS NOT NULL AND b."language" IN ('fr', 'en')
  AND (e."titleLinksStatus" IS NULL
    OR (e."titleLinksStatus" = 'FOUND' AND EXISTS (SELECT 1 FROM "BookTitleAlias" a
      WHERE a."bookId" = e."bookId" AND a."source" = 'CATALOGUE_MATCH' AND a."removedAt" IS NULL)));

COMMIT;
