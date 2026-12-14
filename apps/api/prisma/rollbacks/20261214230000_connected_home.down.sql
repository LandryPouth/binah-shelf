-- Reverse of migrations/20261214230000_connected_home (story 11-07). Not run by Prisma.
-- Runbook, on a database where the merge of 11-07 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261214230000_connected_home.down.sql
-- Lossy on purpose: the readers' tastes and the books they opened are forgotten (nothing else reads
-- them). Signed-in readers get the public home again.

DROP TABLE "ProductView";
DROP TABLE "ReaderTaste";
DROP TYPE "ReaderTasteKind";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261214230000_connected_home';
