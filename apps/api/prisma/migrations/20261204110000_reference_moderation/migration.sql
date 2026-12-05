-- A seller proposes a book missing from the catalogue (story 04-04, decided by the human on
-- 02/12/2026): the reference waits PENDING_REVIEW, seen only by the shop that proposed it, until
-- the admin's desk (story 04-05) approves or refuses it. Only an APPROVED work and edition are
-- public (catalog/in-stock-copies.ts). Every existing work and edition is the catalogue's own:
-- APPROVED. Additive; its reverse is prisma/rollbacks/20261204110000_reference_moderation.down.sql.

CREATE TYPE "ReferenceStatus" AS ENUM ('PENDING_REVIEW', 'APPROVED', 'REFUSED');

-- A proposed work carries the status of its first edition (both approved or refused together).
ALTER TABLE "Book" ADD COLUMN "status" "ReferenceStatus" NOT NULL DEFAULT 'APPROVED';

ALTER TABLE "BookEdition"
  ADD COLUMN "status" "ReferenceStatus" NOT NULL DEFAULT 'APPROVED',
  ADD COLUMN "proposedByStoreId" UUID,
  ADD COLUMN "submittedAt" TIMESTAMP(3),
  ADD COLUMN "reviewedAt" TIMESTAMP(3),
  ADD COLUMN "reviewedById" UUID,
  ADD COLUMN "reviewNote" TEXT,
  -- The most similar reference when proposed, and how similar: the desk's « Doublon possible (N %) ».
  ADD COLUMN "duplicateOfEditionId" UUID,
  ADD COLUMN "duplicateScore" INTEGER;

ALTER TABLE "BookEdition"
  -- A proposal names its shop and when it was sent, whatever writes it.
  ADD CONSTRAINT "BookEdition_pending_proposed" CHECK ("status" <> 'PENDING_REVIEW' OR ("proposedByStoreId" IS NOT NULL AND "submittedAt" IS NOT NULL)),
  ADD CONSTRAINT "BookEdition_reviewNote_length" CHECK ("reviewNote" IS NULL OR char_length("reviewNote") BETWEEN 1 AND 500),
  ADD CONSTRAINT "BookEdition_duplicateScore_range" CHECK ("duplicateScore" BETWEEN 0 AND 100),
  ADD CONSTRAINT "BookEdition_duplicate_other" CHECK ("duplicateOfEditionId" <> "id");

ALTER TABLE "BookEdition" ADD CONSTRAINT "BookEdition_proposedByStoreId_fkey" FOREIGN KEY ("proposedByStoreId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BookEdition" ADD CONSTRAINT "BookEdition_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BookEdition" ADD CONSTRAINT "BookEdition_duplicateOfEditionId_fkey" FOREIGN KEY ("duplicateOfEditionId") REFERENCES "BookEdition"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- The desk's queue, oldest first (story 04-05); a shop's own proposals (the sellers' search).
CREATE INDEX "BookEdition_status_submittedAt_idx" ON "BookEdition"("status", "submittedAt");
CREATE INDEX "BookEdition_proposedByStoreId_idx" ON "BookEdition"("proposedByStoreId");

-- The few references not approved: what the readers' seam leaves out, by id, without reading
-- every edition or work.
CREATE INDEX "Book_unapproved_idx" ON "Book"("id") WHERE ("status" <> 'APPROVED');
CREATE INDEX "BookEdition_unapproved_idx" ON "BookEdition"("id") WHERE ("status" <> 'APPROVED');

-- A reader finds a work by its editions' publishers and ISBNs (migration 20261202130000_book_editions):
-- from now on only by its approved editions', so a pending « autre édition » of an approved work
-- (its ISBN, its publisher) finds nothing until it is approved. The trigger also follows a
-- change of status (an approval, story 04-05). Every existing edition is approved: no text changes.
CREATE OR REPLACE FUNCTION public.binah_book_editions_text(work uuid)
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT string_agg(nullif(concat_ws(' ', e."publisher", e."isbn"), ''), ' ' ORDER BY e."createdAt", e."id")
    FROM public."BookEdition" e WHERE e."bookId" = work AND e."status" = 'APPROVED'::public."ReferenceStatus"
$$;

DROP TRIGGER "BookEdition_search_text" ON "BookEdition";
CREATE TRIGGER "BookEdition_search_text"
  AFTER INSERT OR DELETE OR UPDATE OF "bookId", "publisher", "isbn", "status" ON "BookEdition"
  FOR EACH ROW EXECUTE FUNCTION public.binah_book_editions_changed();
