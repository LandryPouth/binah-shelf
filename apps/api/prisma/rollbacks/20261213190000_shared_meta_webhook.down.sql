-- Reverse of migrations/20261213190000_shared_meta_webhook (story 11-02). Not run by Prisma.
-- Runbook, on a database where the merge of 11-02 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261213190000_shared_meta_webhook.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row.
-- Before it, keep the opt-outs (a later redeploy must not message people who said STOP):
--   psql "$DATABASE_URL" -c "\copy (SELECT \"phoneE164\", \"at\" FROM \"WhatsAppOptOut\" WHERE \"optedOut\") TO 'whatsapp-opt-outs.csv' CSV HEADER"
-- and load them back after the redeploy through a temporary table, so rows written since the
-- redeploy (a STOP or START that arrived meanwhile) win over the copy instead of stopping the load:
--   CREATE TEMP TABLE opt_outs ("phoneE164" text, "at" timestamp(3));
--   \copy opt_outs FROM 'whatsapp-opt-outs.csv' CSV HEADER
--   INSERT INTO "WhatsAppOptOut" ("phoneE164", "at") SELECT "phoneE164", "at" FROM opt_outs ON CONFLICT DO NOTHING;
-- While the merge is reverted, the epic-03 webhook answers 200 to inbound messages and drops
-- them: a « STOP » sent in that window is lost (Meta does not retry a 200). Keep the window
-- short, and tell support to apply any STOP reported meanwhile by hand.
-- Lossy, and said so: opt-outs are dropped (kept only by the copy above); DELIVERED and
-- READ rows go back to SENT; OPTED_OUT rows become SKIPPED · NO_VERIFIED_NUMBER; failed codes go.

DROP INDEX "WhatsAppEvent_inbound_wamid_key";
ALTER TABLE "WhatsAppEvent" DROP CONSTRAINT "WhatsAppEvent_text_length_inbound";
ALTER TABLE "WhatsAppEvent" DROP COLUMN "textLength";
DROP TABLE "WhatsAppOptOut";

ALTER TABLE "Notification" DROP CONSTRAINT "Notification_failed_code_when_failed";
ALTER TABLE "Notification" DROP CONSTRAINT "Notification_reason_with_status";
ALTER TABLE "Notification" DROP CONSTRAINT "Notification_sent_at_with_status";
UPDATE "Notification" SET "status" = 'SENT' WHERE "status"::text IN ('DELIVERED', 'READ');
UPDATE "Notification" SET "sentAt" = NULL WHERE "status"::text = 'FAILED';
UPDATE "Notification" SET "skipReason" = 'NO_VERIFIED_NUMBER' WHERE "skipReason"::text = 'OPTED_OUT';
ALTER TABLE "Notification" DROP COLUMN "failedCode";

-- Postgres cannot drop an enum value: the types are made again without them (the last CHECK on
-- the status goes first, and comes back as 11-01 wrote it).
ALTER TABLE "Notification" DROP CONSTRAINT "Notification_claimed_when_sending";
ALTER TABLE "Notification" ALTER COLUMN "status" DROP DEFAULT;
ALTER TYPE "NotificationStatus" RENAME TO "NotificationStatus_old";
CREATE TYPE "NotificationStatus" AS ENUM ('QUEUED', 'SENDING', 'SENT', 'SKIPPED', 'FAILED');
ALTER TABLE "Notification" ALTER COLUMN "status" TYPE "NotificationStatus" USING "status"::text::"NotificationStatus";
ALTER TABLE "Notification" ALTER COLUMN "status" SET DEFAULT 'QUEUED';
DROP TYPE "NotificationStatus_old";
ALTER TYPE "NotificationSkipReason" RENAME TO "NotificationSkipReason_old";
CREATE TYPE "NotificationSkipReason" AS ENUM ('NO_VERIFIED_NUMBER', 'NOT_CONFIGURED', 'REF_GONE', 'PROVIDER_ERROR', 'TOO_MANY_ATTEMPTS');
ALTER TABLE "Notification" ALTER COLUMN "skipReason" TYPE "NotificationSkipReason" USING "skipReason"::text::"NotificationSkipReason";
DROP TYPE "NotificationSkipReason_old";

-- The CHECKs of story 11-01, as they were.
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_claimed_when_sending" CHECK ("status" <> 'SENDING' OR "claimedAt" IS NOT NULL);
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_sent_at_with_status" CHECK (("status" = 'SENT') = ("sentAt" IS NOT NULL));
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_reason_with_status" CHECK (
  ("status" IN ('QUEUED', 'SENDING', 'SENT') AND "skipReason" IS NULL)
  OR ("status" = 'SKIPPED' AND "skipReason" IS NOT NULL AND "skipReason" IN ('NO_VERIFIED_NUMBER', 'NOT_CONFIGURED', 'REF_GONE'))
  OR ("status" = 'FAILED' AND "skipReason" IS NOT NULL AND "skipReason" IN ('PROVIDER_ERROR', 'TOO_MANY_ATTEMPTS'))
);

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261213190000_shared_meta_webhook';
