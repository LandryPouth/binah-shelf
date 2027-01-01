-- Story 18-01: the reliability facts of readers and shops (epic 18). Two new tables, one column on
-- "Dispute" and one index on "Order"; no existing row changes. `prisma/rollbacks/20270102010000_reliability.down.sql`
-- undoes it.
SET lock_timeout = '5s';

-- CreateEnum
CREATE TYPE "ReliabilityParty" AS ENUM ('READER', 'SHOP');

-- CreateEnum
CREATE TYPE "ReliabilityFaultKind" AS ENUM ('DISPUTE_LOST', 'DISPUTE_BAD_FAITH', 'ACCEPT_DEADLINE_MISSED', 'LISTING_MISLEADING');

-- CreateEnum
CREATE TYPE "ReliabilityOrigin" AS ENUM ('DISPUTE', 'ORDER_DEADLINE', 'LISTING_REMOVAL');

-- AlterTable
ALTER TABLE "Dispute" ADD COLUMN "badFaith" BOOLEAN NOT NULL DEFAULT false;

-- Bad faith goes against a party: never with « sans suite », nor without a decision (a NULL side fails).
ALTER TABLE "Dispute"
  ADD CONSTRAINT "Dispute_bad_faith_side" CHECK (NOT "badFaith" OR COALESCE("decidedAgainst" IN ('SHOP', 'READER'), false));

-- CreateTable
CREATE TABLE "ReliabilityFact" (
    "orderId" UUID NOT NULL,
    "readerId" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "settledAt" TIMESTAMP(3),
    "forReader" BOOLEAN NOT NULL DEFAULT false,
    "forShop" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "ReliabilityFact_pkey" PRIMARY KEY ("orderId"),
    -- An order not yet settled counts for nobody.
    CONSTRAINT "ReliabilityFact_waiting" CHECK ("settledAt" IS NOT NULL OR (NOT "forReader" AND NOT "forShop"))
);

-- CreateTable
CREATE TABLE "ReliabilityFault" (
    "id" UUID NOT NULL,
    "party" "ReliabilityParty" NOT NULL,
    "userId" UUID,
    "storeId" UUID,
    "kind" "ReliabilityFaultKind" NOT NULL,
    "halfPoints" INTEGER NOT NULL,
    "originKind" "ReliabilityOrigin" NOT NULL,
    "originId" UUID NOT NULL,
    "orderRef" TEXT,
    "title" TEXT,
    "at" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReliabilityFault_pkey" PRIMARY KEY ("id"),
    -- A reader's fault names a reader only, a shop's a shop only.
    CONSTRAINT "ReliabilityFault_party" CHECK (
      ("party" = 'READER' AND "userId" IS NOT NULL AND "storeId" IS NULL)
      OR ("party" = 'SHOP' AND "storeId" IS NOT NULL AND "userId" IS NULL)
    ),
    -- Half points: 0.5, 1 or 2.
    CONSTRAINT "ReliabilityFault_points" CHECK ("halfPoints" IN (1, 2, 4)),
    CONSTRAINT "ReliabilityFault_void_whole" CHECK (("voidedAt" IS NULL) = ("voidReason" IS NULL)),
    CONSTRAINT "ReliabilityFault_expiry" CHECK ("expiresAt" > "at")
);

-- CreateIndex
CREATE INDEX "ReliabilityFact_readerId_storeId_at_idx" ON "ReliabilityFact"("readerId", "storeId", "at");

-- CreateIndex
CREATE INDEX "ReliabilityFact_storeId_at_idx" ON "ReliabilityFact"("storeId", "at");

-- CreateIndex
CREATE INDEX "ReliabilityFact_at_idx" ON "ReliabilityFact"("at");

-- CreateIndex
CREATE INDEX "ReliabilityFact_waiting_idx" ON "ReliabilityFact"("at", "orderId") WHERE ("settledAt" IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "ReliabilityFault_originKind_originId_key" ON "ReliabilityFault"("originKind", "originId");

-- CreateIndex
CREATE INDEX "ReliabilityFault_userId_expiresAt_idx" ON "ReliabilityFault"("userId", "expiresAt");

-- CreateIndex
CREATE INDEX "ReliabilityFault_storeId_expiresAt_idx" ON "ReliabilityFault"("storeId", "expiresAt");

-- CreateIndex
CREATE INDEX "Order_handedOverAt_idx" ON "Order"("handedOverAt");

-- AddForeignKey
ALTER TABLE "ReliabilityFact" ADD CONSTRAINT "ReliabilityFact_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReliabilityFact" ADD CONSTRAINT "ReliabilityFact_readerId_fkey" FOREIGN KEY ("readerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReliabilityFact" ADD CONSTRAINT "ReliabilityFact_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReliabilityFault" ADD CONSTRAINT "ReliabilityFault_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReliabilityFault" ADD CONSTRAINT "ReliabilityFault_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
