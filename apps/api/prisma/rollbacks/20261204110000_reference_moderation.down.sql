-- Reverse of migrations/20261204110000_reference_moderation (story 04-04). Not run by Prisma.
-- Runbook, on a database where the merge of 04-04 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261204110000_reference_moderation.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Not lossless: once the status is gone, a reference not approved would be public, so every copy
-- of one (with the readers' shelf rows that keep them), then its editions and the works left with
-- none, are deleted first. Approve the ones to keep before running it.

DELETE FROM "ShelfItem" WHERE "listingId" IN (
  SELECT l."id" FROM "Listing" l
    JOIN "BookEdition" e ON e."id" = l."editionId"
    JOIN "Book" b ON b."id" = l."bookId"
   WHERE e."status" <> 'APPROVED' OR b."status" <> 'APPROVED');
DELETE FROM "Listing" l USING "BookEdition" e, "Book" b
 WHERE e."id" = l."editionId" AND b."id" = l."bookId" AND (e."status" <> 'APPROVED' OR b."status" <> 'APPROVED');
DELETE FROM "BookEdition" e USING "Book" b WHERE b."id" = e."bookId" AND (e."status" <> 'APPROVED' OR b."status" <> 'APPROVED');
DELETE FROM "Book" b WHERE b."status" <> 'APPROVED' AND NOT EXISTS (SELECT 1 FROM "BookEdition" e WHERE e."bookId" = b."id");

-- The search text from every edition again (migration 20261202130000_book_editions).
DROP TRIGGER "BookEdition_search_text" ON "BookEdition";
CREATE OR REPLACE FUNCTION public.binah_book_editions_text(work uuid)
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT string_agg(nullif(concat_ws(' ', e."publisher", e."isbn"), ''), ' ' ORDER BY e."createdAt", e."id")
    FROM public."BookEdition" e WHERE e."bookId" = work
$$;
CREATE TRIGGER "BookEdition_search_text"
  AFTER INSERT OR DELETE OR UPDATE OF "bookId", "publisher", "isbn" ON "BookEdition"
  FOR EACH ROW EXECUTE FUNCTION public.binah_book_editions_changed();

DROP INDEX "Book_unapproved_idx";
DROP INDEX "BookEdition_unapproved_idx";
DROP INDEX "BookEdition_status_submittedAt_idx";
DROP INDEX "BookEdition_proposedByStoreId_idx";

ALTER TABLE "BookEdition"
  DROP CONSTRAINT "BookEdition_proposedByStoreId_fkey",
  DROP CONSTRAINT "BookEdition_reviewedById_fkey",
  DROP CONSTRAINT "BookEdition_duplicateOfEditionId_fkey",
  DROP CONSTRAINT "BookEdition_pending_proposed",
  DROP CONSTRAINT "BookEdition_reviewNote_length",
  DROP CONSTRAINT "BookEdition_duplicateScore_range",
  DROP CONSTRAINT "BookEdition_duplicate_other",
  DROP COLUMN "status",
  DROP COLUMN "proposedByStoreId",
  DROP COLUMN "submittedAt",
  DROP COLUMN "reviewedAt",
  DROP COLUMN "reviewedById",
  DROP COLUMN "reviewNote",
  DROP COLUMN "duplicateOfEditionId",
  DROP COLUMN "duplicateScore";

ALTER TABLE "Book" DROP COLUMN "status";

DROP TYPE "ReferenceStatus";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261204110000_reference_moderation';
