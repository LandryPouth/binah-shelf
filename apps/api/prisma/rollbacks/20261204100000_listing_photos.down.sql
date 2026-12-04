-- Reverse of migrations/20261204100000_listing_photos (story 04-03). Not run by Prisma.
-- Runbook, on a database where the merge of 04-03 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261204100000_listing_photos.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Not lossless: the order of a copy's photos and the upload records are dropped; `Listing.photoUrl`
-- keeps each copy's main photo. The assets stay at Cloudinary under <CLOUDINARY_FOLDER>/listings:
-- list them first (`cld admin resources type=upload prefix=<CLOUDINARY_FOLDER>/listings/`) and
-- delete the ones no `Listing.photoUrl` names, by hand.

DROP TABLE "ListingPhoto";
DROP TABLE "PhotoUpload";
DROP TYPE "PhotoUploadStatus";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261204100000_listing_photos';
