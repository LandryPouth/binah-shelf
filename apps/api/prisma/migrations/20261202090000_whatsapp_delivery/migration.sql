-- Story 03-06: what Meta's signed webhook says about a sent code, and the replay guard.
-- TEXT + CHECK, like the table's `failure` (03-02) and `WhatsAppEvent.outcome`.

ALTER TABLE "PhoneVerification" ADD COLUMN "deliveryStatus" TEXT,
ADD COLUMN "deliveryError" TEXT,
ADD COLUMN "deliveryUpdatedAt" TIMESTAMP(3),
ADD CONSTRAINT "PhoneVerification_delivery_status" CHECK ("deliveryStatus" IN ('SENT', 'DELIVERED', 'READ', 'FAILED')),
-- A reason only with FAILED.
ADD CONSTRAINT "PhoneVerification_delivery_error" CHECK (
    "deliveryError" IN ('NOT_ON_WHATSAPP', 'UNDELIVERABLE', 'OTHER') AND "deliveryStatus" = 'FAILED'
    OR "deliveryError" IS NULL
),
-- A delivery status only for a message the provider accepted.
ADD CONSTRAINT "PhoneVerification_delivery_sent" CHECK ("deliveryStatus" IS NULL OR "sentAt" IS NOT NULL);

-- Codes already sent before this migration: accepted by Meta, nothing heard since.
UPDATE "PhoneVerification" SET "deliveryStatus" = 'SENT' WHERE "sentAt" IS NOT NULL;

-- No personal data: Meta's message id, its status word, time and error code, and what was done.
CREATE TABLE "WhatsAppEvent" (
    "id" UUID NOT NULL,
    "wamid" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "metaTimestamp" TIMESTAMP(3) NOT NULL,
    "errorCode" INTEGER,
    "outcome" TEXT NOT NULL CONSTRAINT "WhatsAppEvent_outcome" CHECK ("outcome" IN ('APPLIED', 'NOT_FORWARD', 'UNKNOWN', 'STALE', 'FUTURE', 'IGNORED')),
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WhatsAppEvent_pkey" PRIMARY KEY ("id")
);

-- The replay guard: the same event delivered twice is one row.
CREATE UNIQUE INDEX "WhatsAppEvent_wamid_status_metaTimestamp_key" ON "WhatsAppEvent"("wamid", "status", "metaTimestamp");
-- The daily cleanup.
CREATE INDEX "WhatsAppEvent_receivedAt_idx" ON "WhatsAppEvent"("receivedAt");
