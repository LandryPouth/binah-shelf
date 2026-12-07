-- Story 05-01 (epic 05, stock): every change of a copy's on-hand quantity becomes a movement,
-- written by the `inventory` module in the same transaction as the change. Opening balances are
-- backfilled for every copy in stock; the quantity ceiling becomes 999 (decided by the human on
-- 05/12/2026). Its reverse is prisma/rollbacks/20261206120000_stock_movements.down.sql.

-- CreateEnum
CREATE TYPE "StockMovementType" AS ENUM ('OPENING_BALANCE', 'RESTOCK', 'MANUAL_ADJUSTMENT', 'DAMAGE', 'LOSS', 'RESERVATION', 'RESERVATION_RELEASE', 'SALE', 'RETURN', 'CANCELLATION', 'ADMIN_CORRECTION');

-- CreateEnum
CREATE TYPE "StockReason" AS ENUM ('RESTOCK_RECEIVED', 'COUNT_ERROR', 'SOLD_IN_SHOP', 'DAMAGED', 'LOST');

-- CreateTable
CREATE TABLE "StockMovement" (
    "id" UUID NOT NULL,
    "listingId" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "type" "StockMovementType" NOT NULL,
    "reason" "StockReason",
    "delta" INTEGER NOT NULL,
    "quantityAfter" INTEGER NOT NULL,
    "note" TEXT,
    "actorId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StockMovement_storeId_createdAt_idx" ON "StockMovement"("storeId", "createdAt");

-- CreateIndex
CREATE INDEX "StockMovement_listingId_createdAt_idx" ON "StockMovement"("listingId", "createdAt");

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- A correction always moves the stock; a seller's correction always says why, with a reason of
-- its type and sign (inventory/stock-rules.ts); an opening balance has no reason and opens at its
-- delta. Holds and sales (story 05-02 onwards) set their own rules.
ALTER TABLE "StockMovement"
  ADD CONSTRAINT "StockMovement_delta_not_zero"
    CHECK ("type" NOT IN ('OPENING_BALANCE', 'RESTOCK', 'MANUAL_ADJUSTMENT', 'DAMAGE', 'LOSS') OR "delta" <> 0),
  ADD CONSTRAINT "StockMovement_quantity_after"
    CHECK ("quantityAfter" BETWEEN 0 AND 999),
  ADD CONSTRAINT "StockMovement_note_length"
    CHECK ("note" IS NULL OR char_length("note") BETWEEN 1 AND 200),
  ADD CONSTRAINT "StockMovement_opening"
    CHECK ("type" <> 'OPENING_BALANCE' OR ("reason" IS NULL AND "delta" = "quantityAfter")),
  ADD CONSTRAINT "StockMovement_correction_reason"
    CHECK ("type" NOT IN ('RESTOCK', 'MANUAL_ADJUSTMENT', 'DAMAGE', 'LOSS') OR "reason" IS NOT NULL),
  ADD CONSTRAINT "StockMovement_reason_type"
    CHECK (
      "reason" IS NULL
      OR ("reason" = 'RESTOCK_RECEIVED' AND "type" = 'RESTOCK' AND "delta" > 0)
      OR ("reason" = 'COUNT_ERROR' AND "type" = 'MANUAL_ADJUSTMENT')
      OR ("reason" = 'SOLD_IN_SHOP' AND "type" = 'MANUAL_ADJUSTMENT' AND "delta" < 0)
      OR ("reason" = 'DAMAGED' AND "type" = 'DAMAGE' AND "delta" < 0)
      OR ("reason" = 'LOST' AND "type" = 'LOSS' AND "delta" < 0)
    );

-- Backfill: one opening balance per copy in stock, no author, at the copy's creation. A copy at 0
-- had nothing to open.
INSERT INTO "StockMovement" ("id", "listingId", "storeId", "type", "delta", "quantityAfter", "createdAt")
SELECT gen_random_uuid(), l."id", l."storeId", 'OPENING_BALANCE', l."quantity", l."quantity", l."createdAt"
FROM "Listing" l
WHERE l."quantity" > 0;

-- The ceiling of a copy's quantity: 999 (was 99, migration 20261202150000_listing_status).
ALTER TABLE "Listing" DROP CONSTRAINT "Listing_quantity_max";
ALTER TABLE "Listing" ADD CONSTRAINT "Listing_quantity_max" CHECK ("quantity" <= 999);
