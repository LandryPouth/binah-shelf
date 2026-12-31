-- Rollback of migration 20261231213100_title_vouchers_and_found_books (story 15-12): the two columns
-- go. Lost: which vouchers a published copy wrote, and the printings each found request was found with.
-- Run it after 20261231213200's, whose functions read "publishedAt": refused while they exist.
-- Not run by Prisma. On a database where the merge of 15-12 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/rollbacks/20261231213100_title_vouchers_and_found_books.down.sql
-- One transaction of its own: refused (a lock not had within 5 s, any error), it changes nothing.

BEGIN;

SET LOCAL lock_timeout = '5s';

-- The pair functions name no column they depend on (bodies are text): dropping would leave them broken.
DO $$
BEGIN
  IF to_regprocedure('public.binah_title_pairs(text[])') IS NOT NULL THEN
    RAISE EXCEPTION 'Run 20261231213200_one_book_two_titles.down.sql first: the pair functions still read "publishedAt".';
  END IF;
END
$$;

ALTER TABLE "BookTitleAliasVoucher" DROP COLUMN "publishedAt";
ALTER TABLE "BookRequest" DROP COLUMN "foundBookIds";

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261231213100_title_vouchers_and_found_books';

COMMIT;
