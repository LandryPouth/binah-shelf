-- Reverse of migrations/20261212200000_translation_memory (story 12-04). Not run by Prisma.
-- Runbook, on a database where the merge of 12-04 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261212200000_translation_memory.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Lossy only in what can be rebuilt: the translation memory (each text is translated again on its
-- next read) and each description's language (a description edited again gets one).

DROP TABLE "TranslationMemory";
ALTER TABLE "Listing" DROP CONSTRAINT "Listing_descriptionLang_with_description";
ALTER TABLE "Listing" DROP COLUMN "descriptionLang";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261212200000_translation_memory';
