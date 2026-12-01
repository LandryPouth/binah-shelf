-- Story 03-02: the shop's number verified by a 6-digit code sent on WhatsApp.
-- Only the code's peppered hash is stored (HMAC-SHA-256, 64 hex characters).
CREATE TABLE "PhoneVerification" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "phoneE164" TEXT NOT NULL CONSTRAINT "PhoneVerification_phone_e164" CHECK ("phoneE164" ~ '^\+237[26][0-9]{8}$'),
    "codeHash" TEXT NOT NULL CONSTRAINT "PhoneVerification_code_hash" CHECK ("codeHash" ~ '^[0-9a-f]{64}$'),
    "providerMessageId" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0 CONSTRAINT "PhoneVerification_attempts" CHECK ("attempts" BETWEEN 0 AND 3),
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verifiedAt" TIMESTAMP(3),
    -- The provider accepted the message: only a sent code can be typed.
    "sentAt" TIMESTAMP(3),
    -- Why the send failed (a PhoneDeliveryCode); never with sentAt.
    "failure" TEXT CONSTRAINT "PhoneVerification_failure" CHECK ("failure" IN ('NOT_ON_WHATSAPP', 'INVALID_NUMBER', 'PROVIDER_UNAVAILABLE', 'PROVIDER_REFUSED', 'PROVIDER_TIMEOUT')),
    CONSTRAINT "PhoneVerification_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PhoneVerification_sent_or_failed" CHECK ("sentAt" IS NULL OR "failure" IS NULL),
    -- Verified only by spending the code.
    CONSTRAINT "PhoneVerification_verified_consumed" CHECK ("verifiedAt" IS NULL OR "consumedAt" IS NOT NULL)
);

CREATE UNIQUE INDEX "PhoneVerification_providerMessageId_key" ON "PhoneVerification"("providerMessageId");
CREATE INDEX "PhoneVerification_userId_createdAt_idx" ON "PhoneVerification"("userId", "createdAt");
-- The 5-an-hour cap per number, every account together.
CREATE INDEX "PhoneVerification_phoneE164_createdAt_idx" ON "PhoneVerification"("phoneE164", "createdAt");

ALTER TABLE "PhoneVerification" ADD CONSTRAINT "PhoneVerification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- One approved shop per number: the last word when two applications with one number are approved.
CREATE UNIQUE INDEX "Store_phone_approved_key" ON "Store"("phone") WHERE ("status" = 'APPROVED');
