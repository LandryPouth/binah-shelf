-- Reverse of migrations/20261214235500_cover_candidates (story 15-08). Not run by Prisma.
-- Runbook, on a database where the merge of 15-08 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261214235500_cover_candidates.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Lossy, and said so: the covers fetched but not yet published are forgotten (the next lookup
-- fetches them again). The catalogue's covers ("EditionCover", Cloudinary) are untouched.

DROP TABLE "CoverCandidate";
DROP TYPE "CoverFetchStatus";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261214235500_cover_candidates';
