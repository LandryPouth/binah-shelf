-- Reverse of migrations/20261231200000_ledger (story 08-04). Not run by Prisma.
-- Runbook: close payment, stop the API, then
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261231200000_ledger.down.sql
-- then start the old code, payment still closed: it books nothing.
-- It refuses, changing nothing, once one of the three tables has a row: that is the record of money
-- received, and after the first payment there is no way back. Correct forward.
-- One block, so that a refusal changes nothing however psql is called: without ON_ERROR_STOP, psql
-- would go on to the statements that follow a failed check.

DO $$
BEGIN
  LOCK TABLE "LedgerTransaction", "LedgerEntry", "OrderEscrow" IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM "LedgerTransaction") OR EXISTS (SELECT 1 FROM "LedgerEntry") OR EXISTS (SELECT 1 FROM "OrderEscrow") THEN
    RAISE EXCEPTION 'Rollback refused: the ledger or the escrow has at least one row, the record of money received would be lost';
  END IF;

  DROP TABLE "OrderEscrow", "LedgerEntry", "LedgerTransaction";
  DROP FUNCTION public.binah_ledger_check_transaction();
  DROP FUNCTION public.binah_ledger_forbid_change();
  DROP TYPE "LedgerAccount", "LedgerOriginKind", "EscrowClosing";
  ALTER TABLE "Order" DROP CONSTRAINT "Order_fees_match_rates";
  DROP INDEX "Order_id_storeId_key";
  DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261231200000_ledger';
END $$;
