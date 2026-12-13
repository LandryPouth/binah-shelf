-- Reverse of migrations/20261212220000_translation_guardrails (story 12-05). Not run by Prisma.
-- Runbook, on a database where the merge of 12-05 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261212220000_translation_guardrails.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Lossy: the register of billed characters (DeepL's own console keeps the month's usage) and the
-- switch's state (the code of 12-04 translates whenever a key is set: turn the key off first if
-- translation must stay off). The journal's `TRANSLATION_SWITCHED` lines stay.

DROP TABLE "TranslationSwitch";
DROP TABLE "TranslationUsage";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261212220000_translation_guardrails';
