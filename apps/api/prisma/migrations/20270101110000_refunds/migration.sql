-- Story 08-07: what a reader is owed back, and which books it is about. New types, tables and guards
-- only: no row and no column of before changes. The money itself is in the ledger (`REFUND_OWED`,
-- `REFUND_SETTLED`, story 08-04), which refuses to refund more than was received for an order.
-- The foreign keys stop writes on "Order", "Store", "OrderItem", "ProviderOperation" and
-- "Disbursement" for a moment: behind a long transaction the file fails and leaves nothing.
--
-- Rollback: prisma/rollbacks/20270101110000_refunds.down.sql (refused once a refund exists).
SET lock_timeout = '5s';

CREATE TYPE "RefundCause" AS ENUM ('SHOP_CANCELLED', 'NOT_HANDED_OVER_7D', 'DISPUTE_AGREED', 'DISPUTE_DECIDED', 'LATE_PAYMENT', 'DOUBLE_PAYMENT', 'SHOP_SUSPENDED_PAID', 'OWNER');
CREATE TYPE "RefundStatus" AS ENUM ('WAITING_OWNER', 'QUEUED', 'HELD', 'PAID', 'FAILED', 'CLOSED');

CREATE TABLE "Refund" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "cause" "RefundCause" NOT NULL,
    "originId" UUID NOT NULL,
    "operationId" UUID NOT NULL,
    "whole" BOOLEAN NOT NULL,
    "booksXaf" INTEGER NOT NULL,
    "amountXaf" INTEGER NOT NULL,
    "paidXaf" INTEGER NOT NULL DEFAULT 0,
    "status" "RefundStatus" NOT NULL,
    "reason" TEXT,
    "disbursementId" UUID,
    "alertedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "settledAt" TIMESTAMP(3),

    CONSTRAINT "Refund_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RefundItem" (
    "refundId" UUID NOT NULL,
    "orderItemId" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "amountXaf" INTEGER NOT NULL,

    CONSTRAINT "RefundItem_pkey" PRIMARY KEY ("refundId","orderItemId")
);

-- One refund per cause of it (the dispute, the payment, the order): never a second for the same money.
CREATE UNIQUE INDEX "Refund_originId_key" ON "Refund"("originId");
CREATE UNIQUE INDEX "Refund_disbursementId_key" ON "Refund"("disbursementId");
CREATE INDEX "Refund_orderId_idx" ON "Refund"("orderId");
CREATE INDEX "Refund_operationId_idx" ON "Refund"("operationId");
CREATE INDEX "Refund_status_createdAt_idx" ON "Refund"("status", "createdAt");
CREATE INDEX "RefundItem_orderItemId_idx" ON "RefundItem"("orderItemId");

ALTER TABLE "Refund" ADD CONSTRAINT "Refund_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
-- The shop named is the order's own, as for the ledger's lines and the escrow.
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_orderId_storeId_fkey" FOREIGN KEY ("orderId", "storeId") REFERENCES "Order"("id", "storeId") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_operationId_fkey" FOREIGN KEY ("operationId") REFERENCES "ProviderOperation"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_disbursementId_fkey" FOREIGN KEY ("disbursementId") REFERENCES "Disbursement"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "RefundItem" ADD CONSTRAINT "RefundItem_refundId_fkey" FOREIGN KEY ("refundId") REFERENCES "Refund"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "RefundItem" ADD CONSTRAINT "RefundItem_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "Refund"
  ADD CONSTRAINT "Refund_amount_positive" CHECK ("amountXaf" >= 1),
  ADD CONSTRAINT "Refund_books_within" CHECK ("booksXaf" BETWEEN 0 AND "amountXaf"),
  ADD CONSTRAINT "Refund_paid_within" CHECK ("paidXaf" BETWEEN 0 AND "amountXaf"),
  ADD CONSTRAINT "Refund_paid_in_full" CHECK (("status" = 'PAID') = ("paidXaf" = "amountXaf")),
  ADD CONSTRAINT "Refund_settled_when_final" CHECK (("status" IN ('PAID', 'CLOSED')) = ("settledAt" IS NOT NULL)),
  ADD CONSTRAINT "Refund_reason" CHECK (("status" IN ('WAITING_OWNER', 'HELD', 'FAILED', 'CLOSED')) = ("reason" IS NOT NULL)),
  -- Money on its way, or that was, has its disbursement; one waiting for the owner has none.
  ADD CONSTRAINT "Refund_disbursement" CHECK (
    CASE "status"
      WHEN 'WAITING_OWNER' THEN "disbursementId" IS NULL
      WHEN 'CLOSED' THEN true
      ELSE "disbursementId" IS NOT NULL
    END
  );
