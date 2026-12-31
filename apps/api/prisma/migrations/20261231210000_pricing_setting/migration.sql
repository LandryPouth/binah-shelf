-- Story 08-12: the rates of « Frais de service » the owner sets in the guichet, one row per change,
-- never updated nor deleted. The current rates are the row with the highest "position"; with no row,
-- the env values of story 08-03: nothing is seeded. Orders are not touched: each keeps its own.

CREATE TABLE "PricingSetting" (
  "id" UUID NOT NULL,
  "position" INTEGER NOT NULL,
  "commissionRateBps" INTEGER NOT NULL,
  "providerFeeBps" INTEGER NOT NULL,
  "buyerShareBps" INTEGER NOT NULL,
  "reason" TEXT NOT NULL,
  "createdById" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "PricingSetting_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PricingSetting_position_key" ON "PricingSetting"("position");

-- The bounds and steps of the API (and of the env of story 08-03), in basis points.
ALTER TABLE "PricingSetting" ADD CONSTRAINT "PricingSetting_position_check" CHECK ("position" >= 1);
ALTER TABLE "PricingSetting" ADD CONSTRAINT "PricingSetting_commissionRateBps_check" CHECK ("commissionRateBps" BETWEEN 0 AND 3000 AND "commissionRateBps" % 50 = 0);
ALTER TABLE "PricingSetting" ADD CONSTRAINT "PricingSetting_providerFeeBps_check" CHECK ("providerFeeBps" BETWEEN 0 AND 1500 AND "providerFeeBps" % 10 = 0);
ALTER TABLE "PricingSetting" ADD CONSTRAINT "PricingSetting_buyerShareBps_check" CHECK ("buyerShareBps" BETWEEN 0 AND 10000 AND "buyerShareBps" % 500 = 0);
ALTER TABLE "PricingSetting" ADD CONSTRAINT "PricingSetting_reason_check" CHECK (char_length("reason") BETWEEN 10 AND 300);
