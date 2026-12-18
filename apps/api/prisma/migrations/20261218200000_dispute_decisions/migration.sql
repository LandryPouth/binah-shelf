-- Story 09-05: the owner's decision on an escalated dispute, recorded as an outcome epic 08 (08-07)
-- executes later. No money table is touched.

-- CreateEnum
CREATE TYPE "DisputeDecidedAgainst" AS ENUM ('SHOP', 'READER', 'NONE');

-- AlterTable
ALTER TABLE "Dispute"
  ADD COLUMN "decidedAt" TIMESTAMP(3),
  ADD COLUMN "decidedById" UUID,
  ADD COLUMN "decisionReason" TEXT,
  ADD COLUMN "decidedAgainst" "DisputeDecidedAgainst";

-- CreateIndex
CREATE INDEX "Dispute_status_escalatedAt_idx" ON "Dispute"("status", "escalatedAt");

-- AddForeignKey
ALTER TABLE "Dispute" ADD CONSTRAINT "Dispute_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- A decision is whole: DECIDED holds its date, reason and side, by the owner, dated as its closing;
-- any other status holds none of them. The admin may be detached later (account deleted).
-- NOT VALID: no row is DECIDED before this story, and a dispute decided before a rollback keeps its
-- status without its (dropped) decision columns, so the migration applies again; every row written
-- from here on is checked.
ALTER TABLE "Dispute"
  ADD CONSTRAINT "Dispute_decision_whole" CHECK (
    ("status" = 'DECIDED') = ("decidedAt" IS NOT NULL)
    AND ("decidedAt" IS NULL) = ("decisionReason" IS NULL)
    AND ("decidedAt" IS NULL) = ("decidedAgainst" IS NULL)
    AND ("status" <> 'DECIDED' OR ("outcomeBy" = 'OWNER' AND "resolvedAt" = "decidedAt"))
  ) NOT VALID,
  ADD CONSTRAINT "Dispute_decision_reason_range" CHECK ("decisionReason" IS NULL OR char_length("decisionReason") BETWEEN 10 AND 500);
