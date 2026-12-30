-- Reverse of migrations/20261218200100_dispute_decided_kinds (story 09-05). Not run by Prisma.
-- Runbook, when the merge of 09-05 is reverted: run it right BEFORE the reverted code starts, as the
-- reverted release's pre-deploy step, never after it is up (then
-- 20261218200000_dispute_decisions.down.sql once that code is up):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261218200100_dispute_decided_kinds.down.sql
-- Why that order: the reverted code's Prisma client does not know `DECIDED` as a thread step nor
-- `DISPUTE_DECIDED` as an outbox kind, so any such row left makes its reads fail (the parties' dispute
-- pages, the outbox sweep every minute).
-- Lossy, and said so: the owner's decision steps leave the threads (the decision itself stays on the
-- dispute row: DECIDED, its outcome and refund lines), and the decision's outbox rows go (messages
-- sent stay sent). The two labels stay in their enums: Postgres cannot drop an enum value; nothing
-- uses them once the rows are gone, and the migration adds them `IF NOT EXISTS`, so it applies again.

DELETE FROM "DisputeMessage" WHERE "kind" = 'DECIDED';
DELETE FROM "Notification" WHERE "kind" = 'DISPUTE_DECIDED';
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261218200100_dispute_decided_kinds';
