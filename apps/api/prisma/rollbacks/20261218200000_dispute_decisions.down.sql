-- Reverse of migrations/20261218200000_dispute_decisions (story 09-05). Not run by Prisma.
-- Runbook, when the merge of 09-05 is reverted: after 20261218200100_dispute_decided_kinds.down.sql,
-- once the reverted code is up (it never reads these columns):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261218200000_dispute_decisions.down.sql
-- Lossy, and said so: the owner's reason, date, author and side go (the journal's DISPUTE_DECIDED lines
-- keep the reason and the before/after). Decided disputes stay DECIDED with their outcome, which 09-04's
-- code reads as closed (and as closing the order to new disputes).
-- Applied again, the migration gives such a row back a whole decision (against no one, the reason
-- pointing to the journal), so the CHECK holds every row and its later updates still work.

ALTER TABLE "Dispute" DROP CONSTRAINT IF EXISTS "Dispute_decision_reason_range";
ALTER TABLE "Dispute" DROP CONSTRAINT IF EXISTS "Dispute_decision_whole";
ALTER TABLE "Dispute" DROP CONSTRAINT IF EXISTS "Dispute_decidedById_fkey";
DROP INDEX IF EXISTS "Dispute_status_escalatedAt_idx";
ALTER TABLE "Dispute"
  DROP COLUMN IF EXISTS "decidedAt",
  DROP COLUMN IF EXISTS "decidedById",
  DROP COLUMN IF EXISTS "decisionReason",
  DROP COLUMN IF EXISTS "decidedAgainst";
DROP TYPE IF EXISTS "DisputeDecidedAgainst";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261218200000_dispute_decisions';
