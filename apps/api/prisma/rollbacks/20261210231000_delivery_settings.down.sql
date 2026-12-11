-- Reverse of migrations/20261210231000_delivery_settings (story 07-03). Not run by Prisma.
-- Runbook, on a database where the merge of 07-03 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261210231000_delivery_settings.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Lossy for the delivery settings only: zones, pickup hours, pickup notes and pauses go. Shops,
-- copies and stock are untouched; orders keep their snapshot (story 07-04).

DROP TABLE "PickupHours";
DROP TABLE "DeliveryZone";
ALTER TABLE "Store" DROP CONSTRAINT "Store_ordersPaused_range";
ALTER TABLE "Store" DROP CONSTRAINT "Store_pickupNote_length";
ALTER TABLE "Store" DROP COLUMN "pickupNote",
  DROP COLUMN "ordersPausedFrom",
  DROP COLUMN "ordersPausedUntil",
  DROP COLUMN "ordersPausedNote";
DROP TYPE "DeliveryDelay";
DROP TYPE "DeliveryCarrier";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261210231000_delivery_settings';
