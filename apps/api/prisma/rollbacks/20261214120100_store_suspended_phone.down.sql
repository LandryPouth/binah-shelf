-- Reverse of migrations/20261214120100_store_suspended_phone (story 10-03). Not run by Prisma.
-- Run it BEFORE rollbacks/20261214120000_store_suspended.down.sql, on a database where the merge of 10-03 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261214120100_store_suspended_phone.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again. Lossless: only the index and the check change.

ALTER TABLE "Store" DROP CONSTRAINT "Store_suspended_dated";
DROP INDEX "Store_phone_approved_key";
CREATE UNIQUE INDEX "Store_phone_approved_key" ON "Store"("phone") WHERE ("status" = 'APPROVED');

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261214120100_store_suspended_phone';
