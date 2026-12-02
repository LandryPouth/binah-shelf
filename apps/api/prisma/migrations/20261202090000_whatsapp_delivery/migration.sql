-- Story 03-06: what Meta's signed webhook says about a sent code, and the replay guard.

CREATE TYPE "PhoneDeliveryStatus" AS ENUM ('SENT', 'DELIVERED', 'READ', 'FAILED');
CREATE TYPE "PhoneDeliveryFailure" AS ENUM ('NOT_ON_WHATSAPP', 'UNDELIVERABLE', 'OTHER');

ALTER TABLE "PhoneVerification" ADD COLUMN "deliveryStatus" "PhoneDeliveryStatus",
ADD COLUMN "deliveryError" "PhoneDeliveryFailure",
ADD COLUMN "deliveryUpdatedAt" TIMESTAMP(3),
-- A reason only with FAILED.
ADD CONSTRAINT "PhoneVerification_delivery_error" CHECK ("deliveryError" IS NULL OR "deliveryStatus" = 'FAILED'),
-- A delivery status only for a message the provider accepted.
ADD CONSTRAINT "PhoneVerification_delivery_sent" CHECK ("deliveryStatus" IS NULL OR "sentAt" IS NOT NULL);

-- Codes already sent before this migration: accepted by Meta, nothing heard since.
UPDATE "PhoneVerification" SET "deliveryStatus" = 'SENT' WHERE "sentAt" IS NOT NULL;

-- No personal data: Meta's message id, its status word and time, and what was done with it.
CREATE TABLE "WhatsAppEvent" (
    "id" UUID NOT NULL,
    "wamid" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "metaTimestamp" TIMESTAMP(3) NOT NULL,
    "outcome" TEXT NOT NULL CONSTRAINT "WhatsAppEvent_outcome" CHECK ("outcome" IN ('APPLIED', 'NOT_FORWARD', 'UNKNOWN', 'STALE', 'FUTURE', 'IGNORED')),
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WhatsAppEvent_pkey" PRIMARY KEY ("id")
);

-- The replay guard: the same event delivered twice is one row.
CREATE UNIQUE INDEX "WhatsAppEvent_wamid_status_metaTimestamp_key" ON "WhatsAppEvent"("wamid", "status", "metaTimestamp");
-- The daily cleanup.
CREATE INDEX "WhatsAppEvent_receivedAt_idx" ON "WhatsAppEvent"("receivedAt");
