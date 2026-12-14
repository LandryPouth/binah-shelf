-- Reverse of migrations/20261214130000_order_status_paid_at_index (story 16-03). Not run by Prisma.
-- Runbook, on a database where the merge of 16-03 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261214130000_order_status_paid_at_index.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again. Lossless: an index only.

DROP INDEX "Order_status_paidAt_idx";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261214130000_order_status_paid_at_index';
