-- Reverse of migrations/20261213170000_book_requests_and_notifications (story 11-01). Not run by Prisma.
-- Runbook, on a database where the merge of 11-01 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261213170000_book_requests_and_notifications.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Lossy, and said so: every request, answer and outbox row is dropped; nothing else references them.

DROP TABLE "Notification";
DROP TABLE "RequestAnswer";
DROP TABLE "BookRequest";
DROP TYPE "NotificationSkipReason";
DROP TYPE "NotificationStatus";
DROP TYPE "NotificationChannel";
DROP TYPE "NotificationKind";
DROP TYPE "BookRequestStatus";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261213170000_book_requests_and_notifications';
