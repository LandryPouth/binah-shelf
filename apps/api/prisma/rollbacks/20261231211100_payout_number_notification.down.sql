-- Reverse of migrations/20261231211100_payout_number_notification (story 08-05). Not run by Prisma.
-- Runbook, when the merge of 08-05 is reverted: run it right BEFORE the reverted code starts (then
-- 20261231211000_payout_number.down.sql):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/rollbacks/20261231211100_payout_number_notification.down.sql
-- The reverted code does not know `PAYOUT_NUMBER_CHANGING`: a row left makes the outbox sweep fail.
-- The label stays in its enum (Postgres cannot drop one) and the migration adds it `IF NOT EXISTS`.
DO $$
BEGIN
  DELETE FROM "Notification" WHERE "kind" = 'PAYOUT_NUMBER_CHANGING';
  DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261231211100_payout_number_notification';
END
$$;
