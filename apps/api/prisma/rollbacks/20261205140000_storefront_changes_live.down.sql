-- Reverse of migrations/20261205140000_storefront_changes_live (story 04-11). Not run by Prisma.
-- Runbook, on a database where the merge of 04-11 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261205140000_storefront_changes_live.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again (`prisma migrate resolve --rolled-back` refuses
-- an applied migration, P3012).
-- LOSSY: the table comes back empty. The pending requests the migration applied stay applied (the
-- journal's SHOP_PROFILE_CHANGED lines with `after.appliedBy = 'migration'` keep their before/after),
-- and the refused, cancelled and approved requests are gone.

CREATE TYPE "StoreChangeRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REFUSED', 'CANCELLED');

CREATE TABLE "StoreChangeRequest" (
    "id" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "proposed" JSONB NOT NULL CONSTRAINT "StoreChangeRequest_proposed_object" CHECK (jsonb_typeof("proposed") = 'object' AND "proposed" <> '{}'::jsonb),
    "reason" TEXT NOT NULL CONSTRAINT "StoreChangeRequest_reason_length" CHECK (char_length("reason") BETWEEN 10 AND 500),
    "status" "StoreChangeRequestStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" UUID,
    "reviewNote" TEXT CONSTRAINT "StoreChangeRequest_reviewNote_length" CHECK (char_length("reviewNote") BETWEEN 10 AND 500),

    CONSTRAINT "StoreChangeRequest_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "StoreChangeRequest_reviewed" CHECK (
      "status" NOT IN ('APPROVED', 'REFUSED') OR ("reviewedAt" IS NOT NULL AND "reviewedById" IS NOT NULL)
    ),
    CONSTRAINT "StoreChangeRequest_refused_reason" CHECK ("status" <> 'REFUSED' OR "reviewNote" IS NOT NULL)
);

CREATE UNIQUE INDEX "StoreChangeRequest_one_pending_key" ON "StoreChangeRequest"("storeId") WHERE ("status" = 'PENDING');
CREATE INDEX "StoreChangeRequest_storeId_createdAt_idx" ON "StoreChangeRequest"("storeId", "createdAt");
CREATE INDEX "StoreChangeRequest_status_createdAt_idx" ON "StoreChangeRequest"("status", "createdAt");

ALTER TABLE "StoreChangeRequest" ADD CONSTRAINT "StoreChangeRequest_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StoreChangeRequest" ADD CONSTRAINT "StoreChangeRequest_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261205140000_storefront_changes_live';
