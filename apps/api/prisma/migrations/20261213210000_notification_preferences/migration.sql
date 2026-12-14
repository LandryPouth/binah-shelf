-- Story 11-03: « Ce qu'on vous envoie ». The reader's consent (per number) and one switch per kind;
-- a send without consent for the current number, or with its kind off, is SKIPPED.

ALTER TYPE "NotificationSkipReason" ADD VALUE IF NOT EXISTS 'NO_CONSENT';
ALTER TYPE "NotificationSkipReason" ADD VALUE IF NOT EXISTS 'KIND_OFF';

CREATE TYPE "NotificationPreferenceKind" AS ENUM ('ORDER_TRACKING', 'SHELF_PRICE_DROP', 'SHELF_BACK_IN_STOCK', 'REQUEST_ANSWERED');

CREATE TABLE "NotificationPreference" (
    "userId" UUID NOT NULL,
    "kind" "NotificationPreferenceKind" NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationPreference_pkey" PRIMARY KEY ("userId","kind")
);

CREATE TABLE "NotificationConsent" (
    "userId" UUID NOT NULL,
    "phoneE164" TEXT NOT NULL CONSTRAINT "NotificationConsent_phone_e164" CHECK ("phoneE164" ~ '^\+237[26][0-9]{8}$'),
    "consentedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationConsent_pkey" PRIMARY KEY ("userId")
);

-- Each verification ends the other accounts' yes for its number (review 11-03 round 2): found by number.
CREATE INDEX "NotificationConsent_phoneE164_idx" ON "NotificationConsent"("phoneE164");

ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "NotificationConsent" ADD CONSTRAINT "NotificationConsent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The two new reasons are SKIPPED reasons (the values are new in this transaction: compared as text).
ALTER TABLE "Notification" DROP CONSTRAINT "Notification_reason_with_status";
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_reason_with_status" CHECK (
  ("status"::text IN ('QUEUED', 'SENDING', 'SENT', 'DELIVERED', 'READ') AND "skipReason" IS NULL)
  OR ("status"::text = 'SKIPPED' AND "skipReason" IS NOT NULL AND "skipReason"::text IN ('NO_VERIFIED_NUMBER', 'NOT_CONFIGURED', 'REF_GONE', 'OPTED_OUT', 'NO_CONSENT', 'KIND_OFF'))
  OR ("status"::text = 'FAILED' AND "skipReason" IS NOT NULL AND "skipReason"::text IN ('PROVIDER_ERROR', 'TOO_MANY_ATTEMPTS'))
);
