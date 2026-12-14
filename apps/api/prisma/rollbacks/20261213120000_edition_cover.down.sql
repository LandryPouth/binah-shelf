-- Reverse of migrations/20261213120000_edition_cover (story 15-01). Not run by Prisma.
-- Runbook, on a database where the merge of 15-01 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261213120000_edition_cover.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Lossy, and said so: the covers found (their Cloudinary copies stay, under <CLOUDINARY_FOLDER>/covers,
-- to destroy by hand if wanted) and the sellers' « Utiliser cette couverture » are dropped. A copy
-- published with the cover alone and no photo stays published and shows the generated cover: before
-- running it, list them with
--   SELECT "id" FROM "Listing" WHERE "status" = 'PUBLISHED' AND "photoUrl" IS NULL;

ALTER TABLE "Listing" DROP COLUMN "useEditionCover";
DROP TABLE "EditionCover";
DROP TYPE "CoverSource";
DROP TYPE "CoverStatus";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261213120000_edition_cover';
