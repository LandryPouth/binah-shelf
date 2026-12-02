-- Reverse of migrations/20261202140000_store_change_requests (story 03-07). Not run by Prisma.
-- Runbook, on a database where the merge of 03-07 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261202140000_store_change_requests.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again (`prisma migrate resolve --rolled-back` refuses
-- an applied migration, P3012).
-- LOSSY: every change request (pending, decided, their reasons and notes) and every shop's
-- « À propos » and « Horaires » are dropped. The other fields an approved request changed stay as
-- written (the journal's SHOP_PROFILE_CHANGED lines keep their before/after).

DROP TABLE "StoreChangeRequest";
DROP TYPE "StoreChangeRequestStatus";
ALTER TABLE "Store" DROP COLUMN "about", DROP COLUMN "hours";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261202140000_store_change_requests';
