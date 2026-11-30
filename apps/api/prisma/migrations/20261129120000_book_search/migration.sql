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
CREATE OR REPLACE FUNCTION binah_normalise(value text)
RETURNS text
LANGUAGE sql
IMMUTABLE PARALLEL SAFE STRICT
AS $$ SELECT lower(public.unaccent('public.unaccent'::regdictionary, regexp_replace(value, '[’‘`´]', '''', 'g'))) $$;

-- What a book is searched by: its title, its author and its ISBN's digits only
-- (so « 978-2-… » and « 9782… » find the same book).
-- Every call inside is schema-qualified: restore (pg_restore) and, from PG17,
-- maintenance (VACUUM, ANALYZE, REINDEX) run with an empty or pg_catalog-only
-- search_path and would not find an unqualified binah_normalise.
CREATE OR REPLACE FUNCTION binah_book_search_text(title text, author text, isbn text)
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

-- Serves `LIKE '%…%'` on the stored text (trigrams): one pattern, a 3–4 letter word
-- or an ISBN, is an index scan. Several patterns (`LIKE ANY`: short words, one-edit
-- variants) are read row by row, now on the stored text.
-- Runbook: REINDEX INDEX "Book_searchText_idx" and recompute the column
-- (UPDATE "Book" SET "title" = "title") after a Postgres, unaccent or collation
-- upgrade: binah_normalise is declared IMMUTABLE but depends on both.
CREATE INDEX "Book_searchText_idx" ON "Book" USING GIN ("searchText" gin_trgm_ops);

-- The seller's photo of a copy, shown in results instead of the generated cover
-- (the mix of photos and covers asked for on 2026-11-29). Nullable: most copies
-- have none until sellers add photos (epic 04).
-- Only our image host or the dev seed's own files: a seller cannot point every
-- reader's browser at a tracking URL (review round 2). Epic 04 validates on write too.
ALTER TABLE "Listing" ADD COLUMN "photoUrl" TEXT
  CONSTRAINT "Listing_photoUrl_allowed" CHECK ("photoUrl" ~ '^(https://res\.cloudinary\.com/|/seed/listings/)[^\s]*$');
