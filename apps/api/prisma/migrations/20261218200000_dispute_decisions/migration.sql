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

-- No row is DECIDED before this story. A dispute decided before a rollback of it keeps its status
-- without its (dropped) decision columns: applied again, the migration gives it back a whole decision
-- (dated as its closing, against no one, the reason pointing to the journal, which kept the real one),
-- so the CHECK below holds every row and a later update of such a row (an account deleted) still works.
UPDATE "Dispute"
SET "decidedAt" = COALESCE("resolvedAt", "escalatedAt", "openedAt"),
    "resolvedAt" = COALESCE("resolvedAt", "escalatedAt", "openedAt"),
    "decisionReason" = 'Décision enregistrée avant une remise en place de la base : voir le journal.',
    "decidedAgainst" = 'NONE',
    "outcomeBy" = 'OWNER',
    "outcome" = COALESCE("outcome", 'NO_REFUND')
WHERE "status" = 'DECIDED' AND "decidedAt" IS NULL;

-- A decision is whole: DECIDED holds its date, reason and side, by the owner, dated as its closing;
-- any other status holds none of them. The admin may be detached later (account deleted).
ALTER TABLE "Dispute"
  ADD CONSTRAINT "Dispute_decision_whole" CHECK (
    ("status" = 'DECIDED') = ("decidedAt" IS NOT NULL)
    AND ("decidedAt" IS NULL) = ("decisionReason" IS NULL)
    AND ("decidedAt" IS NULL) = ("decidedAgainst" IS NULL)
    -- COALESCE: a NULL author, outcome or closing date must fail the check, not pass it as unknown.
    AND ("status" <> 'DECIDED' OR COALESCE(
      "outcomeBy" = 'OWNER' AND "outcome" IS NOT NULL AND "resolvedAt" = "decidedAt", false))
  ),
  ADD CONSTRAINT "Dispute_decision_reason_range" CHECK ("decisionReason" IS NULL OR char_length("decisionReason") BETWEEN 10 AND 500);
