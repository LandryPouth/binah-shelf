-- Reverse of migrations/20261207100000_stock_holds (story 05-02). Not run by Prisma.
-- Runbook, on a database where the merge of 05-02 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261207100000_stock_holds.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- An ACTIVE hold stops the rollback: release them first (none exist outside development until
-- epic 07's checkout). Lossy: every hold, and the hold and sale lines of the stock history, go;
-- on-hand quantities stay as they are (a sale already lowered them).

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "StockReservation" WHERE "status" = 'ACTIVE') THEN
    RAISE EXCEPTION 'Active stock holds exist: release them before rolling back 20261207100000_stock_holds';
  END IF;
END $$;

DELETE FROM "StockMovement" WHERE "type" IN ('RESERVATION', 'RESERVATION_RELEASE', 'SALE') OR "reservationId" IS NOT NULL;
ALTER TABLE "StockMovement" DROP CONSTRAINT "StockMovement_held_shape";
ALTER TABLE "StockMovement" DROP CONSTRAINT "StockMovement_reservationId_fkey";
DROP INDEX "StockMovement_reservationId_idx";
ALTER TABLE "StockMovement" DROP COLUMN "reservationId", DROP COLUMN "heldDelta";

DROP TABLE "StockReservation";
DROP TYPE "StockReservationStatus";

ALTER TABLE "Listing" DROP CONSTRAINT "Listing_reserved_within_stock";
ALTER TABLE "Listing" DROP COLUMN "reservedQuantity";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261207100000_stock_holds';
