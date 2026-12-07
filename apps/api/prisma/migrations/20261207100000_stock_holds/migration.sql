-- Story 05-02 (epic 05, stock): a checkout holds copies for 15 minutes. A copy's held count is a
-- counter on Listing, kept in the same transaction as each hold (the catalogue seam stays one
-- column comparison: available = quantity − reservedQuantity); each hold is a StockReservation,
-- and each change of the held count a StockMovement line (heldDelta). Written by `inventory` only.
-- Its reverse is prisma/rollbacks/20261207100000_stock_holds.down.sql.

-- CreateEnum
CREATE TYPE "StockReservationStatus" AS ENUM ('ACTIVE', 'RELEASED', 'EXPIRED', 'CONVERTED');

-- AlterTable
ALTER TABLE "Listing" ADD COLUMN     "reservedQuantity" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "StockMovement" ADD COLUMN     "heldDelta" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "reservationId" UUID;

-- CreateTable
CREATE TABLE "StockReservation" (
    "id" UUID NOT NULL,
    "listingId" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "status" "StockReservationStatus" NOT NULL DEFAULT 'ACTIVE',
    "holderRef" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "StockReservation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StockReservation_active_expiresAt_idx" ON "StockReservation"("expiresAt") WHERE ("status" = 'ACTIVE');

-- CreateIndex
CREATE INDEX "StockReservation_active_listingId_idx" ON "StockReservation"("listingId") WHERE ("status" = 'ACTIVE');

-- CreateIndex
CREATE UNIQUE INDEX "StockReservation_holderRef_idempotencyKey_listingId_key" ON "StockReservation"("holderRef", "idempotencyKey", "listingId");

-- CreateIndex
CREATE INDEX "StockMovement_reservationId_idx" ON "StockMovement"("reservationId");

-- AddForeignKey
-- NO ACTION, not CASCADE: a hold is never deleted alone while its history lines exist (a line is
-- history). Deleting a copy still removes both, each by its own cascade from "Listing".
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "StockReservation"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockReservation" ADD CONSTRAINT "StockReservation_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockReservation" ADD CONSTRAINT "StockReservation_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Every CHECK below is added NOT VALID, then validated on its own: adding it takes only a brief lock,
-- and the validation scans the rows without blocking reads and writes of "Listing" meanwhile.

-- The held count never goes below 0 nor above the copies on hand: a hold never sells a copy twice.
ALTER TABLE "Listing" ADD CONSTRAINT "Listing_reserved_within_stock"
  CHECK ("reservedQuantity" >= 0 AND "reservedQuantity" <= "quantity") NOT VALID;
ALTER TABLE "Listing" VALIDATE CONSTRAINT "Listing_reserved_within_stock";

-- A hold holds 1 to 999 copies; the caller's references are 1–100 characters; a hold has ended
-- exactly when it is no longer ACTIVE, and never expires before it began.
ALTER TABLE "StockReservation"
  ADD CONSTRAINT "StockReservation_quantity" CHECK ("quantity" BETWEEN 1 AND 999) NOT VALID,
  ADD CONSTRAINT "StockReservation_refs"
    CHECK (char_length("holderRef") BETWEEN 1 AND 100 AND char_length("idempotencyKey") BETWEEN 1 AND 100) NOT VALID,
  ADD CONSTRAINT "StockReservation_ended" CHECK (("status" = 'ACTIVE') = ("endedAt" IS NULL)) NOT VALID,
  ADD CONSTRAINT "StockReservation_expires_after_creation" CHECK ("expiresAt" > "createdAt") NOT VALID;
ALTER TABLE "StockReservation" VALIDATE CONSTRAINT "StockReservation_quantity";
ALTER TABLE "StockReservation" VALIDATE CONSTRAINT "StockReservation_refs";
ALTER TABLE "StockReservation" VALIDATE CONSTRAINT "StockReservation_ended";
ALTER TABLE "StockReservation" VALIDATE CONSTRAINT "StockReservation_expires_after_creation";

-- The shape of each line: a hold adds to the held count only, its release and its expiry take it
-- back only, a sale takes the same copies off both; every other line leaves the held count alone.
ALTER TABLE "StockMovement"
  ADD CONSTRAINT "StockMovement_held_shape"
    CHECK (
      ("type" = 'RESERVATION' AND "delta" = 0 AND "heldDelta" > 0 AND "reservationId" IS NOT NULL)
      OR ("type" = 'RESERVATION_RELEASE' AND "delta" = 0 AND "heldDelta" < 0 AND "reservationId" IS NOT NULL)
      OR ("type" = 'SALE' AND "delta" < 0 AND "heldDelta" = "delta" AND "reservationId" IS NOT NULL)
      OR ("type" NOT IN ('RESERVATION', 'RESERVATION_RELEASE', 'SALE') AND "heldDelta" = 0 AND "reservationId" IS NULL)
    ) NOT VALID;
ALTER TABLE "StockMovement" VALIDATE CONSTRAINT "StockMovement_held_shape";
