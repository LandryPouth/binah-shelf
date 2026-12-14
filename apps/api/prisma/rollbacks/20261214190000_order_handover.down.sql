-- Reverse of migrations/20261214190000_order_handover (story 09-01). Not run by Prisma.
-- Runbook, on a database where the merge of 09-01 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261214190000_order_handover.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Lossy, and said so: a handed-over order goes back to READY_FOR_HANDOVER (its books, amounts and
-- the rest of its history intact), its HANDED_OVER history rows, the handover time and author, the
-- code generation and every typed attempt are dropped. The audit lines (ORDER_HANDED_OVER) stay.

DO $$
BEGIN
  RAISE NOTICE 'order_handover rollback: % handed-over order(s) back to READY_FOR_HANDOVER',
    (SELECT count(*) FROM "Order" WHERE "status"::text = 'HANDED_OVER');
END $$;

DROP TABLE "HandoverCodeAttempt";
ALTER TABLE "Order" DROP CONSTRAINT "Order_handoverCodeGeneration_positive";
ALTER TABLE "Order" DROP CONSTRAINT "Order_handedOverBy_fkey";
ALTER TABLE "Order" DROP COLUMN "handedOverAt",
  DROP COLUMN "handedOverBy",
  DROP COLUMN "handoverCodeGeneration";

DELETE FROM "OrderStatusHistory" WHERE "to"::text = 'HANDED_OVER';
UPDATE "Order" SET "status" = 'READY_FOR_HANDOVER' WHERE "status"::text = 'HANDED_OVER';

-- An enum value cannot be dropped: the type is made again without it. The partial index and the
-- column default name the old type, so they go and come back around the change.
DROP INDEX "Order_pending_holdExpiresAt_idx";
ALTER TABLE "Order" ALTER COLUMN "status" DROP DEFAULT;
ALTER TYPE "OrderStatus" RENAME TO "OrderStatus_old";
CREATE TYPE "OrderStatus" AS ENUM ('PENDING_PAYMENT', 'PAYMENT_EXPIRED', 'CANCELLED', 'PAID', 'ACCEPTED', 'READY_FOR_HANDOVER');
ALTER TABLE "Order" ALTER COLUMN "status" TYPE "OrderStatus" USING "status"::text::"OrderStatus";
ALTER TABLE "OrderStatusHistory" ALTER COLUMN "from" TYPE "OrderStatus" USING "from"::text::"OrderStatus",
  ALTER COLUMN "to" TYPE "OrderStatus" USING "to"::text::"OrderStatus";
DROP TYPE "OrderStatus_old";
ALTER TABLE "Order" ALTER COLUMN "status" SET DEFAULT 'PENDING_PAYMENT';
CREATE INDEX "Order_pending_holdExpiresAt_idx" ON "Order"("holdExpiresAt") WHERE ("status" = 'PENDING_PAYMENT');

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" IN ('20261214190000_order_handover', '20261214120000_order_handover');
