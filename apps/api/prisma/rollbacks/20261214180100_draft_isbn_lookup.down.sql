-- Reverse of migrations/20261214180100_draft_isbn_lookup (story 15-07). Not run by Prisma.
-- Runbook, on a database where the merge of 15-07 is reverted (before 20261214180000's rollback):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261214180100_draft_isbn_lookup.down.sql
-- Lossy, and said so: open drafts forget what their lookup said; the studio asks again.

ALTER TABLE "ListingDraft" DROP COLUMN "isbnLookup";

DELETE FROM "_prisma_migrations" WHERE "migration_name" IN ('20261214180100_draft_isbn_lookup', '20261214091000_draft_isbn_lookup');
