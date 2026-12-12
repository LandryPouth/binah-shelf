-- Story 07-06 (« Vos colis »): the payment's facts on the order, written once by `markPaid`
-- (orders/public): when it was paid, the seller's answer deadline, the commission rate copied then
-- (rule A2), and when the seller accepted it. Orders before payment have none of them.

ALTER TABLE "Order"
ADD COLUMN "paidAt" TIMESTAMP(3),
ADD COLUMN "acceptBy" TIMESTAMP(3),
ADD COLUMN "acceptedAt" TIMESTAMP(3),
ADD COLUMN "commissionRateBps" INTEGER;

-- A rate in basis points: 0 to 10 000 (100 %).
ALTER TABLE "Order" ADD CONSTRAINT "Order_commissionRateBps_range"
  CHECK ("commissionRateBps" IS NULL OR ("commissionRateBps" >= 0 AND "commissionRateBps" <= 10000));
