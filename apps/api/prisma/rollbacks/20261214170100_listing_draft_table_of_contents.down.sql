-- Reverse of migrations/20261214170100_listing_draft_table_of_contents (story 11-05). Not run by Prisma.
-- Runbook, on a database where the merge of 11-05 is reverted, before 20261214170000_seller_requests.down.sql:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261214170100_listing_draft_table_of_contents.down.sql
-- Lossy: a draft's table of contents becomes an ordinary photo of its draft (it stays among its pictures);
-- a later `prisma migrate deploy` applies it again.
ALTER TABLE "ListingDraft" DROP COLUMN IF EXISTS "tableOfContentsUploadId";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261214170100_listing_draft_table_of_contents';
