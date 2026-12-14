-- Reverse of migrations/20261214230000_handover_code_recovery (story 09-03). Not run by Prisma.
-- Runbook, on a database where the merge of 09-03 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261214230000_handover_code_recovery.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row.
-- Lossy, and said so: the renewal and lock counts and the owner's mark go; an order handed over by
-- the owner stays HANDED_OVER (it reads as handed over by its author, the owner). A renewed order
-- keeps its generation (09-01 reads any generation); attempts lose theirs, so wrong codes of an old
-- generation count again in 09-01's 15-minute window for at most 15 minutes. The audit lines stay.

DROP INDEX IF EXISTS "HandoverCodeAttempt_orderId_generation_createdAt_idx";
CREATE INDEX IF NOT EXISTS "HandoverCodeAttempt_orderId_createdAt_idx" ON "HandoverCodeAttempt"("orderId", "createdAt");
ALTER TABLE "HandoverCodeAttempt" DROP COLUMN "generation";
ALTER TABLE "Order" DROP CONSTRAINT "Order_handoverCodeRenewals_range";
ALTER TABLE "Order" DROP CONSTRAINT "Order_handoverCodeLocks_non_negative";
ALTER TABLE "Order" DROP COLUMN "handoverCodeRenewals",
  DROP COLUMN "handoverCodeLocks",
  DROP COLUMN "handedOverByAdmin";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261214230000_handover_code_recovery';
