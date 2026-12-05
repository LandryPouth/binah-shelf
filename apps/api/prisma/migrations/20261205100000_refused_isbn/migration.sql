-- The desk refuses a proposed reference (story 04-05, criterion added after 04-04's review round 1):
-- a refused edition gives its ISBN back, so the real book can be proposed again later. The ISBN
-- moves to "refusedIsbn", which only the desk reads. Additive; its reverse is
-- prisma/rollbacks/20261205100000_refused_isbn.down.sql.

ALTER TABLE "BookEdition" ADD COLUMN "refusedIsbn" TEXT;

-- No refusal has been decided before this story (the desk did not exist), but any refused row
-- written by hand gives its ISBN back the same way.
UPDATE "BookEdition" SET "refusedIsbn" = "isbn", "isbn" = NULL WHERE "status" = 'REFUSED' AND "isbn" IS NOT NULL;

ALTER TABLE "BookEdition"
  -- A refused edition holds no ISBN: the unique index never blocks the real book's proposal.
  ADD CONSTRAINT "BookEdition_refused_releases_isbn" CHECK ("status" <> 'REFUSED' OR "isbn" IS NULL),
  -- The ISBN it gave back, only on a refused edition: 13 digits, as "isbn" is stored.
  ADD CONSTRAINT "BookEdition_refusedIsbn_refused" CHECK ("refusedIsbn" IS NULL OR ("status" = 'REFUSED' AND "refusedIsbn" ~ '^[0-9]{13}$'));
