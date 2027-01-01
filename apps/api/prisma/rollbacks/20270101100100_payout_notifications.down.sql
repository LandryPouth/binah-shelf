-- Reverse of migrations/20270101100100_payout_notifications (story 08-06). Not run by Prisma.
-- Runbook, when the merge of 08-06 is reverted: run it right BEFORE the reverted code starts (then
-- 20270101100000_payouts.down.sql):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/rollbacks/20270101100100_payout_notifications.down.sql
-- The reverted code does not know these two kinds: a row left makes the outbox sweep fail.
-- The labels stay in their enum (Postgres cannot drop one) and the migration adds them `IF NOT EXISTS`.
DO $$
BEGIN
  DELETE FROM "Notification" WHERE "kind" IN ('PAYOUT_SENT', 'PAYOUT_NUMBER_REFUSED');
  DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20270101100100_payout_notifications';
END
$$;
