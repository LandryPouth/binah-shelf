-- Reverse of migrations/20261214140000_book_edition_title_links (story 15-05). Not run by Prisma.
-- Runbook, on a database where the merge of 15-05 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261214140000_book_edition_title_links.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Lossy, and said so: which editions were looked up is forgotten. The titles the job wrote stay
-- (rows of "BookTitleAlias" with source OPEN_LIBRARY or WIKIDATA, story 15-03's table).

DROP INDEX "BookEdition_titleLinks_due_idx";
ALTER TABLE "BookEdition"
  DROP CONSTRAINT "BookEdition_titleLinks_attempts",
  DROP CONSTRAINT "BookEdition_titleLinks_dated",
  DROP CONSTRAINT "BookEdition_titleLinks_isbn",
  DROP COLUMN "titleLinksAttempts",
  DROP COLUMN "titleLinksCheckedAt",
  DROP COLUMN "titleLinksStatus";
DROP TYPE "TitleLinksStatus";

-- Last: forget the migration (and its name before the 14/12 rename), in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" IN ('20261214140000_book_edition_title_links', '20261213140000_book_edition_title_links');
