-- Story 15-16: the owner's own link between two titles does not ask their volumes or numbers to agree
-- (15-12's review, P3-3). An open source's and two shops' links still do. One function replaced; no
-- column, no table lock: a write running the previous body meanwhile has no owner's title to pair.
-- Additive: the API of the previous code runs unchanged on the migrated database (it writes no OWNER title).
-- Rollback: prisma/rollbacks/20270101000100_owner_link_any_volume.down.sql.

BEGIN;

SET LOCAL lock_timeout = '5s';

-- The pairs among the printings of the compared authors `authors`: two "workKey"s, the French side first.
CREATE OR REPLACE FUNCTION public.binah_title_pairs(authors text[])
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
      -- The owner (rank 0) saw both books: their link needs neither the volumes nor the numbers to agree (story 15-16).
      AND (p."rank" = 0 OR (
        public.binah_title_volume(a."title") IS NOT DISTINCT FROM public.binah_title_volume(b."title")
        AND NOT COALESCE(public.binah_title_digits(a."title") <> public.binah_title_digits(b."title"), FALSE)))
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

-- The authors that hold an owner's title (none before this story's code), regrouped once.
SELECT public.binah_refresh_work_stock(public.binah_regroup_authors(ARRAY(
  SELECT DISTINCT b."workAuthor" FROM "BookTitleAlias" a JOIN "Book" b ON b."id" = a."bookId"
  WHERE b."workAuthor" IS NOT NULL AND a."removedAt" IS NULL AND a."source" = 'OWNER'), '{}'));

COMMIT;
