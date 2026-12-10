-- Reverse of migrations/20261210225234_cart_and_orders (story 07-01). Not run by Prisma.
-- Runbook, on a database where the merge of 07-01 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261210225234_cart_and_orders.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Lossy: every cart and every order goes. It refuses while an order awaiting payment still has
-- ACTIVE holds: release them first (StockHolds.release, or wait for their expiry and the sweep),
-- so no copy stays held by an order that no longer exists.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "Order" o
    JOIN "StockReservation" r ON r."holderRef" = o."id"::text AND r."status" = 'ACTIVE'
  ) THEN
    RAISE EXCEPTION 'Orders still hold copies: release their ACTIVE holds before rolling back 07-01';
  END IF;
END $$;

DROP TABLE "OrderStatusHistory";
DROP TABLE "OrderItem";
DROP TABLE "Order";
DROP TABLE "CartItem";
DROP TABLE "Cart";
DROP SEQUENCE "order_ref_seq";
DROP TYPE "HandoverMode";
DROP TYPE "OrderStatus";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261210225234_cart_and_orders';
