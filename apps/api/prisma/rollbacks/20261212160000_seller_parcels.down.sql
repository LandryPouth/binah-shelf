-- Reverse of migrations/20261212160000_seller_parcels (story 07-06). Not run by Prisma.
-- Runbook, on a database where the merge of 07-06 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261212160000_seller_parcels.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Lossy: paid orders keep their status but lose when they were paid and accepted, their deadline
-- and their commission rate (the stock sales stay: they are movements). While an order is paid,
-- the rollback stops unless the operator confirms that loss in the same transaction:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -c "SET LOCAL binah.confirm_payment_facts_loss = 'yes'" -f prisma/rollbacks/20261212160000_seller_parcels.down.sql

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Order" WHERE "paidAt" IS NOT NULL)
     AND current_setting('binah.confirm_payment_facts_loss', true) IS DISTINCT FROM 'yes' THEN
    RAISE EXCEPTION 'Orders hold payment facts: rerun with SET LOCAL binah.confirm_payment_facts_loss = ''yes'' to drop them';
  END IF;
END $$;

ALTER TABLE "Order" DROP CONSTRAINT "Order_commissionRateBps_range";
ALTER TABLE "Order" DROP COLUMN "paidAt",
  DROP COLUMN "acceptBy",
  DROP COLUMN "acceptedAt",
  DROP COLUMN "commissionRateBps";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261212160000_seller_parcels';
