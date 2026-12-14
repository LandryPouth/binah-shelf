-- Reverse of migrations/20261215020000_listing_reports (story 10-05). Not run by Prisma.
-- Runbook, when the merge of 10-05 is reverted: run it once the reverted code is up (that code never
-- reads "ListingReport"), in one transaction:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261215020000_listing_reports.down.sql
-- The last statement deletes the migration's `_prisma_migrations` row, so a later `prisma migrate
-- deploy` applies it again.
-- Lossy, and said so: every report goes, open or closed. Copies the owner removed from a report stay
-- REMOVED (story 10-04: their « Retirer » line stays in the journal, as do the « Ignorer » lines).

DROP TABLE "ListingReport";
DROP TYPE "ListingReportOutcome";
DROP TYPE "ListingReportReason";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261215020000_listing_reports';
