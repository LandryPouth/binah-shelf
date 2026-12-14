-- Reverse of migrations/20261214150000_listing_removed (story 10-04). Not run by Prisma.
-- On a database where the merge of 10-04 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261214150000_listing_removed.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Not lossless, and said so: every REMOVED copy once published becomes WITHDRAWN, so its seller can
-- put it back on sale at once (« Remettre en ligne »); one never published becomes a DRAFT again, never
-- sellable without its seller completing it (review round 2, P3-2). List them before running it:
--   psql "$DATABASE_URL" -c "SELECT id, \"storeId\", \"bookId\" FROM \"Listing\" WHERE status = 'REMOVED'"
-- The journal's LISTING_REMOVED / LISTING_RESTORED lines stay.

UPDATE "Listing" SET "status" = CASE WHEN "publishedAt" IS NULL THEN 'DRAFT' ELSE 'WITHDRAWN' END::"ListingStatus" WHERE "status" = 'REMOVED';

-- PostgreSQL cannot drop an enum value: the type is rebuilt without it. The one constraint whose
-- definition names a status is dropped first and rebuilt on the new type; the stock summary's
-- functions (plpgsql, 20261207130000) name the type and find the new one at their next call.
ALTER TABLE "Listing" DROP CONSTRAINT "Listing_published_dated";
ALTER TYPE "ListingStatus" RENAME TO "ListingStatus_10_04";
CREATE TYPE "ListingStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'WITHDRAWN');
ALTER TABLE "Listing" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Listing" ALTER COLUMN "status" TYPE "ListingStatus" USING ("status"::text::"ListingStatus");
ALTER TABLE "Listing" ALTER COLUMN "status" SET DEFAULT 'PUBLISHED';
DROP TYPE "ListingStatus_10_04";
ALTER TABLE "Listing" ADD CONSTRAINT "Listing_published_dated" CHECK ("status" <> 'PUBLISHED' OR "publishedAt" IS NOT NULL);

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261214150000_listing_removed';
