-- Story 11-05: the shops' « Demandes » (answer's condition, availability and book; the shop’s last visit of « Demandes »)
-- and the copy's table-of-contents photo. Rollback: prisma/rollbacks/20261214170000_seller_requests.down.sql.

-- Renamed from 20261214120000_seller_requests when develop's later migrations landed first
-- (14/12): a database that applied the old name already has all of this, so every statement is
-- idempotent.

DO $$ BEGIN
  CREATE TYPE "ListingPhotoKind" AS ENUM ('PHOTO', 'TABLE_OF_CONTENTS');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "AnswerAvailability" AS ENUM ('IN_SHOP', 'ORDER_7_DAYS', 'ORDER_15_DAYS');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "ListingPhoto" ADD COLUMN IF NOT EXISTS "kind" "ListingPhotoKind" NOT NULL DEFAULT 'PHOTO';

-- The studio's draft (15-06) holds its table of contents among its photos (so the photo cleanup
-- keeps it) and names it here.
ALTER TABLE "ListingDraft" ADD COLUMN IF NOT EXISTS "tableOfContentsUploadId" UUID;

ALTER TABLE "RequestAnswer" ADD COLUMN IF NOT EXISTS "availability" "AnswerAvailability",
ADD COLUMN IF NOT EXISTS "bookId" UUID,
ADD COLUMN IF NOT EXISTS "condition" "BookCondition";

CREATE TABLE IF NOT EXISTS "RequestVisit" (
    "storeId" UUID NOT NULL,
    "seenAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RequestVisit_pkey" PRIMARY KEY ("storeId")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ListingPhoto_one_table_of_contents" ON "ListingPhoto"("listingId") WHERE ("kind" = 'TABLE_OF_CONTENTS');

CREATE INDEX IF NOT EXISTS "RequestAnswer_bookId_idx" ON "RequestAnswer"("bookId");

DO $$ BEGIN
  ALTER TABLE "RequestAnswer" ADD CONSTRAINT "RequestAnswer_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "RequestVisit" ADD CONSTRAINT "RequestVisit_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- An answer of 11-05 carries both its condition and its availability; one of 11-01 neither.
DO $$ BEGIN
  ALTER TABLE "RequestAnswer" ADD CONSTRAINT "RequestAnswer_offer_both" CHECK (("condition" IS NULL) = ("availability" IS NULL));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
