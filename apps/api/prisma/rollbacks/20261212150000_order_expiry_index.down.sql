-- Reverse of migrations/20261212150000_order_expiry_index (story 07-05). Not run by Prisma.
-- Runbook, on a database where the merge of 07-05 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261212150000_order_expiry_index.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.

DROP INDEX IF EXISTS "Order_pending_holdExpiresAt_idx";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261212150000_order_expiry_index';
