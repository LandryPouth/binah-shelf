-- Story 15-01 (« De vraies couvertures, trouvées par l'ISBN »): the cover of an edition, found by its
-- ISBN-13 at Open Library and copied once to Cloudinary, and the seller's choice to show it on a copy.
--
-- Keyed by the ISBN-13, not a column of "BookEdition": a seller types an ISBN the catalogue does not
-- hold yet, and the form shows its cover before the edition exists (the edition is created when the
-- copy is). "BookEdition"."isbn" is unique, so an edition with an ISBN has at most one row here, read
-- by that ISBN. No foreign key for the same reason: the row may come first.
--
-- FOUND: a valid cover, copied to Cloudinary (`url`, `publicId`, its provenance and size).
-- NONE: no valid cover at Open Library; looked up again after 30 days.
-- REMOVED: taken down by an admin; never looked up again.

CREATE TYPE "CoverStatus" AS ENUM ('FOUND', 'NONE', 'REMOVED');
CREATE TYPE "CoverSource" AS ENUM ('OPEN_LIBRARY');

CREATE TABLE "EditionCover" (
  "isbn" TEXT NOT NULL,
  "status" "CoverStatus" NOT NULL,
  "source" "CoverSource",
  "sourceId" TEXT,
  "url" TEXT,
  "publicId" TEXT,
  "width" INTEGER,
  "height" INTEGER,
  "checkedAt" TIMESTAMP(3) NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EditionCover_pkey" PRIMARY KEY ("isbn"),
  CONSTRAINT "EditionCover_isbn_13" CHECK ("isbn" ~ '^97[89][0-9]{10}$'),
  -- A FOUND cover has its copy, its provenance and its size; the others have no copy.
  CONSTRAINT "EditionCover_found_complete" CHECK (
    ("status" = 'FOUND' AND "url" IS NOT NULL AND "publicId" IS NOT NULL AND "source" IS NOT NULL
      AND "sourceId" IS NOT NULL AND "width" > 0 AND "height" > 0)
    OR ("status" <> 'FOUND' AND "url" IS NULL)
  ),
  -- The shape of ListingPhoto_url_allowed: an uploaded image of a Cloudinary cloud.
  CONSTRAINT "EditionCover_url_allowed" CHECK (
    "url" IS NULL OR (
      char_length("url") <= 512
      AND strpos("url", '..') = 0
      AND "url" ~ '^https://res\.cloudinary\.com/[a-z0-9_-]+/image/upload/[A-Za-z0-9/_.,-]+$'
    )
  ),
  CONSTRAINT "EditionCover_sourceId_digits" CHECK ("sourceId" IS NULL OR "sourceId" ~ '^[0-9]{1,12}$')
);

-- « Utiliser cette couverture »: the copy shows its edition's cover when it has no photo of its own,
-- and may be published without a photo while that cover is FOUND. Existing copies all have a photo.
ALTER TABLE "Listing" ADD COLUMN "useEditionCover" BOOLEAN NOT NULL DEFAULT false;
