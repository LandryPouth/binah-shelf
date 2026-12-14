-- Story 15-07 (« L'ISBN d'abord »): a book's own facts read from its ISBN, shared and locked.
--
-- "IsbnFacts": what a source said about an ISBN-13, kept by ISBN like "EditionCover" (15-01): the
-- studio looks the facts up before the edition exists, so no foreign key to "BookEdition".
--   FOUND: a title and an author at least (the other facts when the source gave them); never asked again.
--   NONE: nobody knows it; asked again after 30 days.
--   source OPEN_LIBRARY (read at openlibrary.org, `sourceId` its `/books/OL…M` key) or ADMIN (corrected by the owner).
-- "IsbnFactsReport": « Signaler une erreur », a shop telling the owner which facts are wrong; one
--   open report per shop and ISBN; the owner corrects (CORRECTED) or ignores (DISMISSED).
-- "BookEdition"."factsSource": where an edition's facts come from; every edition before this story is SELLER.
-- First named 20261214090000_isbn_facts; renamed after develop's latest migrations. Idempotent: a
-- database that applied it under its first name runs it again as a no-op.

DO $$ BEGIN
  CREATE TYPE "BookFactsSource" AS ENUM ('SELLER', 'OPEN_LIBRARY', 'ADMIN');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE "IsbnFactsStatus" AS ENUM ('FOUND', 'NONE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE "IsbnFactsReportStatus" AS ENUM ('OPEN', 'CORRECTED', 'DISMISSED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "BookEdition"
  ADD COLUMN IF NOT EXISTS "factsSource" "BookFactsSource" NOT NULL DEFAULT 'SELLER',
  ADD COLUMN IF NOT EXISTS "factsSourceId" TEXT;
DO $$ BEGIN
  ALTER TABLE "BookEdition"
    ADD CONSTRAINT "BookEdition_factsSourceId_shape" CHECK ("factsSourceId" IS NULL OR "factsSourceId" ~ '^/books/OL[0-9]{1,12}M$');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "IsbnFacts" (
  "isbn" TEXT NOT NULL,
  "status" "IsbnFactsStatus" NOT NULL,
  "source" "BookFactsSource",
  "sourceId" TEXT,
  "title" TEXT,
  "author" TEXT,
  "publisher" TEXT,
  "publishedYear" INTEGER,
  "pages" INTEGER,
  "language" TEXT,
  "checkedAt" TIMESTAMP(3) NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "IsbnFacts_pkey" PRIMARY KEY ("isbn"),
  CONSTRAINT "IsbnFacts_isbn_13" CHECK ("isbn" ~ '^97[89][0-9]{10}$'),
  -- FOUND has a title, an author and its source (never SELLER); NONE holds no fact.
  CONSTRAINT "IsbnFacts_found_complete" CHECK (
    ("status" = 'FOUND' AND "title" IS NOT NULL AND "author" IS NOT NULL AND "source" IN ('OPEN_LIBRARY', 'ADMIN'))
    OR ("status" = 'NONE' AND "source" IS NULL AND "title" IS NULL AND "author" IS NULL AND "publisher" IS NULL
      AND "publishedYear" IS NULL AND "pages" IS NULL AND "language" IS NULL)
  ),
  CONSTRAINT "IsbnFacts_sourceId_shape" CHECK ("sourceId" IS NULL OR "sourceId" ~ '^/books/OL[0-9]{1,12}M$'),
  -- The bounds of "Book" and "BookEdition".
  CONSTRAINT "IsbnFacts_title_length" CHECK (char_length("title") BETWEEN 1 AND 200),
  CONSTRAINT "IsbnFacts_author_length" CHECK (char_length("author") BETWEEN 1 AND 200),
  CONSTRAINT "IsbnFacts_publisher_length" CHECK (char_length("publisher") BETWEEN 1 AND 200),
  CONSTRAINT "IsbnFacts_publishedYear_range" CHECK ("publishedYear" BETWEEN 1450 AND 2100),
  CONSTRAINT "IsbnFacts_pages_range" CHECK ("pages" BETWEEN 1 AND 10000),
  CONSTRAINT "IsbnFacts_language_iso" CHECK ("language" ~ '^[a-z]{2}$')
);

CREATE TABLE IF NOT EXISTS "IsbnFactsReport" (
  "id" UUID NOT NULL,
  "isbn" TEXT NOT NULL,
  "storeId" UUID NOT NULL,
  "reportedById" UUID,
  "fields" TEXT[] NOT NULL,
  "note" TEXT,
  "status" "IsbnFactsReportStatus" NOT NULL DEFAULT 'OPEN',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "closedAt" TIMESTAMP(3),
  "closedById" UUID,
  CONSTRAINT "IsbnFactsReport_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "IsbnFactsReport_isbn_13" CHECK ("isbn" ~ '^97[89][0-9]{10}$'),
  CONSTRAINT "IsbnFactsReport_fields_known" CHECK (
    cardinality("fields") BETWEEN 1 AND 6
    AND "fields" <@ ARRAY['title', 'author', 'publisher', 'publishedYear', 'pages', 'language']::TEXT[]
  ),
  CONSTRAINT "IsbnFactsReport_note_length" CHECK ("note" IS NULL OR char_length("note") BETWEEN 1 AND 300),
  -- Open: not closed; closed: dated.
  CONSTRAINT "IsbnFactsReport_closed_dated" CHECK (("status" = 'OPEN') = ("closedAt" IS NULL)),
  CONSTRAINT "IsbnFactsReport_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "IsbnFactsReport_reportedById_fkey" FOREIGN KEY ("reportedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "IsbnFactsReport_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- One open report per shop and ISBN; sending again updates it.
CREATE UNIQUE INDEX IF NOT EXISTS "IsbnFactsReport_one_open" ON "IsbnFactsReport" ("isbn", "storeId") WHERE "status" = 'OPEN';
-- The guichet's rows: the open ones, the oldest first.
CREATE INDEX IF NOT EXISTS "IsbnFactsReport_status_createdAt_idx" ON "IsbnFactsReport" ("status", "createdAt");
CREATE INDEX IF NOT EXISTS "IsbnFactsReport_storeId_idx" ON "IsbnFactsReport" ("storeId");
