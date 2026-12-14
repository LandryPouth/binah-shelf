-- Reverse of migrations/20261213200000_reader_requests (story 11-04). Not run by Prisma.
-- Runbook, on a database where the merge of 11-04 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261213200000_reader_requests.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Lossy, and said so: every « moi aussi », the requests' details, budgets, links and found facts
-- are dropped; a FOUND request goes back to OPEN; the REQUEST_FOUND outbox rows are deleted.
-- A request the owner hid is CLOSED first, so the moderation survives: without `hiddenAt`, an OPEN
-- hidden request would come back on 11-01's shop list and could be answered again.
-- The `REQUEST_FOUND` label stays in "NotificationKind": Postgres cannot drop an enum value, and
-- rebuilding the type from a fixed list would drop the kinds later stories add. Nothing uses the
-- label once the rows are gone; the migration adds it `IF NOT EXISTS`, so it applies again.

DROP TABLE "RequestSupport";
-- Hidden stays out of sight: CLOSED before `hiddenAt` goes.
UPDATE "BookRequest" SET "status" = 'CLOSED' WHERE "hiddenAt" IS NOT NULL AND "status" = 'OPEN';
-- Request covers: the requests let them go, then the readers' uploads are deleted. Their assets
-- stay at Cloudinary (`<folder>/listings/…`): run the daily photo cleanup before the rollback
-- (after closing the requests) to destroy them, or remove them by hand after.
ALTER TABLE "BookRequest" DROP CONSTRAINT "BookRequest_photo_both", DROP COLUMN "photoUploadId", DROP COLUMN "photoUrl";
DELETE FROM "PhotoUpload" WHERE "storeId" IS NULL;
ALTER TABLE "PhotoUpload" DROP CONSTRAINT "PhotoUpload_one_owner", DROP COLUMN "userId";
ALTER TABLE "PhotoUpload" ALTER COLUMN "storeId" SET NOT NULL;
-- The found facts' CHECK first: a FOUND row going back to OPEN still carries its facts.
ALTER TABLE "BookRequest" DROP CONSTRAINT "BookRequest_found_facts";
UPDATE "BookRequest" SET "status" = CASE WHEN "hiddenAt" IS NULL THEN 'OPEN'::"BookRequestStatus" ELSE 'CLOSED'::"BookRequestStatus" END WHERE "status" = 'FOUND';
ALTER TABLE "BookRequest"
  DROP COLUMN "author",
  DROP COLUMN "details",
  DROP COLUMN "acceptedCondition",
  DROP COLUMN "budgetXaf",
  DROP COLUMN "school",
  DROP COLUMN "bookId",
  DROP COLUMN "supportCount",
  DROP COLUMN "foundAt",
  DROP COLUMN "foundShops",
  DROP COLUMN "foundPriceXaf",
  DROP COLUMN "foundShopName",
  DROP COLUMN "foundCondition",
  DROP COLUMN "hiddenAt";
DROP TYPE "RequestCondition";

DELETE FROM "Notification" WHERE "kind" = 'REQUEST_FOUND';

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261213200000_reader_requests';
