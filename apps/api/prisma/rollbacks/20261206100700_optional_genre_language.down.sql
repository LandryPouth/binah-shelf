-- Reverse of migrations/20261206100700_optional_genre_language (story 04-07). Not run by Prisma.
-- Runbook, on a database where the merge of 04-07 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261206100700_optional_genre_language.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Lossy: a book without genre or language gets the old defaults, `ROMANS` and `fr`.

UPDATE "Book" SET "rayon" = 'ROMANS' WHERE "rayon" IS NULL;
UPDATE "Book" SET "language" = 'fr' WHERE "language" IS NULL;

ALTER TABLE "Book"
  ALTER COLUMN "rayon" SET DEFAULT 'ROMANS',
  ALTER COLUMN "rayon" SET NOT NULL,
  ALTER COLUMN "language" SET DEFAULT 'fr',
  ALTER COLUMN "language" SET NOT NULL;

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261206100700_optional_genre_language';
