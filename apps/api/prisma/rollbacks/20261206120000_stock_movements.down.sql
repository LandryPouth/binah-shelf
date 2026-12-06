-- Reverse of migrations/20261206120000_stock_movements (story 05-01). Not run by Prisma.
-- Runbook, on a database where the merge of 05-01 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261206120000_stock_movements.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Quantities stay as they are. Lossy: every stock movement goes. A copy above 99 stops the
-- rollback (the old ceiling): lower it first, then run this file again.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Listing" WHERE "quantity" > 99) THEN
    RAISE EXCEPTION 'A copy holds more than 99: lower it to 99 or less before rolling back 20261206120000_stock_movements';
  END IF;
END $$;

ALTER TABLE "Listing" DROP CONSTRAINT "Listing_quantity_max";
ALTER TABLE "Listing" ADD CONSTRAINT "Listing_quantity_max" CHECK ("quantity" <= 99);

DROP TABLE "StockMovement";
DROP TYPE "StockReason";
DROP TYPE "StockMovementType";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261206120000_stock_movements';
