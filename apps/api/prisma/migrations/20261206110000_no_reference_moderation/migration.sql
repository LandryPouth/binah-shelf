-- No more review of book sheets (story 04-08, decided by the owner on 05/12/2026): a reference is
-- published at once, every seller sees every reference, and the admin's desk loses « Fiches livres ».
-- One transaction, written out: Prisma sends the file without one, so a failure half-way would
-- otherwise leave the catalogue half-migrated. Its reverse, lossy, is
-- prisma/rollbacks/20261206110000_no_reference_moderation.down.sql.
-- The past decisions' AuditEntry lines (REFERENCE_*) stay: they are history.

BEGIN;

-- The search text counts every edition again (it counted only the approved ones since
-- 20261204110000_reference_moderation): the trigger stops watching "status" before it goes.
DROP TRIGGER IF EXISTS "BookEdition_search_text" ON "BookEdition";
CREATE OR REPLACE FUNCTION public.binah_book_editions_text(work uuid)
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT string_agg(nullif(concat_ws(' ', e."publisher", e."isbn"), ''), ' ' ORDER BY e."createdAt", e."id")
    FROM public."BookEdition" e WHERE e."bookId" = work
$$;

-- 1. A PENDING_REVIEW work or edition becomes an ordinary reference: nothing to write, its status
--    goes with the column (step 4). Its PUBLISHED copies are public at once when in stock, in an
--    approved shop (catalog/in-stock-copies.ts); its drafts and withdrawn copies stay hidden.

-- 2. A REFUSED edition with no copy is deleted (no shelf points to an edition, only to a copy).
--    The works it leaves are remembered for step 3.
CREATE TEMPORARY TABLE "_emptied_work" ("id" UUID PRIMARY KEY) ON COMMIT DROP;
WITH deleted AS (
  DELETE FROM "BookEdition" e
   WHERE e."status" = 'REFUSED'
     AND NOT EXISTS (SELECT 1 FROM "Listing" l WHERE l."editionId" = e."id")
  RETURNING e."bookId"
)
INSERT INTO "_emptied_work" ("id") SELECT DISTINCT "bookId" FROM deleted;

--    A REFUSED edition with copies is kept as an ordinary edition, with no ISBN: its refused ISBN
--    is not given back (decided on 06/12/2026, review of story 04-08). A refusal often meant a
--    wrong ISBN, and given back it could hold a real book's ISBN with no desk left to free it; the
--    shop types it again in « Modifier le livre », under story 04-07's checks. Its copies keep their
--    status: a draft stays a draft until its shop publishes it.
ALTER TABLE "BookEdition"
  DROP CONSTRAINT "BookEdition_refusedIsbn_refused",
  DROP CONSTRAINT "BookEdition_refused_releases_isbn";

-- 3. A REFUSED work left with no edition is deleted, and so is a work whose editions were all
--    deleted in step 2. A work with no edition has no copy (a copy names an edition of its work).
DELETE FROM "Book" b
 WHERE (b."status" = 'REFUSED' OR b."id" IN (SELECT "id" FROM "_emptied_work"))
   AND NOT EXISTS (SELECT 1 FROM "BookEdition" e WHERE e."bookId" = b."id");

-- 4. The moderation leaves the schema. "proposedByStoreId" stays: the provenance (story 04-07).
DROP INDEX "Book_unapproved_idx";
DROP INDEX "BookEdition_unapproved_idx";
DROP INDEX "BookEdition_status_submittedAt_idx";

ALTER TABLE "BookEdition"
  DROP CONSTRAINT "BookEdition_reviewedById_fkey",
  DROP CONSTRAINT "BookEdition_duplicateOfEditionId_fkey",
  DROP CONSTRAINT "BookEdition_pending_proposed",
  DROP CONSTRAINT "BookEdition_reviewNote_length",
  DROP CONSTRAINT "BookEdition_duplicateScore_range",
  DROP CONSTRAINT "BookEdition_duplicate_other",
  DROP COLUMN "status",
  DROP COLUMN "submittedAt",
  DROP COLUMN "reviewedAt",
  DROP COLUMN "reviewedById",
  DROP COLUMN "reviewNote",
  DROP COLUMN "refusedIsbn",
  DROP COLUMN "duplicateOfEditionId",
  DROP COLUMN "duplicateScore";

ALTER TABLE "Book" DROP COLUMN "status";

DROP TYPE "ReferenceStatus";

CREATE TRIGGER "BookEdition_search_text"
  AFTER INSERT OR DELETE OR UPDATE OF "bookId", "publisher", "isbn" ON "BookEdition"
  FOR EACH ROW EXECUTE FUNCTION public.binah_book_editions_changed();

-- The formerly pending and refused editions' publishers and ISBNs join the search text: only the
-- works with an edition carrying one can change, and only those whose text does are written.
UPDATE "Book" b SET "editionsText" = public.binah_book_editions_text(b."id")
 WHERE EXISTS (SELECT 1 FROM "BookEdition" e
                WHERE e."bookId" = b."id" AND nullif(concat_ws(' ', e."publisher", e."isbn"), '') IS NOT NULL)
   AND b."editionsText" IS DISTINCT FROM public.binah_book_editions_text(b."id");

COMMIT;
