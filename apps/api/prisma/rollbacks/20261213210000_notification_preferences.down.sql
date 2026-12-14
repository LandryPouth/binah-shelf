-- Reverse of migrations/20261213210000_notification_preferences (story 11-03). Not run by Prisma.
-- Runbook, on a database where the merge of 11-03 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261213210000_notification_preferences.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Lossy, and said so: every consent and switch is dropped, so after a redeploy every reader must
-- say yes again. Beware the reverted window: the code of 11-01/11-02 sends to any verified number,
-- consent or not, so pause the sweep (or keep the window short). Rows SKIPPED ·
-- NO_CONSENT or KIND_OFF become SKIPPED · NO_VERIFIED_NUMBER.

DROP TABLE "NotificationConsent";
DROP TABLE "NotificationPreference";
DROP TYPE "NotificationPreferenceKind";

ALTER TABLE "Notification" DROP CONSTRAINT "Notification_reason_with_status";
UPDATE "Notification" SET "skipReason" = 'NO_VERIFIED_NUMBER' WHERE "skipReason"::text IN ('NO_CONSENT', 'KIND_OFF');

-- Postgres cannot drop an enum value: the type is made again without them.
ALTER TYPE "NotificationSkipReason" RENAME TO "NotificationSkipReason_old";
CREATE TYPE "NotificationSkipReason" AS ENUM ('NO_VERIFIED_NUMBER', 'NOT_CONFIGURED', 'REF_GONE', 'PROVIDER_ERROR', 'TOO_MANY_ATTEMPTS', 'OPTED_OUT');
ALTER TABLE "Notification" ALTER COLUMN "skipReason" TYPE "NotificationSkipReason" USING "skipReason"::text::"NotificationSkipReason";
DROP TYPE "NotificationSkipReason_old";

-- The CHECK of story 11-02, as it was.
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_reason_with_status" CHECK (
  ("status"::text IN ('QUEUED', 'SENDING', 'SENT', 'DELIVERED', 'READ') AND "skipReason" IS NULL)
  OR ("status"::text = 'SKIPPED' AND "skipReason" IS NOT NULL AND "skipReason"::text IN ('NO_VERIFIED_NUMBER', 'NOT_CONFIGURED', 'REF_GONE', 'OPTED_OUT'))
  OR ("status"::text = 'FAILED' AND "skipReason" IS NOT NULL AND "skipReason"::text IN ('PROVIDER_ERROR', 'TOO_MANY_ATTEMPTS'))
);

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261213210000_notification_preferences';
