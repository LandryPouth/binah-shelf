-- Reverse of migrations/20261201183000_shelf_items (story 06-06). Not run by Prisma.
-- Runbook, on a database where the merge of 06-06 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261201183000_shelf_items.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again. Not `prisma migrate resolve --rolled-back`:
-- Prisma refuses it on a migration that was applied successfully (P3012).
-- LOSSY: every reader's shelf (the copies they kept) is dropped with the table; nothing else
-- refers to it.

-- The table takes its index, primary key and both foreign keys with it.
DROP TABLE "ShelfItem";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261201183000_shelf_items';
