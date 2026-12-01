-- Reverse of migrations/20261201120000_catalogue_reference (story 06-02). Not run by Prisma.
-- Runbook, on a database where the merge of 06-02 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261201120000_catalogue_reference.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again. Not `prisma migrate resolve --rolled-back`:
-- Prisma refuses it on a migration that was applied successfully (P3012).
-- LOSSY: the rayon, language, publisher, year, format, pages, summary and city entered since
-- are dropped; VERY_GOOD copies become GOOD and ACCEPTABLE copies FAIR. Say so before running
-- it on a shared database.

-- 5. The search text of 06-01 (title, author, ISBN digits), without the publisher.
DROP INDEX "Book_searchText_idx";
ALTER TABLE "Book" DROP COLUMN "searchText", DROP COLUMN "searchAuthor";
DROP FUNCTION public.binah_book_search_text(text, text, text, text);
CREATE OR REPLACE FUNCTION public.binah_book_search_text(title text, author text, isbn text)
RETURNS text
LANGUAGE sql
IMMUTABLE PARALLEL SAFE
AS $$ SELECT public.binah_normalise(title || ' ' || author) || coalesce(' ' || regexp_replace(isbn, '[^0-9]', '', 'g'), '') $$;
ALTER TABLE "Book"
  ADD COLUMN "searchText" TEXT
  GENERATED ALWAYS AS (public.binah_book_search_text("title", "author", "isbn")) STORED;
CREATE INDEX "Book_searchText_idx" ON "Book" USING GIN ("searchText" gin_trgm_ops);

-- 4. Back to epic 01's four conditions.
ALTER TYPE "BookCondition" RENAME TO "BookCondition_epic06";
CREATE TYPE "BookCondition" AS ENUM ('NEW', 'LIKE_NEW', 'GOOD', 'FAIR');
ALTER TABLE "Listing"
  ALTER COLUMN "condition" TYPE "BookCondition"
  USING (CASE "condition"::text WHEN 'ACCEPTABLE' THEN 'FAIR' WHEN 'VERY_GOOD' THEN 'GOOD' ELSE "condition"::text END)::"BookCondition";
DROP TYPE "BookCondition_epic06";

-- 3, 2, 1.
ALTER TABLE "Store" DROP COLUMN "city";
ALTER TABLE "Book"
  DROP COLUMN "rayon", DROP COLUMN "language", DROP COLUMN "publisher", DROP COLUMN "publishedYear",
  DROP COLUMN "format", DROP COLUMN "pages", DROP COLUMN "summary";
DROP TYPE "City";
DROP TYPE "BookFormat";
DROP TYPE "Rayon";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261201120000_catalogue_reference';
