-- Reverse of migrations/20261231210000_pricing_setting (story 08-12). Not run by Prisma.
-- Runbook: the old code reads the rates from the env only. FIRST copy the current ones into
-- COMMISSION_RATE_BPS and PROVIDER_FEE_BPS (the SELECT below prints them; no row: nothing to copy).
-- A reader's share other than 10 000 (100 %) is lost: the old code puts the whole fee on the reader.
-- Stop the API, then
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261231210000_pricing_setting.down.sql
-- then start the old code. Orders keep their own rates and fees; the journal keeps every change.

SELECT "commissionRateBps", "providerFeeBps", "buyerShareBps" FROM "PricingSetting" ORDER BY "position" DESC LIMIT 1;

DROP TABLE "PricingSetting";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261231210000_pricing_setting';
