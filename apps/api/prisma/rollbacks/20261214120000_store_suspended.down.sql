-- Reverse of migrations/20261214120000_store_suspended (story 10-03). Not run by Prisma.
-- Run rollbacks/20261214120100_store_suspended_phone.down.sql first, then, on a database where the
-- merge of 10-03 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261214120000_store_suspended.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Not lossless, and said so: every SUSPENDED shop goes back to APPROVED (public again at once) and
-- its suspension date is dropped. List them before running it:
--   psql "$DATABASE_URL" -c "SELECT id, name, \"suspendedAt\" FROM \"Store\" WHERE status = 'SUSPENDED'"
-- The journal's SHOP_SUSPENDED / SHOP_REINSTATED lines stay.

UPDATE "Store" SET "status" = 'APPROVED' WHERE "status" = 'SUSPENDED';
ALTER TABLE "Store" DROP COLUMN "suspendedAt";

-- PostgreSQL cannot drop an enum value: the type is rebuilt without it. The objects whose
-- definition names a status are dropped first and rebuilt on the new type.
ALTER TABLE "Store" DROP CONSTRAINT "Store_owned_approved_reviewed";
DROP INDEX "Store_phone_approved_key";
DROP INDEX "Store_status_submittedAt_idx";
ALTER TYPE "StoreStatus" RENAME TO "StoreStatus_10_03";
CREATE TYPE "StoreStatus" AS ENUM ('DRAFT', 'PENDING', 'APPROVED', 'REFUSED', 'CHANGES_REQUESTED');
ALTER TABLE "Store" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Store" ALTER COLUMN "status" TYPE "StoreStatus" USING ("status"::text::"StoreStatus");
ALTER TABLE "Store" ALTER COLUMN "status" SET DEFAULT 'APPROVED';
DROP TYPE "StoreStatus_10_03";
CREATE INDEX "Store_status_submittedAt_idx" ON "Store"("status", "submittedAt");
CREATE UNIQUE INDEX "Store_phone_approved_key" ON "Store"("phone") WHERE ("status" = 'APPROVED');
ALTER TABLE "Store"
  ADD CONSTRAINT "Store_owned_approved_reviewed" CHECK (
    "ownerId" IS NULL OR "status" <> 'APPROVED' OR ("reviewedAt" IS NOT NULL AND "reviewedById" IS NOT NULL)
  );

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261214120000_store_suspended';
