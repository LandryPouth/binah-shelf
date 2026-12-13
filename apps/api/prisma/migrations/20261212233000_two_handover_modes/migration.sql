-- Story 07-08: two handover modes only, the shop delivers itself (owner, 12/12/2026). A buyer sees
-- « Livraison » or « Retrait à la boutique »; who carries the parcel is the shop's business.
--   1. orders in SELLER_PARTNER_DELIVERY become SELLER_DELIVERY (fee, zone label, delay, address unchanged);
--   2. the order's carrier columns go, and the handover CHECK no longer names them;
--   3. HandoverMode keeps CUSTOMER_PICKUP and SELLER_DELIVERY;
--   4. the zone's carrier columns go, then the DeliveryCarrier type.
-- Lossy on purpose: which zones and orders were « partner » is not kept (see the rollback file).

DO $$
BEGIN
  RAISE NOTICE 'two_handover_modes: % partner zone(s) and % partner order(s) rewritten',
    (SELECT count(*) FROM "DeliveryZone" WHERE "carrier" = 'PARTNER'),
    (SELECT count(*) FROM "Order" WHERE "mode" = 'SELLER_PARTNER_DELIVERY');
END $$;

-- 1.
UPDATE "Order" SET "mode" = 'SELLER_DELIVERY' WHERE "mode" = 'SELLER_PARTNER_DELIVERY';

-- 2.
ALTER TABLE "Order" DROP CONSTRAINT "Order_handover_snapshot";
ALTER TABLE "Order" DROP COLUMN "carrier",
  DROP COLUMN "carrierName";

-- 3.
ALTER TYPE "HandoverMode" RENAME TO "HandoverMode_old";
CREATE TYPE "HandoverMode" AS ENUM ('CUSTOMER_PICKUP', 'SELLER_DELIVERY');
ALTER TABLE "Order" ALTER COLUMN "mode" TYPE "HandoverMode" USING "mode"::text::"HandoverMode";
DROP TYPE "HandoverMode_old";

ALTER TABLE "Order" ADD CONSTRAINT "Order_handover_snapshot"
  CHECK ("termsAcceptedAt" IS NULL OR (
    "recipientName" IS NOT NULL AND "recipientPhone" IS NOT NULL AND
    CASE WHEN "mode" = 'CUSTOMER_PICKUP' THEN "pickupAddress" IS NOT NULL AND "pickupSlot" IS NOT NULL
         ELSE "zoneLabel" IS NOT NULL AND "district" IS NOT NULL AND "addressLine" IS NOT NULL END)) NOT VALID;
ALTER TABLE "Order" VALIDATE CONSTRAINT "Order_handover_snapshot";

-- 4.
ALTER TABLE "DeliveryZone" DROP CONSTRAINT "DeliveryZone_carrierName_length";
ALTER TABLE "DeliveryZone" DROP COLUMN "carrier",
  DROP COLUMN "carrierName";
DROP TYPE "DeliveryCarrier";
