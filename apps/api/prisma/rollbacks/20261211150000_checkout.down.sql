-- Reverse of migrations/20261211150000_checkout (story 07-04). Not run by Prisma.
-- Runbook, on a database where the merge of 07-04 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261211150000_checkout.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Lossy: every saved delivery address goes, and the orders lose their handover snapshot (recipient,
-- phone, address, slot, terms accepted). While an order holds one, the rollback stops unless the
-- operator confirms that loss in the same transaction:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -c "SET LOCAL binah.confirm_checkout_loss = 'yes'" -f prisma/rollbacks/20261211150000_checkout.down.sql

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Order" WHERE "termsAcceptedAt" IS NOT NULL)
     AND current_setting('binah.confirm_checkout_loss', true) IS DISTINCT FROM 'yes' THEN
    RAISE EXCEPTION 'Orders hold a checkout snapshot: rerun with SET LOCAL binah.confirm_checkout_loss = ''yes'' to drop it';
  END IF;
END $$;

DROP TABLE "DeliveryAddress";
ALTER TABLE "Order" DROP CONSTRAINT "Order_recipientPhone_e164";
ALTER TABLE "Order" DROP CONSTRAINT "Order_handover_snapshot";
ALTER TABLE "Order" DROP COLUMN "zoneLabel",
  DROP COLUMN "carrier",
  DROP COLUMN "carrierName",
  DROP COLUMN "delayLabel",
  DROP COLUMN "recipientName",
  DROP COLUMN "recipientPhone",
  DROP COLUMN "recipientPhoneVerified",
  DROP COLUMN "district",
  DROP COLUMN "addressLine",
  DROP COLUMN "landmark",
  DROP COLUMN "pickupAddress",
  DROP COLUMN "pickupSlot",
  DROP COLUMN "termsAcceptedAt";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261211150000_checkout';
