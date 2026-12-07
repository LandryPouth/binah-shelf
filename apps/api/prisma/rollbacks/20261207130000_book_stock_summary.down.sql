-- Reverse of migrations/20261207130000_book_stock_summary (story 05-06). Not run by Prisma.
-- Runbook, on a database where the merge of 05-06 is reverted (the search back on the grouping):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261207130000_book_stock_summary.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again (and backfills it again).
-- Lossless: the summary is derived from "Listing" and "Store", which are untouched.

DROP TRIGGER IF EXISTS "Listing_stock_summary_insert" ON "Listing";
DROP TRIGGER IF EXISTS "Listing_stock_summary_update" ON "Listing";
DROP TRIGGER IF EXISTS "Listing_stock_summary_delete" ON "Listing";
DROP TRIGGER IF EXISTS "Store_stock_summary" ON "Store";
DROP TRIGGER IF EXISTS "Book_stock_summary" ON "Book";
DROP FUNCTION IF EXISTS public.binah_listing_stock_changed();
DROP FUNCTION IF EXISTS public.binah_store_stock_changed();
DROP FUNCTION IF EXISTS public.binah_book_stock_changed();
DROP FUNCTION IF EXISTS public.binah_lock_book_stock(uuid[]);
DROP FUNCTION IF EXISTS public.binah_refresh_book_stock(uuid[]);
DROP FUNCTION IF EXISTS public.binah_lock_book_keys(uuid[]);
DROP TABLE IF EXISTS "BookOfferSummary";
DROP TABLE IF EXISTS "BookStockSummary";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261207130000_book_stock_summary';
