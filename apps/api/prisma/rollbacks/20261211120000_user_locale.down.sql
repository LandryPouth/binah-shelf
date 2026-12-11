-- Reverse of migrations/20261211120000_user_locale (story 12-01). Not run by Prisma.
-- Runbook, on a database where the merge of 12-01 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261211120000_user_locale.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Lossy: every account's saved language goes; each reader then falls back to the NEXT_LOCALE
-- cookie or the browser's language.

ALTER TABLE "User" DROP COLUMN "locale";
DROP TYPE "Locale";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261211120000_user_locale';
