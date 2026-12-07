-- Story 05-04 (epic 05, stock): « Alerte stock bas à », a threshold per copy (decided by the human
-- on 05/12/2026: 1 by default, 0–99, 0 = never an alert). Written by `inventory` only; a change of
-- it is a setting, not a stock movement. Its reverse is
-- prisma/rollbacks/20261207120000_low_stock_threshold.down.sql.

-- AlterTable: a constant default, so existing copies take 1 without a rewrite of the table.
ALTER TABLE "Listing" ADD COLUMN "lowStockThreshold" INTEGER NOT NULL DEFAULT 1;

-- The threshold stays within 0–99. Added NOT VALID then validated, as the other CHECKs of the
-- epic: the validation scans the rows without blocking reads and writes of "Listing" meanwhile.
ALTER TABLE "Listing" ADD CONSTRAINT "Listing_lowStockThreshold_range"
  CHECK ("lowStockThreshold" BETWEEN 0 AND 99) NOT VALID;
ALTER TABLE "Listing" VALIDATE CONSTRAINT "Listing_lowStockThreshold_range";
