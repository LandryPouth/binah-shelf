-- Story 11-02: Meta's statuses on the outbox, the « STOP » opt-out, the inbound replay key.
-- The new enum values are not usable in this transaction, so the CHECKs compare text.

ALTER TYPE "NotificationStatus" ADD VALUE 'DELIVERED';
ALTER TYPE "NotificationStatus" ADD VALUE 'READ';
ALTER TYPE "NotificationSkipReason" ADD VALUE 'OPTED_OUT';

ALTER TABLE "Notification" ADD COLUMN "failedCode" INTEGER;

ALTER TABLE "Notification" DROP CONSTRAINT "Notification_sent_at_with_status";
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_sent_at_with_status" CHECK (
  ("status"::text IN ('SENT', 'DELIVERED', 'READ') AND "sentAt" IS NOT NULL)
  OR ("status"::text IN ('QUEUED', 'SENDING', 'SKIPPED') AND "sentAt" IS NULL)
  -- FAILED: before the send (no sentAt), or after it, from Meta's status (sentAt kept).
  OR "status"::text = 'FAILED'
);
ALTER TABLE "Notification" DROP CONSTRAINT "Notification_reason_with_status";
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_reason_with_status" CHECK (
  ("status"::text IN ('QUEUED', 'SENDING', 'SENT', 'DELIVERED', 'READ') AND "skipReason" IS NULL)
  OR ("status"::text = 'SKIPPED' AND "skipReason" IS NOT NULL AND "skipReason"::text IN ('NO_VERIFIED_NUMBER', 'NOT_CONFIGURED', 'REF_GONE', 'OPTED_OUT'))
  OR ("status"::text = 'FAILED' AND "skipReason" IS NOT NULL AND "skipReason"::text IN ('PROVIDER_ERROR', 'TOO_MANY_ATTEMPTS'))
);
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_failed_code_when_failed" CHECK (
  "failedCode" IS NULL OR ("status"::text = 'FAILED' AND "skipReason"::text = 'PROVIDER_ERROR')
);

-- One row per number: its last « STOP » (optedOut) or « START » (kept, so an older word that
-- Meta delivers late never overrides a newer one), at the time the person sent it.
CREATE TABLE "WhatsAppOptOut" (
    "phoneE164" TEXT NOT NULL,
    "optedOut" BOOLEAN NOT NULL DEFAULT true,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WhatsAppOptOut_pkey" PRIMARY KEY ("phoneE164"),
    CONSTRAINT "WhatsAppOptOut_phone_e164" CHECK ("phoneE164" ~ '^\+[1-9][0-9]{5,14}$')
);

-- An inbound text keeps only its length (never the text).
ALTER TABLE "WhatsAppEvent" ADD COLUMN "textLength" INTEGER;
ALTER TABLE "WhatsAppEvent" ADD CONSTRAINT "WhatsAppEvent_text_length_inbound" CHECK (
  "textLength" IS NULL OR ("status" = 'inbound' AND "textLength" >= 0)
);

-- The replay guard of inbound messages: one row per message id.
CREATE UNIQUE INDEX "WhatsAppEvent_inbound_wamid_key" ON "WhatsAppEvent"("wamid") WHERE "status" = 'inbound';
