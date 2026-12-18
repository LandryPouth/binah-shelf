-- Story 09-04: a reader opens a dispute on an order; the shop answers; the parties settle it or ask the owner (09-05).
-- No money table is touched: the outcome is a record epic 08 (08-07) reads.

-- CreateEnum
CREATE TYPE "DisputeReason" AS ENUM ('NOT_HANDED_OVER', 'CODE_CONTESTED', 'WRONG_BOOK', 'CONDITION_NOT_AS_DESCRIBED', 'DAMAGED_OR_PAGES_MISSING', 'MISSING_BOOK');

-- CreateEnum
CREATE TYPE "DisputeStatus" AS ENUM ('OPEN', 'SHOP_ANSWERED', 'RESOLVED', 'ESCALATED', 'DECIDED');

-- CreateEnum
CREATE TYPE "DisputeOutcome" AS ENUM ('REFUND_ALL', 'REFUND_ITEMS', 'NO_REFUND');

-- CreateEnum
CREATE TYPE "DisputeOutcomeBy" AS ENUM ('SHOP', 'OWNER');

-- CreateEnum
CREATE TYPE "DisputeEscalatedBy" AS ENUM ('READER', 'SHOP', 'SYSTEM');

-- CreateEnum
CREATE TYPE "DisputeSide" AS ENUM ('READER', 'SHOP', 'OWNER', 'SYSTEM');

-- CreateEnum
CREATE TYPE "DisputeEntryKind" AS ENUM ('OPENED', 'MESSAGE', 'DISAGREE', 'REFUND_AGREED', 'PROPOSED_RESOLVED', 'RESOLVED', 'ESCALATED');

-- CreateEnum
CREATE TYPE "DisputeDisagreeReason" AS ENUM ('BOOK_AS_DESCRIBED', 'CHECKED_AT_HANDOVER', 'NOT_THIS_SHOP_BOOK', 'OTHER');

-- CreateTable
CREATE TABLE "Dispute" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "openedById" UUID,
    "reason" "DisputeReason" NOT NULL,
    "itemIds" UUID[],
    "status" "DisputeStatus" NOT NULL DEFAULT 'OPEN',
    "outcome" "DisputeOutcome",
    "refundItemIds" UUID[] DEFAULT ARRAY[]::UUID[],
    "outcomeBy" "DisputeOutcomeBy",
    "escalatedBy" "DisputeEscalatedBy",
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "shopAnsweredAt" TIMESTAMP(3),
    "shopProposedResolvedAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),
    "escalatedAt" TIMESTAMP(3),

    CONSTRAINT "Dispute_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DisputeMessage" (
    "id" UUID NOT NULL,
    "disputeId" UUID NOT NULL,
    "authorId" UUID,
    "side" "DisputeSide" NOT NULL,
    "kind" "DisputeEntryKind" NOT NULL,
    "text" TEXT,
    "disagreeReason" "DisputeDisagreeReason",
    "itemIds" UUID[] DEFAULT ARRAY[]::UUID[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DisputeMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DisputePhoto" (
    "id" UUID NOT NULL,
    "messageId" UUID NOT NULL,
    "uploadId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "url" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DisputePhoto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Dispute_orderId_idx" ON "Dispute"("orderId");

-- CreateIndex
CREATE INDEX "Dispute_openedById_openedAt_idx" ON "Dispute"("openedById", "openedAt");

-- CreateIndex
CREATE INDEX "Dispute_status_openedAt_idx" ON "Dispute"("status", "openedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Dispute_one_open_per_order" ON "Dispute"("orderId") WHERE ("status" IN ('OPEN', 'SHOP_ANSWERED', 'ESCALATED'));

-- CreateIndex
CREATE INDEX "DisputeMessage_disputeId_createdAt_idx" ON "DisputeMessage"("disputeId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DisputePhoto_uploadId_key" ON "DisputePhoto"("uploadId");

-- CreateIndex
CREATE UNIQUE INDEX "DisputePhoto_messageId_position_key" ON "DisputePhoto"("messageId", "position");

-- AddForeignKey
ALTER TABLE "Dispute" ADD CONSTRAINT "Dispute_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dispute" ADD CONSTRAINT "Dispute_openedById_fkey" FOREIGN KEY ("openedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisputeMessage" ADD CONSTRAINT "DisputeMessage_disputeId_fkey" FOREIGN KEY ("disputeId") REFERENCES "Dispute"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisputeMessage" ADD CONSTRAINT "DisputeMessage_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisputePhoto" ADD CONSTRAINT "DisputePhoto_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "DisputeMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisputePhoto" ADD CONSTRAINT "DisputePhoto_uploadId_fkey" FOREIGN KEY ("uploadId") REFERENCES "PhotoUpload"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- One line at least; a dispute's lines, its refund and its outcome stay coherent.
ALTER TABLE "Dispute"
  ALTER COLUMN "itemIds" SET NOT NULL,
  ALTER COLUMN "refundItemIds" SET NOT NULL,
  ADD CONSTRAINT "Dispute_items_present" CHECK (cardinality("itemIds") >= 1),
  ADD CONSTRAINT "Dispute_outcome_whole" CHECK (
    ("outcome" IS NULL) = ("outcomeBy" IS NULL)
    AND (cardinality("refundItemIds") >= 1) = COALESCE("outcome" IN ('REFUND_ALL', 'REFUND_ITEMS'), false)
  ),
  ADD CONSTRAINT "Dispute_closed_dated" CHECK (("status" IN ('RESOLVED', 'DECIDED')) = ("resolvedAt" IS NOT NULL)),
  ADD CONSTRAINT "Dispute_escalation_whole" CHECK (("escalatedAt" IS NULL) = ("escalatedBy" IS NULL));

-- Text on what is written, never on what is done; 10 to 1 000 code points.
ALTER TABLE "DisputeMessage"
  ALTER COLUMN "itemIds" SET NOT NULL,
  ADD CONSTRAINT "DisputeMessage_text_kind" CHECK (("kind" IN ('OPENED', 'MESSAGE', 'DISAGREE')) = ("text" IS NOT NULL)),
  ADD CONSTRAINT "DisputeMessage_text_range" CHECK ("text" IS NULL OR char_length("text") BETWEEN 10 AND 1000),
  ADD CONSTRAINT "DisputeMessage_disagree_reason" CHECK (("kind" = 'DISAGREE') = ("disagreeReason" IS NOT NULL));

-- The shape of ListingPhoto_url_allowed: an uploaded image of a Cloudinary cloud.
ALTER TABLE "DisputePhoto"
  ADD CONSTRAINT "DisputePhoto_position_range" CHECK ("position" BETWEEN 0 AND 2),
  ADD CONSTRAINT "DisputePhoto_url_allowed" CHECK (
    char_length("url") <= 512
    AND strpos("url", '..') = 0
    AND "url" ~ '^https://res\.cloudinary\.com/[a-z0-9_-]+/image/upload/[A-Za-z0-9/_.,-]+$'
  );
