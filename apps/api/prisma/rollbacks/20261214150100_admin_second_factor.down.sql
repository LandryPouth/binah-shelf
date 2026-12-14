-- Reverse of migrations/20261214150100_admin_second_factor (story 10-07). Not run by Prisma.
-- Runbook, on a database where the merge of 10-07 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261214150100_admin_second_factor.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Lossy, and said so: the enrolled authenticators and recovery codes are dropped (the owner
-- enrols again after re-applying), and every session loses its second factor.

DROP TABLE IF EXISTS "RecoveryCode";
DROP TABLE IF EXISTS "SecondFactor";
ALTER TABLE "Session" DROP COLUMN IF EXISTS "secondFactorAt";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" IN ('20261214150100_admin_second_factor', '20261214150000_admin_second_factor');
