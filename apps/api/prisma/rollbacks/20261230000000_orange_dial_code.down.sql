-- Reverse of migrations/20261230000000_orange_dial_code (story 08-02). Not run by Prisma.
-- Runbook, when the merge of 08-02 is reverted: once the reverted code is up,
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261230000000_orange_dial_code.down.sql
-- Nothing of the money is lost: the operations stay and are followed by their IDOPER. Only the code
-- of an Orange payment in flight goes.

ALTER TABLE "ProviderOperation" DROP COLUMN "dialCode", DROP COLUMN "dialUntil";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261230000000_orange_dial_code';
