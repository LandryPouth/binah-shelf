-- Story 15-05 (« Les titres trouvés dans les sources ouvertes »): whether an edition's titles in
-- other languages were looked up at Open Library and Wikidata by its ISBN-13, and when.
--
-- NULL: never queued. Editions that exist before this story stay NULL: no backfill (a later idea).
-- UNKNOWN: to look up at the next run: queued by a seller's create or edit (no date yet), or a
--   lookup that could not end (budget spent, timeout, server error; dated).
-- NONE: looked up, no sure link written; looked up again 30 days after its date.
-- FOUND: looked up, a sure link written; never looked up again.
-- titleLinksAttempts: lookups in a row that could not end; past the second, an UNKNOWN edition
--   waits 2^(attempts - 1) minutes, at most a day (back to 0 once FOUND, NONE or queued again).

CREATE TYPE "TitleLinksStatus" AS ENUM ('FOUND', 'NONE', 'UNKNOWN');

ALTER TABLE "BookEdition"
  ADD COLUMN "titleLinksStatus" "TitleLinksStatus",
  ADD COLUMN "titleLinksCheckedAt" TIMESTAMP(3),
  ADD COLUMN "titleLinksAttempts" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "BookEdition_titleLinks_attempts" CHECK ("titleLinksAttempts" >= 0),
  -- Only an edition with an ISBN is looked up (an ISBN given up goes back to NULL with it).
  ADD CONSTRAINT "BookEdition_titleLinks_isbn" CHECK ("titleLinksStatus" IS NULL OR "isbn" IS NOT NULL),
  -- A finished lookup has its date; a queued one may not have one yet.
  ADD CONSTRAINT "BookEdition_titleLinks_dated" CHECK ("titleLinksStatus" IS NULL OR "titleLinksStatus" = 'UNKNOWN' OR "titleLinksCheckedAt" IS NOT NULL);

-- The job's queue: the editions it may take (FOUND and never-queued ones are never read).
CREATE INDEX "BookEdition_titleLinks_due_idx" ON "BookEdition" ("titleLinksCheckedAt")
  WHERE "titleLinksStatus" IN ('UNKNOWN', 'NONE');
