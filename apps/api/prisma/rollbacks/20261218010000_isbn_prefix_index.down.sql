-- Reverse of migrations/20261218010000_isbn_prefix_index (story 15-09). Not run by Prisma.
-- Runbook, when the merge of 15-09 is reverted: run it once the reverted code is up (that code never
-- asks for an ISBN prefix), in one transaction:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261218010000_isbn_prefix_index.down.sql
-- The last statement deletes the migration's `_prisma_migrations` row, so a later `prisma migrate
-- deploy` applies it again. Lossless: an index only.

DROP INDEX "BookEdition_isbn_prefix_idx";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261218010000_isbn_prefix_index';
