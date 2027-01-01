-- Reverse of migrations/20270101100000_payouts (story 08-06). Not run by Prisma.
-- Runbook, when the merge of 08-06 is reverted: first PAYOUT_BATCH_ENABLED=false, restart, and wait
-- until no SHOP disbursement is unfinished (without its hook, 08-14 neither sends nor ends one); then,
-- once the reverted code is up,
--   psql "$DATABASE_URL" -f prisma/rollbacks/20270101100000_payouts.down.sql
-- One DO block, so a refusal changes nothing, even without ON_ERROR_STOP. With one payout it refuses,
-- with no override: it is the record of money sent to a shop. Correct forward instead.

DO $$
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  LOCK TABLE "Payout" IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM "Payout") THEN
    RAISE EXCEPTION 'Payout has rows: it is the record of money sent to the shops. Nothing changed; correct forward.';
  END IF;

  DROP TRIGGER "Payout_frozen" ON "Payout";
  DROP FUNCTION public."Payout_guard"();
  DROP TABLE "Payout";
  DROP TYPE "PayoutStatus";
  DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20270101100000_payouts';
END $$;
