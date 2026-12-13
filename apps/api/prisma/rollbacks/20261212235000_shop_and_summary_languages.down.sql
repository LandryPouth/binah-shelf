-- Reverse of migrations/20261212235000_shop_and_summary_languages (story 12-06). Not run by Prisma.
-- Runbook, on a database where the merge of 12-06 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261212235000_shop_and_summary_languages.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Lossy only in what can be rebuilt: each text's language (a text written again gets one).

ALTER TABLE "Book" DROP CONSTRAINT "Book_summaryLang_with_summary";
ALTER TABLE "Book" DROP COLUMN "summaryLang";
ALTER TABLE "Store" DROP COLUMN "textLang";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261212235000_shop_and_summary_languages';
