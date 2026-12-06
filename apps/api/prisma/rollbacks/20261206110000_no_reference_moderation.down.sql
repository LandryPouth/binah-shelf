-- Reverse of migrations/20261206110000_no_reference_moderation (story 04-08). Not run by Prisma.
-- Runbook, on a database where the merge of 04-08 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261206110000_no_reference_moderation.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Lossy: the columns, enum, indexes and CHECKs of 20261204110000_reference_moderation and
-- 20261205100000_refused_isbn come back with every work and edition APPROVED. Pending states,
-- refusal reasons, the ISBNs refused editions had set aside ("refusedIsbn"), reviewers, duplicate
-- hints and the refused rows the migration deleted do not come back (the AuditEntry lines still name the past decisions). Restore them from a dump taken
-- before the migration if ever needed.

CREATE TYPE "ReferenceStatus" AS ENUM ('PENDING_REVIEW', 'APPROVED', 'REFUSED');

ALTER TABLE "Book" ADD COLUMN "status" "ReferenceStatus" NOT NULL DEFAULT 'APPROVED';

ALTER TABLE "BookEdition"
  ADD COLUMN "status" "ReferenceStatus" NOT NULL DEFAULT 'APPROVED',
  ADD COLUMN "submittedAt" TIMESTAMP(3),
  ADD COLUMN "reviewedAt" TIMESTAMP(3),
  ADD COLUMN "reviewedById" UUID,
  ADD COLUMN "reviewNote" TEXT,
  ADD COLUMN "refusedIsbn" TEXT,
  ADD COLUMN "duplicateOfEditionId" UUID,
  ADD COLUMN "duplicateScore" INTEGER;

ALTER TABLE "BookEdition"
  ADD CONSTRAINT "BookEdition_pending_proposed" CHECK ("status" <> 'PENDING_REVIEW' OR ("proposedByStoreId" IS NOT NULL AND "submittedAt" IS NOT NULL)),
  ADD CONSTRAINT "BookEdition_reviewNote_length" CHECK ("reviewNote" IS NULL OR char_length("reviewNote") BETWEEN 1 AND 500),
  ADD CONSTRAINT "BookEdition_duplicateScore_range" CHECK ("duplicateScore" BETWEEN 0 AND 100),
  ADD CONSTRAINT "BookEdition_duplicate_other" CHECK ("duplicateOfEditionId" <> "id"),
  ADD CONSTRAINT "BookEdition_refused_releases_isbn" CHECK ("status" <> 'REFUSED' OR "isbn" IS NULL),
  ADD CONSTRAINT "BookEdition_refusedIsbn_refused" CHECK ("refusedIsbn" IS NULL OR ("status" = 'REFUSED' AND "refusedIsbn" ~ '^[0-9]{13}$'));

ALTER TABLE "BookEdition" ADD CONSTRAINT "BookEdition_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BookEdition" ADD CONSTRAINT "BookEdition_duplicateOfEditionId_fkey" FOREIGN KEY ("duplicateOfEditionId") REFERENCES "BookEdition"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "BookEdition_status_submittedAt_idx" ON "BookEdition"("status", "submittedAt");
CREATE INDEX "Book_unapproved_idx" ON "Book"("id") WHERE ("status" <> 'APPROVED');
CREATE INDEX "BookEdition_unapproved_idx" ON "BookEdition"("id") WHERE ("status" <> 'APPROVED');

-- The search text from the approved editions only, the trigger following a change of status
-- (as 20261204110000_reference_moderation left it). Every edition is approved: no text changes.
DROP TRIGGER "BookEdition_search_text" ON "BookEdition";
CREATE OR REPLACE FUNCTION public.binah_book_editions_text(work uuid)
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT string_agg(nullif(concat_ws(' ', e."publisher", e."isbn"), ''), ' ' ORDER BY e."createdAt", e."id")
    FROM public."BookEdition" e WHERE e."bookId" = work AND e."status" = 'APPROVED'::public."ReferenceStatus"
$$;
CREATE TRIGGER "BookEdition_search_text"
  AFTER INSERT OR DELETE OR UPDATE OF "bookId", "publisher", "isbn", "status" ON "BookEdition"
  FOR EACH ROW EXECUTE FUNCTION public.binah_book_editions_changed();

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261206110000_no_reference_moderation';
