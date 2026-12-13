-- Story 15-07: the studio's draft keeps what the ISBN lookup said (`{ status, source }`), so a
-- draft reopened on another device shows the same locks without asking again. Null: none kept
-- (a draft from before this story: the studio looks its ISBN up when step 1 opens).
ALTER TABLE "ListingDraft" ADD COLUMN "isbnLookup" JSONB;
