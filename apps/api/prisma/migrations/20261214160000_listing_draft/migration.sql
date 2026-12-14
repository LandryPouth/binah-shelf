-- Story 15-06 (« Un seul studio, et un brouillon qui s'enregistre tout seul »): a copy being written in
-- the studio, saved as it is typed. A new copy (`listingId` null) or the open change of an existing copy
-- (one at most: the unique index, NULLs apart). Half filled is allowed, so the book and the copy are
-- `jsonb` with the create body's shapes, every field optional; the API checks each field's shape and
-- says what is missing before « Publier », which applies the draft and deletes this row.
-- Private to its shop: no reader route reads this table.

-- Renamed from 20261213140000_listing_draft when develop's later migrations landed first (14/12): a
-- database that applied the old name already has all of this, so every statement is idempotent.

CREATE TABLE IF NOT EXISTS "ListingDraft" (
  "id" UUID NOT NULL,
  "storeId" UUID NOT NULL,
  "createdBy" UUID NOT NULL,
  "listingId" UUID,
  "book" JSONB NOT NULL DEFAULT '{}',
  "fromEditionId" UUID,
  "copy" JSONB NOT NULL DEFAULT '{}',
  "photoUploadIds" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  "mainUploadId" UUID,
  "useEditionCover" BOOLEAN NOT NULL DEFAULT false,
  "otherTitle" JSONB,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ListingDraft_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ListingDraft_book_object" CHECK (jsonb_typeof("book") = 'object'),
  CONSTRAINT "ListingDraft_copy_object" CHECK (jsonb_typeof("copy") = 'object'),
  CONSTRAINT "ListingDraft_otherTitle_object" CHECK ("otherTitle" IS NULL OR jsonb_typeof("otherTitle") = 'object'),
  CONSTRAINT "ListingDraft_revision_positive" CHECK ("revision" >= 1),
  -- The photo rule's ceiling (6), as on a copy.
  CONSTRAINT "ListingDraft_photos_max" CHECK (cardinality("photoUploadIds") <= 6)
);

CREATE UNIQUE INDEX IF NOT EXISTS "ListingDraft_listingId_key" ON "ListingDraft"("listingId");
CREATE INDEX IF NOT EXISTS "ListingDraft_storeId_updatedAt_idx" ON "ListingDraft"("storeId", "updatedAt");
-- The daily photo cleanup asks whether a draft still holds an upload.
CREATE INDEX IF NOT EXISTS "ListingDraft_photoUploadIds_idx" ON "ListingDraft" USING GIN ("photoUploadIds");

DO $$ BEGIN
  ALTER TABLE "ListingDraft" ADD CONSTRAINT "ListingDraft_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "ListingDraft" ADD CONSTRAINT "ListingDraft_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "ListingDraft" ADD CONSTRAINT "ListingDraft_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
