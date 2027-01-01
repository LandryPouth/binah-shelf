-- Reverse of migrations/20270101020000_owner_entry (story 08-16). Not run by Prisma.
-- Runbook: stop the API, then
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20270101020000_owner_entry.down.sql
-- then start the old code.
-- It refuses, changing nothing, once the table has a row: each row has a ledger entry that cannot be
-- removed, and alone says why, by whom and for which days. Revert the code and keep the table.
-- One block, so that a refusal changes nothing however psql is called.

DO $$
BEGIN
  LOCK TABLE "OwnerEntry" IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM "OwnerEntry") THEN
    RAISE EXCEPTION 'Rollback refused: an owner entry is recorded, its ledger entry would be left without its reason';
  END IF;

  DROP TABLE "OwnerEntry";
  DROP FUNCTION public.binah_owner_entry_check_reversal();
  DROP FUNCTION public.binah_owner_entry_forbid_change();
  DROP TYPE "OwnerEntryKind";
  DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20270101020000_owner_entry';
END $$;
