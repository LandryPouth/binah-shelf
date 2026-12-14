-- Reverse of migrations/20261214090000_ideas (story 10-01). Not run by Prisma.
-- Runbook, on a database where the merge of 10-01 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261214090000_ideas.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Lossy, and said so: every idea sent is dropped. To keep them, copy them out first:
--   psql "$DATABASE_URL" -c "\copy \"Idea\" TO 'ideas.csv' CSV HEADER"

DROP TABLE "Idea";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261214090000_ideas';
