-- Reverse of migrations/20261212230000_parcel_picking (story 07-07). Not run by Prisma.
-- Runbook, on a database where the merge of 07-07 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261212230000_parcel_picking.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Lossy, and said so: the books ticked and when a parcel was made ready are dropped; orders already
-- READY_FOR_HANDOVER keep their status and their history row.

ALTER TABLE "OrderItem" DROP COLUMN "pickedAt";
ALTER TABLE "Order" DROP COLUMN "readyAt";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261212230000_parcel_picking';
