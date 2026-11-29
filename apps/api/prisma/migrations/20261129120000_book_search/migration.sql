-- Book search (story 06-01): accent- and case-free, tolerant of one typo.
-- `unaccent` removes accents; `pg_trgm` compares trigrams (similarity of a word).
CREATE EXTENSION IF NOT EXISTS "unaccent";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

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
-- (so « 978-2-… » and « 9782… » find the same book). Computed here, never stored,
-- so a write path that forgets it (seller listings, epic 04) cannot exist.
-- Every call inside is schema-qualified: restore (pg_restore) and, from PG17,
-- maintenance (VACUUM, ANALYZE, REINDEX) run with an empty or pg_catalog-only
-- search_path and would not find an unqualified binah_normalise.
CREATE OR REPLACE FUNCTION binah_book_search_text(title text, author text, isbn text)
RETURNS text
LANGUAGE sql
IMMUTABLE PARALLEL SAFE
AS $$ SELECT public.binah_normalise(title || ' ' || author) || coalesce(' ' || regexp_replace(isbn, '[^0-9]', '', 'g'), '') $$;

-- Serves `LIKE '%…%'` on the expression above (trigrams). The search's fuzzy
-- patterns contain `_` and short words have few trigrams, so the planner may
-- read the table instead: cheaper while the catalogue is small.
CREATE INDEX "Book_search_text_idx"
  ON "Book" USING GIN (binah_book_search_text("title", "author", "isbn") gin_trgm_ops);

-- The seller's photo of a copy, shown in results instead of the generated cover
-- (the mix of photos and covers asked for on 2026-11-29). Nullable: most copies
-- have none until sellers add photos (epic 04).
ALTER TABLE "Listing" ADD COLUMN "photoUrl" TEXT;
