-- Story 09-03 (« Code perdu, refusé ou bloqué »): the reader may ask a new code (the generation
-- rises, at most 3 times per order), the lock escalates (the 3rd lock of one generation blocks the
-- code until the reader renews it), and the owner may confirm a handover by hand. Every attempt
-- now names the generation it was typed against, so a renewal starts with no wrong code.
-- Existing rows: no renewal, no lock, handed over by a shop, attempts of generation 1 (the only one
-- 09-01 issued). Idempotent, like 09-01's migration.

ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "handoverCodeRenewals" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "handoverCodeLocks" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "handedOverByAdmin" BOOLEAN NOT NULL DEFAULT false;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Order_handoverCodeRenewals_range') THEN
    ALTER TABLE "Order" ADD CONSTRAINT "Order_handoverCodeRenewals_range" CHECK ("handoverCodeRenewals" BETWEEN 0 AND 3);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Order_handoverCodeLocks_non_negative') THEN
    ALTER TABLE "Order" ADD CONSTRAINT "Order_handoverCodeLocks_non_negative" CHECK ("handoverCodeLocks" >= 0);
  END IF;
END $$;

ALTER TABLE "HandoverCodeAttempt" ADD COLUMN IF NOT EXISTS "generation" INTEGER NOT NULL DEFAULT 1;
DROP INDEX IF EXISTS "HandoverCodeAttempt_orderId_createdAt_idx";
CREATE INDEX IF NOT EXISTS "HandoverCodeAttempt_orderId_generation_createdAt_idx" ON "HandoverCodeAttempt"("orderId", "generation", "createdAt");
