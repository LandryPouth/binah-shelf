-- Story 10-03: a suspended shop keeps its number. Without this, another shop could be approved
-- with it during the suspension, and reinstating would break the one-approved-shop-per-number rule.
DROP INDEX "Store_phone_approved_key";
CREATE UNIQUE INDEX "Store_phone_approved_key" ON "Store"("phone") WHERE ("status" IN ('APPROVED', 'SUSPENDED'));

-- Only a suspended shop has a suspension date, and every suspended shop has one.
ALTER TABLE "Store" ADD CONSTRAINT "Store_suspended_dated" CHECK (("status" = 'SUSPENDED') = ("suspendedAt" IS NOT NULL));
