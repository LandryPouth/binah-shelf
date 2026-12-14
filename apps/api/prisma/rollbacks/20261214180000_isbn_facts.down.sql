-- Reverse of migrations/20261214180000_isbn_facts (story 15-07). Not run by Prisma.
-- Runbook, on a database where the merge of 15-07 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261214180000_isbn_facts.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Lossy, and said so: the facts read by ISBN, the shops' reports and the editions' provenance are
-- forgotten. The editions and works themselves keep the values written (corrections included).

DROP TABLE "IsbnFactsReport";
DROP TABLE "IsbnFacts";
ALTER TABLE "BookEdition"
  DROP CONSTRAINT "BookEdition_factsSourceId_shape",
  DROP COLUMN "factsSourceId",
  DROP COLUMN "factsSource";
DROP TYPE "IsbnFactsReportStatus";
DROP TYPE "IsbnFactsStatus";
DROP TYPE "BookFactsSource";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" IN ('20261214180000_isbn_facts', '20261214090000_isbn_facts');
