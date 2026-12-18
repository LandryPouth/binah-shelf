-- Reverse of migrations/20261218100100_dispute_notifications (story 09-04). Not run by Prisma.
-- Runbook, when the merge of 09-04 is reverted: run it right BEFORE the reverted code starts, as
-- the reverted release's pre-deploy step, never after it is up (then 20261218100000_disputes.down.sql
-- once that code is up):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261218100100_dispute_notifications.down.sql
-- Why that order: the reverted code's Prisma client does not know the `DISPUTE_*` notification
-- kinds, so any such outbox row left makes its reads fail (the outbox sweep, every minute).
-- Lossy, and said so: the dispute outbox rows go (messages sent stay sent).
-- The two labels stay in "NotificationKind": Postgres cannot drop an enum value; nothing uses them
-- once the rows are gone, and the migration adds them `IF NOT EXISTS`, so it applies again.

DELETE FROM "Notification" WHERE "kind" IN ('DISPUTE_OPENED', 'DISPUTE_ANSWERED');
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261218100100_dispute_notifications';
