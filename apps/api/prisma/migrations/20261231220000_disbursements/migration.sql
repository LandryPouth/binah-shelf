-- Story 08-14: the money going out (epic 08). A Disbursement is one sum owed to one number; each call
-- to MMGate's `disburse` is a ProviderOperation of kind DISBURSE; MoneyOutGate is the one row that
-- says whether money may leave. New tables, and `ProviderOperation` gets a second kind of parent:
-- `prisma/rollbacks/20261231220000_disbursements.down.sql` undoes it while no disbursement exists.
SET lock_timeout = '5s';

-- CreateEnum
CREATE TYPE "DisbursementKind" AS ENUM ('SHOP', 'REFUND');

-- CreateEnum
CREATE TYPE "DisbursementStatus" AS ENUM ('QUEUED', 'IN_PROGRESS', 'UNKNOWN', 'HELD', 'SUCCEEDED', 'FAILED');

-- AlterTable
ALTER TABLE "ProviderOperation" ADD COLUMN "amountXaf" INTEGER,
ADD COLUMN "disbursementId" UUID,
ALTER COLUMN "intentId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "Disbursement" (
    "id" UUID NOT NULL,
    "kind" "DisbursementKind" NOT NULL,
    "originId" UUID NOT NULL,
    "retryOfId" UUID,
    "operator" "PaymentOperator" NOT NULL,
    "msisdn" TEXT NOT NULL,
    "amountXaf" INTEGER NOT NULL,
    "status" "DisbursementStatus" NOT NULL DEFAULT 'QUEUED',
    "reason" TEXT,
    "pieceMaxXaf" INTEGER,
    "nextStepAt" TIMESTAMP(3) NOT NULL,
    "triesFrom" TIMESTAMP(3) NOT NULL,
    "alertedAt" TIMESTAMP(3),
    "mismatch" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "settledAt" TIMESTAMP(3),

    CONSTRAINT "Disbursement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MoneyOutGate" (
    "id" UUID NOT NULL,
    "stoppedAt" TIMESTAMP(3),
    "stopCode" TEXT,
    "stopId" UUID,
    "stopDisbursementId" UUID,
    "alertedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MoneyOutGate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Disbursement_retryOfId_key" ON "Disbursement"("retryOfId");

-- CreateIndex
CREATE INDEX "Disbursement_status_nextStepAt_idx" ON "Disbursement"("status", "nextStepAt");

-- CreateIndex
CREATE INDEX "Disbursement_settledAt_idx" ON "Disbursement"("settledAt");

-- CreateIndex
CREATE UNIQUE INDEX "Disbursement_once_per_origin" ON "Disbursement"("kind", "originId") WHERE ("retryOfId" IS NULL);

-- CreateIndex
CREATE INDEX "ProviderOperation_disbursementId_createdAt_idx" ON "ProviderOperation"("disbursementId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ProviderOperation_one_open_payout" ON "ProviderOperation"("disbursementId") WHERE ("state" IN ('SENDING', 'ACCEPTED', 'PENDING', 'UNKNOWN', 'REQUIRES_REVIEW'));

-- AddForeignKey
ALTER TABLE "Disbursement" ADD CONSTRAINT "Disbursement_retryOfId_fkey" FOREIGN KEY ("retryOfId") REFERENCES "Disbursement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProviderOperation" ADD CONSTRAINT "ProviderOperation_disbursementId_fkey" FOREIGN KEY ("disbursementId") REFERENCES "Disbursement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- What the schema cannot say (story 08-14).
ALTER TABLE "Disbursement"
  ADD CONSTRAINT "Disbursement_amount_range" CHECK ("amountXaf" BETWEEN 1 AND 500000),
  ADD CONSTRAINT "Disbursement_msisdn_shape" CHECK ("msisdn" ~ '^(6[0-9]{8}|[*]{7}[0-9]{2})$'),
  ADD CONSTRAINT "Disbursement_masked_when_settled" CHECK ("msisdn" !~ '^[*]' OR "settledAt" IS NOT NULL),
  ADD CONSTRAINT "Disbursement_settled_when_final" CHECK (("status" IN ('SUCCEEDED', 'FAILED')) = ("settledAt" IS NOT NULL)),
  ADD CONSTRAINT "Disbursement_reason" CHECK (("status" IN ('HELD', 'FAILED')) = ("reason" IS NOT NULL)),
  ADD CONSTRAINT "Disbursement_piece_max" CHECK ("pieceMaxXaf" >= 500),
  ADD CONSTRAINT "Disbursement_mismatch_field" CHECK ("mismatch" IN ('amount', 'recipient', 'both'));
ALTER TABLE "MoneyOutGate"
  ADD CONSTRAINT "MoneyOutGate_single" CHECK ("id" = 'c0ffee00-0814-4000-8000-000000000001'),
  ADD CONSTRAINT "MoneyOutGate_stop" CHECK (("stoppedAt" IS NULL) = ("stopCode" IS NULL));
ALTER TABLE "ProviderOperation"
  ADD CONSTRAINT "ProviderOperation_one_parent" CHECK (num_nonnulls("intentId", "disbursementId") = 1),
  ADD CONSTRAINT "ProviderOperation_parent_of_kind" CHECK (("kind" = 'COLLECT') = ("intentId" IS NOT NULL)),
  -- Null, so true, for a collection.
  ADD CONSTRAINT "ProviderOperation_payout_amount" CHECK (("disbursementId" IS NULL) = ("amountXaf" IS NULL) AND "amountXaf" > 0);

-- A payout's operations: never more asked than the total, never one after a mismatch, never an amount
-- changed or a final one reopened.
CREATE FUNCTION "ProviderOperation_payout_guard"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  total bigint;
  asked bigint;
  differs text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'ProviderOperation_payout_frozen';
  END IF;
  -- The disbursement's lock: two operations of it are summed one after the other.
  SELECT "amountXaf", "mismatch" INTO total, differs FROM "Disbursement" WHERE "id" = NEW."disbursementId" FOR UPDATE;
  -- MMGate once answered another amount or number: nothing more leaves until the owner answers (08-09).
  IF differs IS NOT NULL THEN
    RAISE EXCEPTION 'ProviderOperation_payout_after_mismatch';
  END IF;
  SELECT coalesce(sum("amountXaf"), 0) INTO asked FROM "ProviderOperation" WHERE "disbursementId" = NEW."disbursementId" AND "state" <> 'CANCELLED';
  IF asked > total THEN
    RAISE EXCEPTION 'ProviderOperation_payout_above_total';
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER "ProviderOperation_payout_within_total"
  AFTER INSERT ON "ProviderOperation" FOR EACH ROW
  WHEN (NEW."disbursementId" IS NOT NULL)
  EXECUTE FUNCTION "ProviderOperation_payout_guard"();

CREATE TRIGGER "ProviderOperation_payout_frozen"
  BEFORE UPDATE ON "ProviderOperation" FOR EACH ROW
  WHEN (OLD."disbursementId" IS NOT NULL AND (NEW."amountXaf" IS DISTINCT FROM OLD."amountXaf"
    OR NEW."disbursementId" IS DISTINCT FROM OLD."disbursementId"
    OR (OLD."state" IN ('SUCCEEDED', 'CANCELLED') AND NEW."state" <> OLD."state")))
  EXECUTE FUNCTION "ProviderOperation_payout_guard"();

-- What was asked never changes; the number is only ever masked; final is final; paid means paid in full;
-- with a mismatch nobody answered, nothing is final.
-- No message holds a value: a number would reach the logs.
CREATE FUNCTION "Disbursement_guard"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW."kind" <> OLD."kind" OR NEW."originId" <> OLD."originId" OR NEW."retryOfId" IS DISTINCT FROM OLD."retryOfId"
    OR NEW."operator" <> OLD."operator" OR NEW."amountXaf" <> OLD."amountXaf" OR NEW."createdAt" <> OLD."createdAt"
    OR (NEW."msisdn" <> OLD."msisdn" AND NEW."msisdn" <> '*******' || right(OLD."msisdn", 2)) THEN
    RAISE EXCEPTION 'Disbursement_frozen';
  END IF;
  IF OLD."status" IN ('SUCCEEDED', 'FAILED') AND (NEW."status" <> OLD."status" OR NEW."reason" IS DISTINCT FROM OLD."reason") THEN
    RAISE EXCEPTION 'Disbursement_final';
  END IF;
  IF NEW."status" IN ('SUCCEEDED', 'FAILED') AND OLD."status" NOT IN ('SUCCEEDED', 'FAILED') THEN
    IF NEW."mismatch" IS NOT NULL THEN
      RAISE EXCEPTION 'Disbursement_mismatch';
    END IF;
    IF NEW."status" = 'SUCCEEDED' AND (SELECT coalesce(sum("amountXaf"), 0) FROM "ProviderOperation" WHERE "disbursementId" = NEW."id" AND "state" = 'SUCCEEDED') <> NEW."amountXaf" THEN
      RAISE EXCEPTION 'Disbursement_not_paid_in_full';
    END IF;
    IF EXISTS (SELECT 1 FROM "ProviderOperation" WHERE "disbursementId" = NEW."id" AND "state" NOT IN ('SUCCEEDED', 'CANCELLED')) THEN
      RAISE EXCEPTION 'Disbursement_open_operation';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "Disbursement_guard"
  BEFORE UPDATE ON "Disbursement" FOR EACH ROW
  EXECUTE FUNCTION "Disbursement_guard"();

-- The gate, open. A missing row reads as stopped.
INSERT INTO "MoneyOutGate" ("id", "updatedAt") VALUES ('c0ffee00-0814-4000-8000-000000000001', now() AT TIME ZONE 'UTC');

RESET lock_timeout;
