-- Reverse of migrations/20261202150000_listing_status (story 04-02). Not run by Prisma.
-- Runbook, on a database where the merge of 04-02 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261202150000_listing_status.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again (`prisma migrate resolve --rolled-back` refuses
-- an applied migration, P3012).
-- Not lossless: a draft or withdrawn copy would become public once the status is gone, so they are
-- deleted first (with the readers' shelf rows that keep them); the defects and the sellers'
-- references are dropped.

DELETE FROM "ShelfItem" WHERE "listingId" IN (SELECT "id" FROM "Listing" WHERE "status" <> 'PUBLISHED');
DELETE FROM "Listing" WHERE "status" <> 'PUBLISHED';

ALTER TABLE "Listing"
  DROP CONSTRAINT "Listing_published_dated",
  DROP CONSTRAINT "Listing_priceXaf_range",
  DROP CONSTRAINT "Listing_quantity_max",
  DROP CONSTRAINT "Listing_description_length",
  DROP CONSTRAINT "Listing_sellerRef_length",
  DROP COLUMN "status",
  DROP COLUMN "publishedAt",
  DROP COLUMN "description",
  DROP COLUMN "sellerRef";

DROP TYPE "ListingStatus";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261202150000_listing_status';
