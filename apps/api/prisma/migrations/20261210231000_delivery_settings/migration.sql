-- Story 07-03 (epic 07, cart and order): how a shop hands its books over — delivery zones, weekly
-- pickup hours, a pickup note and a pause of orders (decided by the owner on 07/12/2026). Written by
-- `shops` only. Its reverse is prisma/rollbacks/20261210231000_delivery_settings.down.sql.

-- CreateEnum
CREATE TYPE "DeliveryCarrier" AS ENUM ('SELLER', 'PARTNER');
CREATE TYPE "DeliveryDelay" AS ENUM ('SAME_DAY', 'NEXT_DAY', 'WITHIN_48H', 'THREE_TO_FOUR_DAYS');

-- AlterTable: nullable columns, no rewrite of "Store".
ALTER TABLE "Store" ADD COLUMN "pickupNote" TEXT,
ADD COLUMN "ordersPausedFrom" DATE,
ADD COLUMN "ordersPausedUntil" DATE,
ADD COLUMN "ordersPausedNote" TEXT;

-- The notes stay short; a pause has both ends, the first not after the last, and a note only
-- with them. Added NOT VALID then validated, as the other CHECKs.
ALTER TABLE "Store" ADD CONSTRAINT "Store_pickupNote_length"
  CHECK ("pickupNote" IS NULL OR char_length("pickupNote") BETWEEN 1 AND 120) NOT VALID;
ALTER TABLE "Store" VALIDATE CONSTRAINT "Store_pickupNote_length";
ALTER TABLE "Store" ADD CONSTRAINT "Store_ordersPaused_range"
  CHECK (("ordersPausedFrom" IS NULL AND "ordersPausedUntil" IS NULL AND "ordersPausedNote" IS NULL)
      OR ("ordersPausedFrom" IS NOT NULL AND "ordersPausedUntil" IS NOT NULL AND "ordersPausedFrom" <= "ordersPausedUntil"
          AND ("ordersPausedNote" IS NULL OR char_length("ordersPausedNote") BETWEEN 1 AND 120))) NOT VALID;
ALTER TABLE "Store" VALIDATE CONSTRAINT "Store_ordersPaused_range";

-- CreateTable
CREATE TABLE "DeliveryZone" (
    "id" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "districts" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "restOfCity" BOOLEAN NOT NULL DEFAULT false,
    "city" "City" NOT NULL,
    "carrier" "DeliveryCarrier" NOT NULL,
    "carrierName" TEXT NOT NULL,
    "delay" "DeliveryDelay" NOT NULL,
    "feeXaf" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryZone_pkey" PRIMARY KEY ("id"),
    -- Either the rest of the city, or 1–30 districts (each 1–40 characters: checked by the API).
    CONSTRAINT "DeliveryZone_districts_or_rest"
      CHECK (("restOfCity" AND cardinality("districts") = 0) OR (NOT "restOfCity" AND cardinality("districts") BETWEEN 1 AND 30)),
    CONSTRAINT "DeliveryZone_fee_range" CHECK ("feeXaf" BETWEEN 0 AND 50000),
    CONSTRAINT "DeliveryZone_carrierName_length" CHECK (char_length("carrierName") BETWEEN 1 AND 60),
    CONSTRAINT "DeliveryZone_position_range" CHECK ("position" BETWEEN 0 AND 11)
);

-- CreateTable
CREATE TABLE "PickupHours" (
    "storeId" UUID NOT NULL,
    "weekday" INTEGER NOT NULL,
    "opensAt" INTEGER NOT NULL,
    "closesAt" INTEGER NOT NULL,

    CONSTRAINT "PickupHours_pkey" PRIMARY KEY ("storeId","weekday"),
    -- Monday 1 … Sunday 7; minutes from midnight, opening before closing, never past midnight.
    CONSTRAINT "PickupHours_range"
      CHECK ("weekday" BETWEEN 1 AND 7 AND "opensAt" >= 0 AND "opensAt" < "closesAt" AND "closesAt" <= 1440)
);

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryZone_storeId_position_key" ON "DeliveryZone"("storeId", "position");

-- AddForeignKey
ALTER TABLE "DeliveryZone" ADD CONSTRAINT "DeliveryZone_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PickupHours" ADD CONSTRAINT "PickupHours_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
