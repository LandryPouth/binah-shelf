-- Story 08-09: the comparison of our ledger with MMGate's balance, one row each. A new table only:
-- no row of another one is read or changed, and nothing reads this one as a balance.
--
-- Rollback: prisma/rollbacks/20270101115000_reconciliation_run.down.sql.
SET lock_timeout = '5s';

-- CreateEnum
CREATE TYPE "ReconciliationKind" AS ENUM ('NIGHTLY', 'BY_HAND');

-- CreateEnum
CREATE TYPE "ReconciliationVerdict" AS ENUM ('MATCH', 'IN_FLIGHT', 'FEES', 'DRIFT');

-- CreateTable
CREATE TABLE "ReconciliationRun" (
    "id" UUID NOT NULL,
    "kind" "ReconciliationKind" NOT NULL,
    "day" DATE NOT NULL,
    "verdict" "ReconciliationVerdict",
    "failure" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 1,
    "soldeXaf" BIGINT,
    "cashXaf" BIGINT,
    "paidNotBookedXaf" BIGINT,
    "inFlightOutXaf" BIGINT,
    "inFlightInXaf" BIGINT,
    "feeMaxXaf" BIGINT,
    "differenceXaf" BIGINT,
    "gaps" JSONB NOT NULL,
    "gapCount" INTEGER NOT NULL DEFAULT 0,
    "toldAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReconciliationRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReconciliationRun_createdAt_idx" ON "ReconciliationRun"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ReconciliationRun_one_a_night" ON "ReconciliationRun"("day") WHERE ("kind" = 'NIGHTLY');

-- What the schema cannot say: a run says what it saw or why it saw nothing, never both nor neither,
-- and the difference is the one its figures give.
ALTER TABLE "ReconciliationRun"
  ADD CONSTRAINT "ReconciliationRun_verdict_or_failure" CHECK (("verdict" IS NULL) = ("failure" IS NOT NULL)),
  ADD CONSTRAINT "ReconciliationRun_failure" CHECK ("failure" IN ('UNREACHABLE', 'REFUSED', 'NOT_A_BALANCE', 'MOVING')),
  ADD CONSTRAINT "ReconciliationRun_figures" CHECK (
    "verdict" IS NULL OR num_nonnulls("soldeXaf", "cashXaf", "paidNotBookedXaf", "inFlightOutXaf", "inFlightInXaf", "feeMaxXaf", "differenceXaf") = 7
  ),
  ADD CONSTRAINT "ReconciliationRun_difference" CHECK ("differenceXaf" = "soldeXaf" - ("cashXaf" - "paidNotBookedXaf"));

RESET lock_timeout;
