-- Reverse of migrations/20261202130000_book_editions (story 04-01). Not run by Prisma.
-- Runbook, on a database where the merge of 04-01 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261202130000_book_editions.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again (`prisma migrate resolve --rolled-back` refuses
-- an applied migration, P3012).
-- Lossless while every work has one edition (the state the migration leaves), except an ISBN's
-- separators: each edition's reference goes back onto its book, its ISBN as the 13 digits the
-- migration kept (« 978-2-490155-00-0 » comes back as « 9782490155000 »). Once a work has two or more editions (story 04-04 onwards)
-- folding them back would lose one: refused, nothing changed; restore a backup instead.

DO $$
DECLARE bad text;
BEGIN
  SELECT string_agg(b."slug", ', ') INTO bad FROM "Book" b
   WHERE (SELECT count(*) FROM "BookEdition" e WHERE e."bookId" = b."id") > 1;
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'Works with two or more editions, cannot fold back: %', bad;
  END IF;
END $$;

-- 1. The reference goes back onto the book, with its bounds of 06-02.
ALTER TABLE "Book"
  ADD COLUMN "isbn" TEXT,
  ADD COLUMN "publisher" TEXT CONSTRAINT "Book_publisher_length" CHECK (char_length("publisher") BETWEEN 1 AND 200),
  ADD COLUMN "publishedYear" INTEGER CONSTRAINT "Book_publishedYear_range" CHECK ("publishedYear" BETWEEN 1450 AND 2100),
  ADD COLUMN "format" "BookFormat",
  ADD COLUMN "pages" INTEGER CONSTRAINT "Book_pages_range" CHECK ("pages" BETWEEN 1 AND 10000);
UPDATE "Book" b SET "isbn" = e."isbn", "publisher" = e."publisher", "publishedYear" = e."publishedYear",
                    "format" = e."format", "pages" = e."pages"
  FROM "BookEdition" e WHERE e."bookId" = b."id";
CREATE UNIQUE INDEX "Book_isbn_key" ON "Book"("isbn");

-- 2. Copies no longer name an edition.
ALTER TABLE "Listing" DROP CONSTRAINT "Listing_editionId_bookId_fkey";
DROP INDEX "Listing_editionId_idx";
ALTER TABLE "Listing" DROP COLUMN "editionId";

-- 3. The search text of 06-02 (title, author, publisher, ISBN digits), generated from the book alone.
DROP INDEX "Book_searchText_idx";
ALTER TABLE "Book" DROP COLUMN "searchText";
DROP TRIGGER "BookEdition_search_text" ON "BookEdition";
DROP FUNCTION public.binah_book_editions_changed();
DROP FUNCTION public.binah_book_editions_text(uuid);
DROP FUNCTION public.binah_book_search_text(text, text, text);
ALTER TABLE "Book" DROP COLUMN "editionsText";
DROP TABLE "BookEdition";

CREATE OR REPLACE FUNCTION public.binah_book_search_text(title text, author text, publisher text, isbn text)
RETURNS text
LANGUAGE sql
IMMUTABLE PARALLEL SAFE
AS $$ SELECT public.binah_normalise(title || ' ' || author || coalesce(' ' || publisher, '')) || coalesce(' ' || regexp_replace(isbn, '[^0-9]', '', 'g'), '') $$;

ALTER TABLE "Book"
  ADD COLUMN "searchText" TEXT
  GENERATED ALWAYS AS (public.binah_book_search_text("title", "author", "publisher", "isbn")) STORED;
CREATE INDEX "Book_searchText_idx" ON "Book" USING GIN ("searchText" gin_trgm_ops);

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261202130000_book_editions';