ALTER TABLE "RefundItem"
  ADD CONSTRAINT "RefundItem_quantity_positive" CHECK ("quantity" >= 1),
  ADD CONSTRAINT "RefundItem_amount_non_negative" CHECK ("amountXaf" >= 0);

-- What is owed, and to whom for which books, never changes; what was sent only grows; a refund paid
-- or closed is final. A refund row is the record of money owed: no trigger lets its items move.
CREATE FUNCTION public."Refund_guard"()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF NEW."id" <> OLD."id" OR NEW."orderId" <> OLD."orderId" OR NEW."storeId" <> OLD."storeId" OR NEW."cause" <> OLD."cause"
    OR NEW."originId" <> OLD."originId" OR NEW."operationId" <> OLD."operationId" OR NEW."whole" <> OLD."whole"
    OR NEW."booksXaf" <> OLD."booksXaf" OR NEW."amountXaf" <> OLD."amountXaf" OR NEW."createdAt" <> OLD."createdAt" THEN
    RAISE EXCEPTION 'Refund_frozen' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."paidXaf" < OLD."paidXaf" THEN
    RAISE EXCEPTION 'Refund_paid_only_grows' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD."status" IN ('PAID', 'CLOSED') AND (NEW."status" <> OLD."status" OR NEW."paidXaf" <> OLD."paidXaf" OR NEW."reason" IS DISTINCT FROM OLD."reason"
    OR NEW."disbursementId" IS DISTINCT FROM OLD."disbursementId" OR NEW."settledAt" IS DISTINCT FROM OLD."settledAt") THEN
    RAISE EXCEPTION 'Refund_final' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER "Refund_guard" BEFORE UPDATE ON "Refund" FOR EACH ROW EXECUTE FUNCTION public."Refund_guard"();

-- A refunded line is one of the refund's own order, and never more of it than was bought, all of the
-- order's refunds together (its refunds queue on the order's row, which their writer holds).
CREATE FUNCTION public."RefundItem_guard"()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  bought integer;
  refunded bigint;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'RefundItem_frozen' USING ERRCODE = 'check_violation';
  END IF;
  SELECT i."quantity" INTO bought FROM "OrderItem" i JOIN "Refund" r ON r."orderId" = i."orderId" WHERE i."id" = NEW."orderItemId" AND r."id" = NEW."refundId";
  IF NOT FOUND THEN
    RAISE EXCEPTION 'RefundItem_other_order' USING ERRCODE = 'check_violation';
  END IF;
  SELECT COALESCE(sum("quantity"), 0) INTO refunded FROM "RefundItem" WHERE "orderItemId" = NEW."orderItemId";
  IF refunded > bought THEN
    RAISE EXCEPTION 'RefundItem_above_line' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END
$$;
CREATE TRIGGER "RefundItem_within_line" AFTER INSERT ON "RefundItem" FOR EACH ROW EXECUTE FUNCTION public."RefundItem_guard"();
CREATE TRIGGER "RefundItem_unchangeable" BEFORE UPDATE OR DELETE ON "RefundItem" FOR EACH ROW EXECUTE FUNCTION public."RefundItem_guard"();

RESET lock_timeout;
