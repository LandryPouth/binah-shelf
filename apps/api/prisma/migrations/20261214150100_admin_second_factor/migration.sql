-- Story 10-07: the guichet asks an ADMIN for a second factor (an authenticator app's TOTP code).
-- Owned by `identity`. New tables and a nullable column: nothing to backfill, every session
-- starts without the second factor. Idempotent (renamed from 20261214150000 so it sorts apart from
-- 10-04's `20261214150000_listing_removed`): a second run changes nothing.

-- When this session last proved the second factor; valid 12 hours, never beyond the session.
ALTER TABLE "Session" ADD COLUMN IF NOT EXISTS "secondFactorAt" TIMESTAMP(3);

-- One authenticator per account. The TOTP secret is sealed with AES-256-GCM (SECOND_FACTOR_KEY);
-- `confirmedAt` is null while the setup waits for its first code.
CREATE TABLE IF NOT EXISTS "SecondFactor" (
    "userId" UUID NOT NULL,
    "secretCiphertext" BYTEA NOT NULL,
    "secretIv" BYTEA NOT NULL,
    "confirmedAt" TIMESTAMP(3),
    -- The last 30-second step accepted: a code of that step or an earlier one is refused.
    "lastUsedStep" BIGINT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SecondFactor_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "SecondFactor_iv_length" CHECK (octet_length("secretIv") = 12)
);

-- Single-use recovery codes, stored as peppered SHA-256 hashes only.
CREATE TABLE IF NOT EXISTS "RecoveryCode" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "codeHash" TEXT NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecoveryCode_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "RecoveryCode_codeHash_key" ON "RecoveryCode"("codeHash");
CREATE INDEX IF NOT EXISTS "RecoveryCode_userId_idx" ON "RecoveryCode"("userId");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SecondFactor_userId_fkey') THEN
    ALTER TABLE "SecondFactor" ADD CONSTRAINT "SecondFactor_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'RecoveryCode_userId_fkey') THEN
    ALTER TABLE "RecoveryCode" ADD CONSTRAINT "RecoveryCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
