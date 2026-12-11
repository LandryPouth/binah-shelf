-- Story 07-04 (epic 07, cart and order): the checkout. An order keeps how it is handed over — the
-- zone, carrier, delay, recipient and address of a delivery, or the shop's address and the slot of
-- a pickup — and when its terms were accepted; a reader's delivery addresses are saved by the order
-- that uses them. Written by `orders` only. Its reverse is
-- prisma/rollbacks/20261211150000_checkout.down.sql.

-- AlterTable: nullable columns (and one with a default), no rewrite of "Order". Orders of story
-- 07-01 have no snapshot and no `termsAcceptedAt`: the CHECK below spares them.
ALTER TABLE "Order" ADD COLUMN "zoneLabel" TEXT,
ADD COLUMN "carrier" "DeliveryCarrier",
ADD COLUMN "carrierName" TEXT,
ADD COLUMN "delayLabel" TEXT,
ADD COLUMN "recipientName" TEXT,
ADD COLUMN "recipientPhone" TEXT,
ADD COLUMN "recipientPhoneVerified" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "district" TEXT,
ADD COLUMN "addressLine" TEXT,
ADD COLUMN "landmark" TEXT,
ADD COLUMN "pickupAddress" TEXT,
ADD COLUMN "pickupSlot" TEXT,
ADD COLUMN "termsAcceptedAt" TIMESTAMP(3);

-- An order placed at the checkout (its terms accepted) has its recipient, and its mode's handover:
-- a delivery its zone, carrier, district and address line; a pickup the shop's address and a slot.
ALTER TABLE "Order" ADD CONSTRAINT "Order_handover_snapshot"
  CHECK ("termsAcceptedAt" IS NULL OR (
    "recipientName" IS NOT NULL AND "recipientPhone" IS NOT NULL AND
    CASE WHEN "mode" = 'CUSTOMER_PICKUP' THEN "pickupAddress" IS NOT NULL AND "pickupSlot" IS NOT NULL
         ELSE "zoneLabel" IS NOT NULL AND "carrier" IS NOT NULL AND "district" IS NOT NULL AND "addressLine" IS NOT NULL END)) NOT VALID;
ALTER TABLE "Order" VALIDATE CONSTRAINT "Order_handover_snapshot";
ALTER TABLE "Order" ADD CONSTRAINT "Order_recipientPhone_e164"
  CHECK ("recipientPhone" IS NULL OR "recipientPhone" ~ '^\+237[26][0-9]{8}$') NOT VALID;
ALTER TABLE "Order" VALIDATE CONSTRAINT "Order_recipientPhone_e164";

-- CreateTable
CREATE TABLE "DeliveryAddress" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "recipientName" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "city" "City" NOT NULL,
    "district" TEXT NOT NULL,
    "addressLine" TEXT NOT NULL,
    "landmark" TEXT,
    "phoneVerifiedAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryAddress_pkey" PRIMARY KEY ("id"),
    -- The bounds of the checkout form (checkout.dto.ts), held here too.
    CONSTRAINT "DeliveryAddress_lengths" CHECK (
      char_length("label") BETWEEN 1 AND 30 AND char_length("recipientName") BETWEEN 1 AND 80
      AND char_length("district") BETWEEN 1 AND 40 AND char_length("addressLine") BETWEEN 1 AND 120
      AND ("landmark" IS NULL OR char_length("landmark") BETWEEN 1 AND 160)),
    CONSTRAINT "DeliveryAddress_phone_e164" CHECK ("phone" ~ '^\+237[26][0-9]{8}$')
);

-- CreateIndex
CREATE INDEX "DeliveryAddress_userId_lastUsedAt_idx" ON "DeliveryAddress"("userId", "lastUsedAt");

-- AddForeignKey
ALTER TABLE "DeliveryAddress" ADD CONSTRAINT "DeliveryAddress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
