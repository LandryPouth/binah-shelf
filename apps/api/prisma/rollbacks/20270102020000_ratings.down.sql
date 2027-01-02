-- Reverse of migrations/20270102020000_ratings (story 18-04). Not run by Prisma.
-- Runbook, when the merge of 18-04 is reverted: run it once the reverted code is up (that code never
-- reads "Rating"), in one transaction:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20270102020000_ratings.down.sql
-- The last statement deletes the migration's `_prisma_migrations` row, so a later `prisma migrate
-- deploy` applies it again.
-- Lossy, and said so: every rating goes, its comment and the shop's answer with it. The journal's
-- « Commentaire masqué » lines stay.

DROP TABLE "Rating";
DROP TYPE "RatingTag";
DROP TYPE "RatingSide";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20270102020000_ratings';
