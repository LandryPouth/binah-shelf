-- Story 08-03: « Frais de service ». Every order keeps, from its creation, the three rates and the
-- two fees of the reader and the shop (rule A2), NOT NULL without a default: a write that forgets one
-- fails. The old code cannot place an order on the new table: until the new API serves, its « Payer » fails.

ALTER TABLE "Order"
ADD COLUMN "providerFeeBps" INTEGER,
ADD COLUMN "buyerShareBps" INTEGER,
ADD COLUMN "buyerFeeXaf" INTEGER,
ADD COLUMN "shopFeeXaf" INTEGER;

-- The orders of before, whatever their status: the commission stays on the shop (the rate copied at
-- payment, or 10 % when none was), nothing on the reader. Neither their total nor the shop's share
-- moves, paid or not yet. In bigint: an int overflows from about 2 150 000 F of books at 10 %.
UPDATE "Order" SET
  "commissionRateBps" = COALESCE("commissionRateBps", 1000),
  "providerFeeBps" = 0,
  "buyerShareBps" = 0,
  "buyerFeeXaf" = 0,
  "shopFeeXaf" = (("booksXaf"::bigint * COALESCE("commissionRateBps", 1000) + 5000) / 10000)::int;

ALTER TABLE "Order"
ALTER COLUMN "commissionRateBps" SET NOT NULL,
ALTER COLUMN "providerFeeBps" SET NOT NULL,
ALTER COLUMN "buyerShareBps" SET NOT NULL,
ALTER COLUMN "buyerFeeXaf" SET NOT NULL,
ALTER COLUMN "shopFeeXaf" SET NOT NULL;

-- Every franc accounted for: the reader pays books + delivery + their fee; the shop's part of the fee
-- comes out of the books. Order_commissionRateBps_range stays 0–10 000 (the orders of before).
ALTER TABLE "Order" DROP CONSTRAINT "Order_amounts";
ALTER TABLE "Order" ADD CONSTRAINT "Order_amounts" CHECK (
  "booksXaf" >= 0 AND "deliveryFeeXaf" >= 0 AND "buyerFeeXaf" >= 0 AND "shopFeeXaf" >= 0 AND "totalXaf" >= 0
  AND "shopFeeXaf" <= "booksXaf" AND "totalXaf" = "booksXaf" + "deliveryFeeXaf" + "buyerFeeXaf"
);
ALTER TABLE "Order" ADD CONSTRAINT "Order_providerFeeBps_range" CHECK ("providerFeeBps" BETWEEN 0 AND 1500);
ALTER TABLE "Order" ADD CONSTRAINT "Order_buyerShareBps_range" CHECK ("buyerShareBps" BETWEEN 0 AND 10000);
