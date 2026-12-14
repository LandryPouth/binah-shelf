-- Reverse of migrations/20261214170000_seller_requests (story 11-05). Not run by Prisma.
-- Runbook, on a database where the merge of 11-05 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261214170000_seller_requests.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Lossy, and said so: answers keep their price but lose their condition, availability and book;
-- a request an answer linked stays linked (11-04's column); a table-of-contents photo becomes an
-- ordinary photo of its copy, or of its draft (it stays among its pictures); the shops' last visit of « Demandes » is dropped.

ALTER TABLE "RequestAnswer" DROP CONSTRAINT "RequestAnswer_offer_both";
ALTER TABLE "RequestAnswer" DROP CONSTRAINT "RequestAnswer_bookId_fkey";
DROP INDEX "RequestAnswer_bookId_idx";
ALTER TABLE "RequestAnswer" DROP COLUMN "availability", DROP COLUMN "bookId", DROP COLUMN "condition";
DROP INDEX "ListingPhoto_one_table_of_contents";
ALTER TABLE "ListingPhoto" DROP COLUMN "kind";
ALTER TABLE "ListingDraft" DROP COLUMN "tableOfContentsUploadId";
DROP TABLE "RequestVisit";
DROP TYPE "AnswerAvailability";
DROP TYPE "ListingPhotoKind";
DELETE FROM "_prisma_migrations" WHERE "migration_name" IN ('20261214170000_seller_requests', '20261214120000_seller_requests');
