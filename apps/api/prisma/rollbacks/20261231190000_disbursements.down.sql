-- Reverse of migrations/20261231190000_disbursements (story 08-14). Not run by Prisma.
-- Runbook, when the merge of 08-14 is reverted: first MONEY_OUT=off and no DISBURSE operation left
-- SENDING, ACCEPTED or PENDING; then, once the reverted code is up,
--   psql "$DATABASE_URL" -f prisma/rollbacks/20261231190000_disbursements.down.sql
-- One DO block, so a refusal changes nothing, even without ON_ERROR_STOP. With one disbursement it
-- refuses, with no override: it is the record of money sent. Correct forward instead.

DO $$
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  LOCK TABLE "Disbursement", "MoneyOutGate", "ProviderOperation" IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM "Disbursement") THEN
    RAISE EXCEPTION 'Disbursement has rows: it is the record of money sent. Nothing changed; correct forward.';
  END IF;

  DROP TRIGGER "ProviderOperation_payout_within_total" ON "ProviderOperation";
  DROP TRIGGER "ProviderOperation_payout_frozen" ON "ProviderOperation";
  DROP TRIGGER "Disbursement_guard" ON "Disbursement";
  DROP FUNCTION "ProviderOperation_payout_guard"();
  DROP FUNCTION "Disbursement_guard"();
  ALTER TABLE "ProviderOperation"
    DROP CONSTRAINT "ProviderOperation_one_parent",
    DROP CONSTRAINT "ProviderOperation_parent_of_kind",
    DROP CONSTRAINT "ProviderOperation_payout_amount",
    DROP CONSTRAINT "ProviderOperation_disbursementId_fkey",
    DROP COLUMN "disbursementId",
    DROP COLUMN "amountXaf",
    ALTER COLUMN "intentId" SET NOT NULL;
  DROP TABLE "Disbursement";
  DROP TABLE "MoneyOutGate";
  DROP TYPE "DisbursementStatus";
  DROP TYPE "DisbursementKind";
  DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261231190000_disbursements';
END $$;
