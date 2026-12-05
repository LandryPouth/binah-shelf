-- Reverse of migrations/20261205100000_refused_isbn (story 04-05). Not run by Prisma.
-- Runbook, on a database where the merge of 04-05 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261205100000_refused_isbn.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Lossy only where an ISBN given back was proposed again: that refused edition keeps no ISBN
-- (the unique index allows one edition per ISBN); and an ISBN refused twice goes back to its
-- latest refusal only, the older ones keep none (review 04-05, P2-4). Every other refused
-- edition gets its ISBN back.

ALTER TABLE "BookEdition"
  DROP CONSTRAINT "BookEdition_refusedIsbn_refused",
  DROP CONSTRAINT "BookEdition_refused_releases_isbn";

UPDATE "BookEdition" e SET "isbn" = latest."refusedIsbn"
  FROM (
    SELECT DISTINCT ON ("refusedIsbn") "id", "refusedIsbn"
      FROM "BookEdition"
      WHERE "refusedIsbn" IS NOT NULL
      ORDER BY "refusedIsbn", "reviewedAt" DESC NULLS LAST, "id"
  ) latest
  WHERE e."id" = latest."id"
    AND NOT EXISTS (SELECT 1 FROM "BookEdition" o WHERE o."isbn" = latest."refusedIsbn");

ALTER TABLE "BookEdition" DROP COLUMN "refusedIsbn";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261205100000_refused_isbn';
