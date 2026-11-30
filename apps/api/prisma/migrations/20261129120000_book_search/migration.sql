-- Book search (story 06-01): accent- and case-free, tolerant of one typo.
-- `unaccent` removes accents; `pg_trgm` compares trigrams (similarity of a word).
-- Created in `public`, the schema every call below names: on a managed Postgres
-- whose migration role starts its search_path elsewhere, the qualified names still hold.
CREATE EXTENSION IF NOT EXISTS "unaccent" WITH SCHEMA public;
CREATE EXTENSION IF NOT EXISTS "pg_trgm" WITH SCHEMA public;

-- The ONE normalisation of searched text, used by the index and by every query:
-- typographic apostrophes become ', accents go, lower case. `unaccent` is only
-- STABLE, so Postgres refuses to index it; naming its dictionary makes this
-- wrapper IMMUTABLE, hence indexable (the usual Postgres pattern).
CREATE OR REPLACE FUNCTION public.binah_normalise(value text)
RETURNS text
LANGUAGE sql
IMMUTABLE PARALLEL SAFE STRICT
AS $$ SELECT lower(public.unaccent('public.unaccent'::regdictionary, regexp_replace(value, '[’‘`´]', '''', 'g'))) $$;

-- What a book is searched by: its title, its author and its ISBN's digits only
-- (so « 978-2-… » and « 9782… » find the same book).
-- Every call inside is schema-qualified: restore (pg_restore) and, from PG17,
-- maintenance (VACUUM, ANALYZE, REINDEX) run with an empty or pg_catalog-only
-- search_path and would not find an unqualified binah_normalise.
CREATE OR REPLACE FUNCTION public.binah_book_search_text(title text, author text, isbn text)
RETURNS text
LANGUAGE sql
IMMUTABLE PARALLEL SAFE
AS $$ SELECT public.binah_normalise(title || ' ' || author) || coalesce(' ' || regexp_replace(isbn, '[^0-9]', '', 'g'), '') $$;

-- The search text, stored: Postgres computes it on every insert and update, so a
-- write path that forgets it (seller listings, epic 04) cannot exist, and a search
-- reads it instead of running unaccent and regexp on every book (review round 2:
-- recomputing it cost ~17 µs per book per search).
ALTER TABLE "Book"
  ADD COLUMN "searchText" TEXT
  GENERATED ALWAYS AS (public.binah_book_search_text("title", "author", "isbn")) STORED,
  -- The title alone, normalised the same way: ranks « exact title » and « in the title »
  -- without normalising every found book's title again. `searchText` starts with it.
  ADD COLUMN "searchTitle" TEXT
  GENERATED ALWAYS AS (public.binah_normalise("title")) STORED;

-- Serves `LIKE '%…%'` on the stored text (trigrams) for a pattern with 3 letters or more
-- in a row (a 3–4 letter word, an ISBN, the anchors of a 6+ letter word); a word whose
-- patterns have fewer (1–2 letters, 5 letters with a typo) is compared on the table's
-- stored text instead (search-query.ts). A replay on a large catalogue: see the plan's
-- Decisions (« Migration size »), build this index CONCURRENTLY by hand first.
-- Runbook: REINDEX INDEX "Book_searchText_idx" and recompute the column
-- (UPDATE "Book" SET "title" = "title") after a Postgres, unaccent or collation
-- upgrade: binah_normalise is declared IMMUTABLE but depends on both.
CREATE INDEX "Book_searchText_idx" ON "Book" USING GIN ("searchText" gin_trgm_ops);

-- The seller's photo of a copy, shown in results instead of the generated cover
-- (the mix of photos and covers asked for on 2026-11-29). Nullable: most copies
-- have none until sellers add photos (epic 04).
-- Only our image host's uploaded images, or the dev seed's own files (review rounds 2–3):
-- - an uploaded image of a Cloudinary cloud (`/<cloud>/image/upload/…`), never its `fetch/`
--   or other delivery types, which proxy any URL (a tracker), and a strict charset (no `%`,
--   `:`, `?`, quote or space), so no remote overlay (`l_fetch:`) or query can ride along;
-- - a seed file by its bare name (`/seed/listings/<name>.webp`), which the API shows only
--   in development and tests;
-- - no `..` anywhere: a browser resolves it, `/seed/listings/../../api/…` would become a
--   same-origin request with the reader's cookies;
-- - at most 512 characters.
-- Which cloud is ours is configuration (CLOUDINARY_CLOUD_NAME), checked by the API's mapper;
-- epic 04 validates on write too.
ALTER TABLE "Listing" ADD COLUMN "photoUrl" TEXT
  CONSTRAINT "Listing_photoUrl_allowed" CHECK (
    char_length("photoUrl") <= 512
    AND strpos("photoUrl", '..') = 0
    AND (
      "photoUrl" ~ '^https://res\.cloudinary\.com/[a-z0-9_-]+/image/upload/[A-Za-z0-9/_.,-]+$'
      OR "photoUrl" ~ '^/seed/listings/[a-z0-9-]+\.webp$'
    )
  );
