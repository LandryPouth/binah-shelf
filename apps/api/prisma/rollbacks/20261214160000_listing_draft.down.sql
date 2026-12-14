-- Reverse of migrations/20261214160000_listing_draft (story 15-06). Not run by Prisma.
-- Runbook, on a database where the merge of 15-06 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261214160000_listing_draft.down.sql
-- Lossy on purpose: every open draft is forgotten (new copies never published, changes never published).
-- Published copies are untouched. Uploads the drafts held are left to the daily photo cleanup, which
-- discards them once older than a day (the rule before this story).

DROP TABLE "ListingDraft";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" IN ('20261214160000_listing_draft', '20261213140000_listing_draft');
