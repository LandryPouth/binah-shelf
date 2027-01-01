-- Reverse of migrations/20270101110100_refund_notifications (story 08-07). Not run by Prisma.
-- Runbook, when the merge of 08-07 is reverted: run it right BEFORE the reverted code starts (then
-- 20270101110000_refunds.down.sql):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/rollbacks/20270101110100_refund_notifications.down.sql
-- The reverted code does not know `REFUND_SENT`: a row left makes the outbox sweep fail.
-- The label stays in its enum (Postgres cannot drop one) and the migration adds it `IF NOT EXISTS`.
DO $$
BEGIN
  DELETE FROM "Notification" WHERE "kind" = 'REFUND_SENT';
  DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20270101110100_refund_notifications';
END
$$;
