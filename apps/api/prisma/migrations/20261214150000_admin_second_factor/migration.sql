-- Story 10-07: the guichet asks an ADMIN for a second factor (an authenticator app's TOTP code).
-- Owned by `identity`. New tables and a nullable column: nothing to backfill, every session
-- starts without the second factor.

-- When this session last proved the second factor; valid 12 hours, never beyond the session.
ALTER TABLE "Session" ADD COLUMN "secondFactorAt" TIMESTAMP(3);

-- One authenticator per account. The TOTP secret is sealed with AES-256-GCM (SECOND_FACTOR_KEY);
-- `confirmedAt` is null while the setup waits for its first code.
CREATE TABLE "SecondFactor" (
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
CREATE TABLE "RecoveryCode" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "codeHash" TEXT NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecoveryCode_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RecoveryCode_codeHash_key" ON "RecoveryCode"("codeHash");
CREATE INDEX "RecoveryCode_userId_idx" ON "RecoveryCode"("userId");

ALTER TABLE "SecondFactor" ADD CONSTRAINT "SecondFactor_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RecoveryCode" ADD CONSTRAINT "RecoveryCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
