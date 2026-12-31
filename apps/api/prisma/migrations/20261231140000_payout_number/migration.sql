-- Story 08-05: a shop's verified Mobile Money payout number (gap G14), and the `context` of a code
-- asked for something else than the account's own phone. A new table, two enums and one nullable
-- column: `prisma/rollbacks/20261231140000_payout_number.down.sql` drops them.

-- CreateEnum
CREATE TYPE "PayoutNumberStatus" AS ENUM ('CODE_SENT', 'HOLDER_PENDING', 'AWAITING_SHOP', 'NEEDS_OWNER', 'SCHEDULED', 'ACTIVE', 'REPLACED', 'CANCELLED', 'REFUSED');

-- CreateEnum
CREATE TYPE "PayoutNumberReview" AS ENUM ('SHOP_REJECTED', 'NAME_MISMATCH', 'REFUSED_BEFORE');

-- AlterTable
ALTER TABLE "PhoneVerification" ADD COLUMN     "context" TEXT;

-- CreateTable
CREATE TABLE "PayoutNumber" (
    "id" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "operator" "PaymentOperator" NOT NULL,
    "msisdn" TEXT NOT NULL,
    "status" "PayoutNumberStatus" NOT NULL DEFAULT 'CODE_SENT',
    "codeVerifiedAt" TIMESTAMP(3),
    "holderName" TEXT,
    "holderCheckedAt" TIMESTAMP(3),
    "nextHolderCheckAt" TIMESTAMP(3),
    "confirmedByShopAt" TIMESTAMP(3),
    "reviewReason" "PayoutNumberReview",
    "confirmedAt" TIMESTAMP(3),
    "change" BOOLEAN NOT NULL DEFAULT false,
    "replacesId" UUID,
    "activeFrom" TIMESTAMP(3),
    "replacedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "decidedAt" TIMESTAMP(3),
    "decidedById" UUID,
    "decisionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayoutNumber_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PayoutNumber_storeId_createdAt_idx" ON "PayoutNumber"("storeId", "createdAt");

-- CreateIndex
CREATE INDEX "PayoutNumber_status_nextHolderCheckAt_idx" ON "PayoutNumber"("status", "nextHolderCheckAt");

-- CreateIndex
CREATE UNIQUE INDEX "PayoutNumber_one_active" ON "PayoutNumber"("storeId") WHERE ("status" = 'ACTIVE');

-- CreateIndex
CREATE UNIQUE INDEX "PayoutNumber_one_in_progress" ON "PayoutNumber"("storeId") WHERE ("status" IN ('CODE_SENT', 'HOLDER_PENDING', 'AWAITING_SHOP', 'NEEDS_OWNER', 'SCHEDULED'));

-- CreateIndex
CREATE UNIQUE INDEX "PayoutNumber_one_first" ON "PayoutNumber"("storeId") WHERE (NOT "change" AND "activeFrom" IS NOT NULL);

-- AddForeignKey
ALTER TABLE "PayoutNumber" ADD CONSTRAINT "PayoutNumber_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayoutNumber" ADD CONSTRAINT "PayoutNumber_replacesId_fkey" FOREIGN KEY ("replacesId") REFERENCES "PayoutNumber"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayoutNumber" ADD CONSTRAINT "PayoutNumber_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Checks the schema cannot say: the database's own guard of the money path.
ALTER TABLE "PayoutNumber" ADD CONSTRAINT "PayoutNumber_msisdn_shape" CHECK ("msisdn" ~ '^(6[0-9]{8}|[*]{7}[0-9]{2})$');
-- Past the code step, the code was proven; past the check, the holder was read.
ALTER TABLE "PayoutNumber" ADD CONSTRAINT "PayoutNumber_code_before_holder" CHECK ("status" NOT IN ('HOLDER_PENDING', 'AWAITING_SHOP', 'NEEDS_OWNER') OR "codeVerifiedAt" IS NOT NULL);
ALTER TABLE "PayoutNumber" ADD CONSTRAINT "PayoutNumber_holder_read" CHECK ("status" NOT IN ('AWAITING_SHOP', 'NEEDS_OWNER') OR "holderCheckedAt" IS NOT NULL);
-- No payable number without its code, its holder check, a confirmation and its date.
ALTER TABLE "PayoutNumber" ADD CONSTRAINT "PayoutNumber_payable_only_verified" CHECK ("status" NOT IN ('SCHEDULED', 'ACTIVE', 'REPLACED') OR ("codeVerifiedAt" IS NOT NULL AND "holderCheckedAt" IS NOT NULL AND "confirmedAt" IS NOT NULL AND "activeFrom" IS NOT NULL));
ALTER TABLE "PayoutNumber" ADD CONSTRAINT "PayoutNumber_confirmed_by_someone" CHECK ("confirmedAt" IS NULL OR "confirmedByShopAt" IS NOT NULL OR "decidedAt" IS NOT NULL);
-- Rule A7: a change waits 72 hours.
ALTER TABLE "PayoutNumber" ADD CONSTRAINT "PayoutNumber_change_protected" CHECK (NOT "change" OR "activeFrom" IS NULL OR ("confirmedAt" IS NOT NULL AND "activeFrom" >= "confirmedAt" + INTERVAL '72 hours'));
