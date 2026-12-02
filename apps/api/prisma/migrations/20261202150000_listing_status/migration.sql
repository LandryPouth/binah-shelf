-- A seller's copy has a life (story 04-02): DRAFT (« Garder en brouillon »), PUBLISHED, then
-- WITHDRAWN and back (story 04-06). Only a PUBLISHED copy, in stock, in an approved shop is
-- public (catalog/in-stock-copies.ts). Every existing copy (the seed's, epic 06's) was public:
-- it becomes PUBLISHED, published when it was created. Its reverse is
-- prisma/rollbacks/20261202150000_listing_status.down.sql.

CREATE TYPE "ListingStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'WITHDRAWN');

-- The defaults keep a copy written without them (the seed, the tests' fixtures) as before:
-- published now. The listings module always writes both.
ALTER TABLE "Listing"
  ADD COLUMN "status" "ListingStatus" NOT NULL DEFAULT 'PUBLISHED',
  ADD COLUMN "publishedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
  -- « Défauts à signaler »: required by the API for an ACCEPTABLE copy (not here: older copies have none).
  ADD COLUMN "description" TEXT,
  -- « Votre référence »: the seller's own, never shown to a reader.
  ADD COLUMN "sellerRef" TEXT;

UPDATE "Listing" SET "publishedAt" = "createdAt";

-- The rules the human decided on 02/12 (story 04-02), held by the database too, whatever writes.
ALTER TABLE "Listing"
  ADD CONSTRAINT "Listing_published_dated" CHECK ("status" <> 'PUBLISHED' OR "publishedAt" IS NOT NULL),
  -- Whole francs, 100 to 500 000 (the column is an integer).
  ADD CONSTRAINT "Listing_priceXaf_range" CHECK ("priceXaf" BETWEEN 100 AND 500000),
  -- 1 to 99 at creation; sold down to 0 (rule P3). Epic 05's stock may widen it.
  ADD CONSTRAINT "Listing_quantity_max" CHECK ("quantity" <= 99),
  ADD CONSTRAINT "Listing_description_length" CHECK ("description" IS NULL OR char_length("description") BETWEEN 1 AND 500),
  ADD CONSTRAINT "Listing_sellerRef_length" CHECK ("sellerRef" IS NULL OR char_length("sellerRef") BETWEEN 1 AND 40);
