-- Story 15-07: the studio's draft keeps what the ISBN lookup said (`{ status, source }`), so a
-- draft reopened on another device shows the same locks without asking again. Null: none kept
-- (a draft from before this story: the studio looks its ISBN up when step 1 opens).
-- First named 20261214091000_draft_isbn_lookup; renamed after develop's 20261214160000_listing_draft,
-- which creates "ListingDraft". Idempotent: a database that applied it under its first name runs it
-- again as a no-op.
ALTER TABLE "ListingDraft" ADD COLUMN IF NOT EXISTS "isbnLookup" JSONB;
