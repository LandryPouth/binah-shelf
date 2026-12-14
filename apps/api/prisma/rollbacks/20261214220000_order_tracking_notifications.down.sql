-- Reverse of migrations/20261214220000_order_tracking_notifications (story 09-02). Not run by Prisma.
-- Runbook, when the merge of 09-02 is reverted: run it right BEFORE the reverted code starts, as
-- the reverted release's pre-deploy step (Render's pre-deploy command), never after it is up:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261214220000_order_tracking_notifications.down.sql
-- Why that order: the reverted code's Prisma client does not know the `ORDER_*` notification
-- kinds, so any such outbox row left makes its reads fail (the outbox sweep, every minute) until
-- the rows are gone. Run before, the 09-02 code still serving the switch-over may queue a message
-- the script then misses for those seconds: run it again once the reverted code is up if so.
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Lossy, and said so: the order tracking outbox rows go (messages sent stay sent). Orders and
-- their timestamps are unchanged: the timeline reads columns that already existed.
-- The three labels stay in "NotificationKind": Postgres cannot drop an enum value, and rebuilding
-- the type from a fixed list would drop the kinds later stories add. Nothing uses them once the
-- rows are gone; the migration adds them `IF NOT EXISTS`, so it applies again.

DELETE FROM "Notification" WHERE "kind" IN ('ORDER_ACCEPTED', 'ORDER_READY', 'ORDER_HANDED_OVER');
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261214220000_order_tracking_notifications';
