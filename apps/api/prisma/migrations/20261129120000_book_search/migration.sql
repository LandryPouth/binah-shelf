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
CREATE OR REPLACE FUNCTION binah_book_search_text(title text, author text, isbn text)
RETURNS text
LANGUAGE sql
IMMUTABLE PARALLEL SAFE
AS $$ SELECT binah_normalise(title || ' ' || author) || coalesce(' ' || regexp_replace(isbn, '[^0-9]', '', 'g'), '') $$;

-- Serves `LIKE '%…%'` and `<%` (word similarity) on the expression above.
CREATE INDEX "Book_search_text_idx"
  ON "Book" USING GIN (binah_book_search_text("title", "author", "isbn") gin_trgm_ops);
