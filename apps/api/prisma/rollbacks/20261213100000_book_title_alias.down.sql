-- Reverse of migrations/20261213100000_book_title_alias (story 15-03). Not run by Prisma.
-- Runbook, on a database where the merge of 15-03 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261213100000_book_title_alias.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Lossy: every title alias, claim and voucher (the books, copies and audit lines stay).

-- Dropping a table drops its indexes (the claims' listingId and storeId, the aliases' trigram and link).
DROP TABLE "BookTitleAliasVoucher";
DROP TABLE "BookTitleAliasClaim";
DROP TABLE "BookTitleAlias";
DROP TYPE "BookTitleAliasSource";
DROP TYPE "BookTitleAliasKind";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261213100000_book_title_alias';
