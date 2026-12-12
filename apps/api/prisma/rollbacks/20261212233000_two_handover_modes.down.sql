-- Reverse of migrations/20261212233000_two_handover_modes (story 07-08). Not run by Prisma.
-- Runbook, on a database where the merge of 07-08 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261212233000_two_handover_modes.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Lossy on purpose: which zones and orders were « partner » is not restored. Every zone comes back
-- as the shop's own deliverer (`SELLER`, name « — »), every delivery order as `SELLER`; fees, zone
-- labels, delays and addresses are untouched.

CREATE TYPE "DeliveryCarrier" AS ENUM ('SELLER', 'PARTNER');

ALTER TABLE "DeliveryZone" ADD COLUMN "carrier" "DeliveryCarrier" NOT NULL DEFAULT 'SELLER',
  ADD COLUMN "carrierName" TEXT NOT NULL DEFAULT '—';
ALTER TABLE "DeliveryZone" ALTER COLUMN "carrier" DROP DEFAULT,
  ALTER COLUMN "carrierName" DROP DEFAULT;
ALTER TABLE "DeliveryZone" ADD CONSTRAINT "DeliveryZone_carrierName_length"
  CHECK (char_length("carrierName") BETWEEN 1 AND 60);

ALTER TABLE "Order" DROP CONSTRAINT "Order_handover_snapshot";
ALTER TYPE "HandoverMode" ADD VALUE 'SELLER_PARTNER_DELIVERY';
ALTER TABLE "Order" ADD COLUMN "carrier" "DeliveryCarrier",
  ADD COLUMN "carrierName" TEXT;
UPDATE "Order" SET "carrier" = 'SELLER' WHERE "mode" = 'SELLER_DELIVERY';
ALTER TABLE "Order" ADD CONSTRAINT "Order_handover_snapshot"
  CHECK ("termsAcceptedAt" IS NULL OR (
    "recipientName" IS NOT NULL AND "recipientPhone" IS NOT NULL AND
    CASE WHEN "mode" = 'CUSTOMER_PICKUP' THEN "pickupAddress" IS NOT NULL AND "pickupSlot" IS NOT NULL
         ELSE "zoneLabel" IS NOT NULL AND "carrier" IS NOT NULL AND "district" IS NOT NULL AND "addressLine" IS NOT NULL END)) NOT VALID;
ALTER TABLE "Order" VALIDATE CONSTRAINT "Order_handover_snapshot";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261212233000_two_handover_modes';
