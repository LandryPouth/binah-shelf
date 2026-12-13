-- Story 15-02: the seller chooses a copy's main photo.
-- At most one main photo per copy, enforced by a partial unique index; no choice = the first by position.
ALTER TABLE "ListingPhoto" ADD COLUMN "isMain" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "ListingPhoto_one_main" ON "ListingPhoto" ("listingId") WHERE "isMain";
