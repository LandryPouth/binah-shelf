-- A work and its editions (story 04-01). `Book` becomes the work (title, author, rayon,
-- language, summary); each edition is a `BookEdition` row (ISBN, publisher, year, format,
-- pages) and every copy names its edition. One transaction (Prisma's): one edition per
-- existing book carrying its reference, every listing pointed at it, then the columns leave
-- `Book`. Its reverse is prisma/rollbacks/20261202130000_book_editions.down.sql.

-- 1. An ISBN is kept as its 13 digits (« 978-2-… » and « 9782… » are one edition). A book
-- whose ISBN is not 13 digits once its separators are removed, or two books whose ISBNs are
-- the same once they are, stop the migration, by name: corrected by hand, never dropped silently.
DO $$
DECLARE bad text;
BEGIN
  SELECT string_agg("slug", ', ' ORDER BY "slug") INTO bad FROM "Book"
   WHERE "isbn" IS NOT NULL AND regexp_replace("isbn", '[^0-9]', '', 'g') !~ '^[0-9]{13}$';
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'Books whose ISBN is not 13 digits: %', bad;
  END IF;
  SELECT string_agg(slugs, '; ') INTO bad FROM (
    SELECT string_agg("slug", ', ' ORDER BY "slug") AS slugs FROM "Book" WHERE "isbn" IS NOT NULL
     GROUP BY regexp_replace("isbn", '[^0-9]', '', 'g') HAVING count(*) > 1
  ) same;
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'Books whose ISBNs are the same once normalised: %', bad;
  END IF;
END $$;

-- 2. The editions. The bounds of the book's columns move with them; the pair (id, bookId) is
-- unique so a listing's composite key can name it.
CREATE TABLE "BookEdition" (
  "id" UUID NOT NULL,
  "bookId" UUID NOT NULL,
  "isbn" TEXT CONSTRAINT "BookEdition_isbn_13" CHECK ("isbn" ~ '^[0-9]{13}$'),
  "publisher" TEXT CONSTRAINT "BookEdition_publisher_length" CHECK (char_length("publisher") BETWEEN 1 AND 200),
  "publishedYear" INTEGER CONSTRAINT "BookEdition_publishedYear_range" CHECK ("publishedYear" BETWEEN 1450 AND 2100),
  "format" "BookFormat",
  "pages" INTEGER CONSTRAINT "BookEdition_pages_range" CHECK ("pages" BETWEEN 1 AND 10000),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BookEdition_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BookEdition_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "BookEdition_isbn_key" ON "BookEdition"("isbn");
CREATE UNIQUE INDEX "BookEdition_id_bookId_key" ON "BookEdition"("id", "bookId");
CREATE INDEX "BookEdition_bookId_idx" ON "BookEdition"("bookId");

-- 3. Backfill: one edition per book, with its reference.
INSERT INTO "BookEdition" ("id", "bookId", "isbn", "publisher", "publishedYear", "format", "pages", "createdAt", "updatedAt")
SELECT gen_random_uuid(), b."id", regexp_replace(b."isbn", '[^0-9]', '', 'g'), b."publisher", b."publishedYear",
       b."format", b."pages", b."createdAt", b."updatedAt"
  FROM "Book" b;

-- 4. Every copy names its edition, which must be an edition of its own book: the composite key
-- (editionId, bookId) makes a copy whose edition belongs to another work impossible, while the
-- catalogue's seam keeps joining on "bookId".
ALTER TABLE "Listing" ADD COLUMN "editionId" UUID;
UPDATE "Listing" l SET "editionId" = e."id" FROM "BookEdition" e WHERE e."bookId" = l."bookId";
ALTER TABLE "Listing" ALTER COLUMN "editionId" SET NOT NULL;
ALTER TABLE "Listing" ADD CONSTRAINT "Listing_editionId_bookId_fkey"
  FOREIGN KEY ("editionId", "bookId") REFERENCES "BookEdition"("id", "bookId") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Listing_editionId_idx" ON "Listing"("editionId");

-- 5. The search. A generated column cannot read another table: the work keeps a plain
-- "editionsText" (its editions' publishers and ISBN digits, oldest edition first), kept by a
-- trigger on "BookEdition" in the same statement as the change, and "searchText" stays a
-- column Postgres generates, now from the title, the author and that text. Its layout is
-- unchanged for a work with one edition (title author publisher digits).
DROP INDEX "Book_searchText_idx";
ALTER TABLE "Book" DROP COLUMN "searchText";
DROP FUNCTION public.binah_book_search_text(text, text, text, text);

-- Every call inside is schema-qualified (restore and PG17+ maintenance run with a
-- restricted search_path; see 20261129120000_book_search).
CREATE OR REPLACE FUNCTION public.binah_book_search_text(title text, author text, editions text)
RETURNS text
LANGUAGE sql
IMMUTABLE PARALLEL SAFE
AS $$ SELECT public.binah_normalise(title || ' ' || author || coalesce(' ' || editions, '')) $$;

-- What the work's editions add to its search text: each one's publisher and ISBN, oldest first.
CREATE OR REPLACE FUNCTION public.binah_book_editions_text(work uuid)
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT string_agg(nullif(concat_ws(' ', e."publisher", e."isbn"), ''), ' ' ORDER BY e."createdAt", e."id")
    FROM public."BookEdition" e WHERE e."bookId" = work
$$;

-- The work (or, for an edition moved to another work, both) is locked first, in id order, and
-- its text computed in the next statement: under READ COMMITTED each statement of a plpgsql
-- function reads a fresh snapshot, so a transaction that waited for another's lock on the work
-- sees that one's edition once it is committed (review 04-01 round 1: computing in the same
-- UPDATE that waited lost it).
CREATE OR REPLACE FUNCTION public.binah_book_editions_changed()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE works uuid[];
BEGIN
  works := ARRAY(
    SELECT DISTINCT w FROM unnest(ARRAY[
      CASE WHEN TG_OP <> 'INSERT' THEN OLD."bookId" END,
      CASE WHEN TG_OP <> 'DELETE' THEN NEW."bookId" END
    ]) w WHERE w IS NOT NULL ORDER BY w);
  PERFORM 1 FROM public."Book" WHERE "id" = ANY(works) ORDER BY "id" FOR UPDATE;
  UPDATE public."Book" SET "editionsText" = public.binah_book_editions_text("id") WHERE "id" = ANY(works);
  RETURN NULL;
END
$$;

ALTER TABLE "Book" ADD COLUMN "editionsText" TEXT;
UPDATE "Book" b SET "editionsText" = public.binah_book_editions_text(b."id");

CREATE TRIGGER "BookEdition_search_text"
  AFTER INSERT OR DELETE OR UPDATE OF "bookId", "publisher", "isbn" ON "BookEdition"
  FOR EACH ROW EXECUTE FUNCTION public.binah_book_editions_changed();

-- 6. The reference leaves the work (its data is in the editions now).
ALTER TABLE "Book"
  DROP COLUMN "isbn",
  DROP COLUMN "publisher",
  DROP COLUMN "publishedYear",
  DROP COLUMN "format",
  DROP COLUMN "pages";

ALTER TABLE "Book"
  ADD COLUMN "searchText" TEXT
  GENERATED ALWAYS AS (public.binah_book_search_text("title", "author", "editionsText")) STORED;

-- Same index as 06-01 (trigrams, serves LIKE '%…%'); the runbook there still applies.
CREATE INDEX "Book_searchText_idx" ON "Book" USING GIN ("searchText" gin_trgm_ops);
