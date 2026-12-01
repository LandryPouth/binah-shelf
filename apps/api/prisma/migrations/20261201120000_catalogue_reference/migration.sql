-- The book reference the boards show, and what the search filters read (story 06-02).
-- One migration for every reference field of epic 06: stories 06-03 and 06-04 display them
-- without touching the schema. Its reverse is prisma/rollbacks/20261201120000_catalogue_reference.down.sql.

-- 1. The rayons: a fixed list in code (decision of 01/12/2026), one per book. Admin-editable in epic 10.
CREATE TYPE "Rayon" AS ENUM ('ROMANS', 'SCOLAIRE', 'JEUNESSE', 'BUSINESS', 'BD_MANGAS', 'RELIGION', 'ESSAIS');
CREATE TYPE "BookFormat" AS ENUM ('BROCHE', 'POCHE', 'RELIE');
CREATE TYPE "City" AS ENUM ('YAOUNDE', 'DOUALA');

-- 2. The book's details. Every existing book is a novel in French until a seller says otherwise.
ALTER TABLE "Book"
  ADD COLUMN "rayon" "Rayon" NOT NULL DEFAULT 'ROMANS',
  -- ISO 639-1, two lower-case letters (« fr », « en »…).
  ADD COLUMN "language" TEXT NOT NULL DEFAULT 'fr' CONSTRAINT "Book_language_iso" CHECK ("language" ~ '^[a-z]{2}$'),
  ADD COLUMN "publisher" TEXT CONSTRAINT "Book_publisher_length" CHECK (char_length("publisher") BETWEEN 1 AND 200),
  ADD COLUMN "publishedYear" INTEGER CONSTRAINT "Book_publishedYear_range" CHECK ("publishedYear" BETWEEN 1450 AND 2100),
  ADD COLUMN "format" "BookFormat",
  ADD COLUMN "pages" INTEGER CONSTRAINT "Book_pages_range" CHECK ("pages" BETWEEN 1 AND 10000),
  -- Plain text, at most 1 200 characters (the book page's « Résumé »).
  ADD COLUMN "summary" TEXT CONSTRAINT "Book_summary_length" CHECK (char_length("summary") <= 1200);

-- No index on the rayon: the search filters it after the words' join, and its facets need every rayon.

-- 3. Every existing shop is in Yaoundé (the pilot's city).
ALTER TABLE "Store" ADD COLUMN "city" "City" NOT NULL DEFAULT 'YAOUNDE';

-- 4. The five conditions of the technical brief §5.4. Postgres cannot drop an enum value in
-- place: a new type, every row converted (FAIR becomes ACCEPTABLE), the old type dropped.
ALTER TYPE "BookCondition" RENAME TO "BookCondition_epic01";
CREATE TYPE "BookCondition" AS ENUM ('NEW', 'LIKE_NEW', 'VERY_GOOD', 'GOOD', 'ACCEPTABLE');
ALTER TABLE "Listing"
  ALTER COLUMN "condition" TYPE "BookCondition"
  USING (CASE "condition"::text WHEN 'FAIR' THEN 'ACCEPTABLE' ELSE "condition"::text END)::"BookCondition";
DROP TYPE "BookCondition_epic01";

-- 5. The publisher joins the searched text (title, author, publisher, ISBN digits), and the
-- author gets its own stored column: the ranking (« in the author ») and the live search's
-- author rows read it directly instead of cutting it out of the search text, whose layout
-- the publisher changes. The stored columns depend on the function: dropped, then rebuilt.
DROP INDEX "Book_searchText_idx";
ALTER TABLE "Book" DROP COLUMN "searchText";
DROP FUNCTION public.binah_book_search_text(text, text, text);

-- Every call inside is schema-qualified (restore and PG17+ maintenance run with a
-- restricted search_path; see 20261129120000_book_search).
CREATE OR REPLACE FUNCTION public.binah_book_search_text(title text, author text, publisher text, isbn text)
RETURNS text
LANGUAGE sql
IMMUTABLE PARALLEL SAFE
AS $$ SELECT public.binah_normalise(title || ' ' || author || coalesce(' ' || publisher, '')) || coalesce(' ' || regexp_replace(isbn, '[^0-9]', '', 'g'), '') $$;

ALTER TABLE "Book"
  ADD COLUMN "searchText" TEXT
  GENERATED ALWAYS AS (public.binah_book_search_text("title", "author", "publisher", "isbn")) STORED,
  ADD COLUMN "searchAuthor" TEXT
  GENERATED ALWAYS AS (public.binah_normalise("author")) STORED;

-- Same index as 06-01 (trigrams, serves LIKE '%…%'); the runbook there still applies.
CREATE INDEX "Book_searchText_idx" ON "Book" USING GIN ("searchText" gin_trgm_ops);
