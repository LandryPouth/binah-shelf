-- Story 08-06: the 10:00 payouts to the shops (epic 08). One Payout is one sum for one shop and one
-- day; it has exactly one Disbursement (story 08-14), which sends it. New table only:
-- `prisma/rollbacks/20270101100000_payouts.down.sql` undoes it while no payout exists.
SET lock_timeout = '5s';

-- CreateEnum
CREATE TYPE "PayoutStatus" AS ENUM ('QUEUED', 'HELD', 'UNKNOWN', 'PAID', 'FAILED');

-- CreateTable
CREATE TABLE "Payout" (
    "id" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "day" DATE NOT NULL,
    "amountXaf" INTEGER NOT NULL,
    "payoutNumberId" UUID NOT NULL,
    "disbursementId" UUID NOT NULL,
    "status" "PayoutStatus" NOT NULL DEFAULT 'QUEUED',
    "reason" TEXT,
    "paidXaf" INTEGER NOT NULL DEFAULT 0,
    "numberClearedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "Payout_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Payout_disbursementId_key" ON "Payout"("disbursementId");

-- CreateIndex
CREATE INDEX "Payout_storeId_createdAt_idx" ON "Payout"("storeId", "createdAt");

-- CreateIndex
CREATE INDEX "Payout_status_createdAt_idx" ON "Payout"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Payout_storeId_day_key" ON "Payout"("storeId", "day");

-- CreateIndex
CREATE UNIQUE INDEX "Payout_one_unfinished" ON "Payout"("storeId") WHERE ("status" IN ('QUEUED', 'HELD', 'UNKNOWN'));

-- AddForeignKey
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_payoutNumberId_fkey" FOREIGN KEY ("payoutNumberId") REFERENCES "PayoutNumber"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_disbursementId_fkey" FOREIGN KEY ("disbursementId") REFERENCES "Disbursement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- What the schema cannot say (story 08-06). 500 000 is 08-14's limit for one disbursement
-- (DISBURSEMENT_MAX_XAF).
ALTER TABLE "Payout"
  ADD CONSTRAINT "Payout_amount_range" CHECK ("amountXaf" BETWEEN 500 AND 500000),
  ADD CONSTRAINT "Payout_reason" CHECK (("status" IN ('HELD', 'FAILED')) = ("reason" IS NOT NULL)),
  ADD CONSTRAINT "Payout_ended" CHECK (("status" IN ('PAID', 'FAILED')) = ("endedAt" IS NOT NULL)),
  -- Paid means paid in full; a failed one may have a part paid, never all of it.
  ADD CONSTRAINT "Payout_paid" CHECK (CASE "status"
    WHEN 'PAID' THEN "paidXaf" = "amountXaf"
    WHEN 'FAILED' THEN "paidXaf" >= 0 AND "paidXaf" < "amountXaf"
    ELSE "paidXaf" = 0 END),
  ADD CONSTRAINT "Payout_number_cleared" CHECK ("numberClearedAt" IS NULL OR ("status" = 'FAILED' AND "reason" IS NOT DISTINCT FROM 'BAD_NUMBER'));

-- What was decided never changes, and a final payout is not reopened: only 08-19's « the number is
-- good » is still written on it. No message holds a value.
CREATE FUNCTION public."Payout_guard"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NEW."id" <> OLD."id" OR NEW."storeId" <> OLD."storeId" OR NEW."day" <> OLD."day" OR NEW."amountXaf" <> OLD."amountXaf"
    OR NEW."payoutNumberId" <> OLD."payoutNumberId" OR NEW."disbursementId" <> OLD."disbursementId" OR NEW."createdAt" <> OLD."createdAt" THEN
    RAISE EXCEPTION 'Payout_frozen' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD."status" IN ('PAID', 'FAILED') AND (NEW."status" <> OLD."status" OR NEW."reason" IS DISTINCT FROM OLD."reason"
    OR NEW."paidXaf" <> OLD."paidXaf" OR NEW."endedAt" IS DISTINCT FROM OLD."endedAt") THEN
    RAISE EXCEPTION 'Payout_final' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "Payout_frozen"
  BEFORE UPDATE ON "Payout" FOR EACH ROW
  EXECUTE FUNCTION public."Payout_guard"();

RESET lock_timeout;
