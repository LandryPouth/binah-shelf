-- Rollback of migration 20261231213200_one_book_two_titles (story 15-12): the pairs end and 15-11's
-- functions come back word for word. Lossless for the pairs (derived data). The `OWNER` titles, if
-- 15-16 wrote any, become catalogue matches, since the previous client does not know the value: the
-- owner's own links are lost, the removals stay. The editions queued stay queued, the requests
-- opened again stay open. Run it before 20261231213000's (which changes nothing).
-- Not run by Prisma. On a database where the merge of 15-12 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/rollbacks/20261231213200_one_book_two_titles.down.sql
-- One transaction of its own: refused (a lock not had within 5 s, any error), it changes nothing,
-- even run by a plain `psql -f`.

BEGIN;

SET LOCAL lock_timeout = '5s';
-- As the migration: no write while this runs. The tables whose triggers or index are dropped in the
-- mode the drop takes anyway.
LOCK TABLE "BookEdition" IN EXCLUSIVE MODE;
LOCK TABLE "Listing" IN EXCLUSIVE MODE;
LOCK TABLE "Store" IN EXCLUSIVE MODE;
LOCK TABLE "Book", "BookTitleAlias", "BookTitleAliasVoucher" IN ACCESS EXCLUSIVE MODE;

DROP TRIGGER "BookTitleAlias_pairs_insert" ON "BookTitleAlias";
DROP TRIGGER "BookTitleAlias_pairs_update" ON "BookTitleAlias";
DROP TRIGGER "BookTitleAlias_pairs_delete" ON "BookTitleAlias";
DROP TRIGGER "BookTitleAliasVoucher_pairs_insert" ON "BookTitleAliasVoucher";
DROP TRIGGER "BookTitleAliasVoucher_pairs_update" ON "BookTitleAliasVoucher";
DROP TRIGGER "BookTitleAliasVoucher_pairs_delete" ON "BookTitleAliasVoucher";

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

CREATE OR REPLACE FUNCTION public.binah_lock_works(book_ids uuid[], title text, author text)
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

-- The works of two titles, grouped again by one title each.
SELECT public.binah_refresh_work_stock(public.binah_regroup_books(ARRAY(
  SELECT DISTINCT b."workKey" FROM "Book" b
  WHERE b."workId" IN (SELECT x."workId" FROM "Book" x GROUP BY x."workId" HAVING count(DISTINCT x."workKey") > 1)), '{}'));

DROP FUNCTION public.binah_title_links_changed();
DROP FUNCTION public.binah_regroup_authors(text[], uuid[]);
DROP FUNCTION public.binah_title_pairs(text[]);
DROP FUNCTION public.binah_title_volume(text);
DROP FUNCTION public.binah_title_digits(text);
DROP INDEX "Book_workAuthor_idx";

UPDATE "BookTitleAlias" SET "source" = 'CATALOGUE_MATCH' WHERE "source"::text = 'OWNER';

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261231213200_one_book_two_titles';

COMMIT;
