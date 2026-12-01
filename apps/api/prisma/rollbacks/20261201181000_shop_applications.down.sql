-- Reverse of migrations/20261201181000_shop_applications (story 03-01). Not run by Prisma.
-- Runbook, on a database where the merge of 03-01 is reverted:
--   1. psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261201181000_shop_applications.down.sql
--   2. pnpm exec prisma migrate resolve --rolled-back 20261201181000_shop_applications
-- LOSSY: every shop not APPROVED is deleted first (applications, with their copies if any):
-- before 03-01 every shop was public. Approved shops stay, without their owner, review or
-- profile; the whole journal is dropped.
-- Promoted sellers keep their role: demote them with `role:grant reader` if needed. Say so
-- before running it on a shared database.

DELETE FROM "Listing" WHERE "storeId" IN (SELECT "id" FROM "Store" WHERE "status" <> 'APPROVED');
DELETE FROM "Store" WHERE "status" <> 'APPROVED';

DROP TABLE "AuditEntry";

ALTER TABLE "Store" DROP CONSTRAINT "Store_ownerId_fkey", DROP CONSTRAINT "Store_reviewedById_fkey";
DROP INDEX "Store_ownerId_key";
DROP INDEX "Store_status_submittedAt_idx";
ALTER TABLE "Store"
  DROP CONSTRAINT "Store_owned_approved_reviewed",
  DROP COLUMN "ownerId", DROP COLUMN "status", DROP COLUMN "submittedAt", DROP COLUMN "reviewedAt",
  DROP COLUMN "reviewedById", DROP COLUMN "reviewNote", DROP COLUMN "tagline", DROP COLUMN "address",
  DROP COLUMN "specialities", DROP COLUMN "activityType", DROP COLUMN "phone";

DROP TYPE "StoreActivityType";
DROP TYPE "StoreSpeciality";
DROP TYPE "StoreStatus";
