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
    CONSTRAINT "PhoneVerification_pkey" PRIMARY KEY ("id"),
    -- Verified only by spending the code.
    CONSTRAINT "PhoneVerification_verified_consumed" CHECK ("verifiedAt" IS NULL OR "consumedAt" IS NOT NULL)
);

CREATE UNIQUE INDEX "PhoneVerification_providerMessageId_key" ON "PhoneVerification"("providerMessageId");
CREATE INDEX "PhoneVerification_userId_createdAt_idx" ON "PhoneVerification"("userId", "createdAt");
CREATE INDEX "PhoneVerification_phoneE164_verifiedAt_idx" ON "PhoneVerification"("phoneE164", "verifiedAt");

ALTER TABLE "PhoneVerification" ADD CONSTRAINT "PhoneVerification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
