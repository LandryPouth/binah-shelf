-- Reverse of migrations/20261201181000_shop_applications (story 03-01). Not run by Prisma.
-- Runbook, on a database where the merge of 03-01 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261201181000_shop_applications.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again. Not `prisma migrate resolve --rolled-back`:
-- Prisma refuses it on a migration that was applied successfully (P3012).
-- LOSSY: every shop not APPROVED is deleted first (applications, with their copies if any):
-- before 03-01 every shop was public. Approved shops stay, without their owner, review or
-- profile; the whole journal is dropped.
-- Promoted sellers keep their role, and once this script has run nothing records who an approval
-- promoted (owner and journal are dropped). So FIRST, before running it, list them and say so
-- on a shared database:
--   psql "$DATABASE_URL" -c "SELECT u.email FROM \"Store\" s JOIN \"User\" u ON u.id = s.\"ownerId\" WHERE s.status = 'APPROVED' AND u.role = 'SELLER'"
-- then, after it, demote each one if needed (apps/api):
--   pnpm role:grant reader <email> --allow-downgrade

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

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261201181000_shop_applications';
