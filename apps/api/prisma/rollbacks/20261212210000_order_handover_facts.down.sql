-- Reverse of migrations/20261212210000_order_handover_facts (story 12-08). Not run by Prisma.
-- Runbook, on a database where the merge of 12-08 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261212210000_order_handover_facts.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again (and backfills again from the labels).
-- Not lossy: the French labels were never changed, and every fact dropped here came from them or
-- can be read again from them; orders then read in French on /en as before 12-08.

ALTER TABLE "Order" DROP CONSTRAINT "Order_pickup_window";
ALTER TABLE "Order" DROP COLUMN "delay",
DROP COLUMN "restOfCity",
DROP COLUMN "pickupDay",
DROP COLUMN "pickupFrom",
DROP COLUMN "pickupTo";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261212210000_order_handover_facts';
