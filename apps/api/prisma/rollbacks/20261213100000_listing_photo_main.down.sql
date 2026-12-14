-- Reverse of migrations/20261213100000_listing_photo_main (story 15-02). Not run by Prisma.
-- Runbook, on a database where the merge of 15-02 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261213100000_listing_photo_main.down.sql
-- Lossy on purpose: which photo was chosen as main is forgotten. `Listing.photoUrl` is put back to
-- each copy's first photo by position (the rule before this story), so cards keep a photo that exists.

UPDATE "Listing" l SET "photoUrl" = p."url"
  FROM "ListingPhoto" p
  WHERE p."listingId" = l."id"
    AND p."position" = (SELECT min(q."position") FROM "ListingPhoto" q WHERE q."listingId" = l."id")
    AND l."photoUrl" IS DISTINCT FROM p."url";
DROP INDEX "ListingPhoto_one_main";
ALTER TABLE "ListingPhoto" DROP COLUMN "isMain";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261213100000_listing_photo_main';
