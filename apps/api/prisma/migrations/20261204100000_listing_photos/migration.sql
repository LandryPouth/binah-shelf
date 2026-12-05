-- A copy's photos (story 04-03, decided by the human on 02/12/2026): 1 to 6, ordered, the first is
-- the main one (`Listing.photoUrl`). A seller's browser sends each photo straight to Cloudinary
-- with parameters the API signed (`PhotoUpload`, PENDING), then the API checks Cloudinary's signed
-- answer and its own report of the asset (READY); a listing then takes its ready uploads in order
-- (`ListingPhoto`). Its reverse is prisma/rollbacks/20261204100000_listing_photos.down.sql.

-- CreateEnum
CREATE TYPE "PhotoUploadStatus" AS ENUM ('PENDING', 'READY', 'DISCARDED');

-- CreateTable
CREATE TABLE "PhotoUpload" (
    "id" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "publicId" TEXT NOT NULL,
    "status" "PhotoUploadStatus" NOT NULL DEFAULT 'PENDING',
    "bytes" INTEGER,
    "format" TEXT,
    "width" INTEGER,
    "height" INTEGER,
    "version" BIGINT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readyAt" TIMESTAMP(3),
    "discardedAt" TIMESTAMP(3),
    "cleanupFailedAt" TIMESTAMP(3),

    CONSTRAINT "PhotoUpload_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ListingPhoto" (
    "id" UUID NOT NULL,
    "listingId" UUID NOT NULL,
    "uploadId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "url" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ListingPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PhotoUpload_publicId_key" ON "PhotoUpload"("publicId");

-- CreateIndex
CREATE INDEX "PhotoUpload_storeId_createdAt_idx" ON "PhotoUpload"("storeId", "createdAt");

-- CreateIndex
CREATE INDEX "PhotoUpload_status_createdAt_idx" ON "PhotoUpload"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ListingPhoto_uploadId_key" ON "ListingPhoto"("uploadId");

-- CreateIndex
CREATE UNIQUE INDEX "ListingPhoto_listingId_position_key" ON "ListingPhoto"("listingId", "position");

-- AddForeignKey
ALTER TABLE "PhotoUpload" ADD CONSTRAINT "PhotoUpload_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListingPhoto" ADD CONSTRAINT "ListingPhoto_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListingPhoto" ADD CONSTRAINT "ListingPhoto_uploadId_fkey" FOREIGN KEY ("uploadId") REFERENCES "PhotoUpload"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Cloudinary's report, written together on confirm: a ready upload has all of it.
ALTER TABLE "PhotoUpload"
  ADD CONSTRAINT "PhotoUpload_ready_reported" CHECK (
    "status" <> 'READY'
    OR ("bytes" IS NOT NULL AND "format" IS NOT NULL AND "width" IS NOT NULL AND "height" IS NOT NULL
        AND "version" IS NOT NULL AND "readyAt" IS NOT NULL)
  ),
  -- A removed or refused upload says when (its ticket may be used for an hour after).
  ADD CONSTRAINT "PhotoUpload_discarded_dated" CHECK ("status" <> 'DISCARDED' OR "discardedAt" IS NOT NULL),
  -- At most 10 MB, stored (the API refuses and destroys anything larger before it is ready).
  ADD CONSTRAINT "PhotoUpload_bytes_max" CHECK ("bytes" IS NULL OR "bytes" BETWEEN 1 AND 10485760);

-- Six places at most per copy (0 to 5, one photo each: ListingPhoto_listingId_position_key), and
-- the delivery URL the shape of Listing_photoUrl_allowed (an uploaded image of a Cloudinary cloud,
-- strict charset, no `..`, 512 characters at most); no seed file: a seller's photo is always uploaded.
ALTER TABLE "ListingPhoto"
  ADD CONSTRAINT "ListingPhoto_position_range" CHECK ("position" BETWEEN 0 AND 5),
  ADD CONSTRAINT "ListingPhoto_url_allowed" CHECK (
    char_length("url") <= 512
    AND strpos("url", '..') = 0
    AND "url" ~ '^https://res\.cloudinary\.com/[a-z0-9_-]+/image/upload/[A-Za-z0-9/_.,-]+$'
  );
