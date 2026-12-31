-- Reverse of migrations/20261231090000_order_item_language (story 15-15). Not run by Prisma.
-- Runbook, when the merge of 15-15 is reverted: once the reverted code is up,
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261231090000_order_item_language.down.sql
-- The languages kept since the migration are lost; nothing else depends on them. The last statement
-- forgets the migration, so a later `prisma migrate deploy` applies it again.

SET LOCAL lock_timeout = '5s';

ALTER TABLE "OrderItem" DROP COLUMN IF EXISTS "language";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261231090000_order_item_language';
