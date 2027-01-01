-- Story 08-04: the ledger (rule A5) and the escrow's work list. Every payment received is booked in
-- a balanced, unchangeable entry, held for its order or set aside; the database enforces it, whoever
-- writes. A debit is positive, a credit negative, and every transaction sums to 0.
--
-- New tables only, plus one CHECK and one unique index on "Order" that read its rows and change none.
-- Nothing is booked for payments received before: such an order has no line and no "OrderEscrow" row,
-- « not followed ». The foreign keys, the CHECK and the index stop writes on "Order", "Store" and
-- "ProviderOperation" for a moment:
-- behind a long transaction the file fails and leaves nothing (docs/deployment.md, « Si une migration
-- échoue ») rather than queue every order.
--
-- Rollback: prisma/rollbacks/20261231230000_ledger.down.sql (refused once money is recorded).
SET lock_timeout = '5s';

-- An order's two fees are its rates on its books, half up (pricing/service-fees.ts). The release and
-- the refunds pay the shop from these columns: a row where they disagree would pay a wrong amount.
ALTER TABLE "Order" ADD CONSTRAINT "Order_fees_match_rates" CHECK (
  "buyerFeeXaf"::bigint + "shopFeeXaf" = ("booksXaf"::bigint * ("commissionRateBps" + "providerFeeBps") + 5000) / 10000
);

-- What the composite foreign keys below point to: an order together with its own shop.
CREATE UNIQUE INDEX "Order_id_storeId_key" ON "Order"("id", "storeId");

-- CreateEnum
CREATE TYPE "LedgerAccount" AS ENUM ('PROVIDER_CASH', 'ESCROW_HELD', 'SUSPENSE', 'SHOP_AVAILABLE', 'PAYOUT_IN_FLIGHT', 'REFUNDS_PENDING', 'PLATFORM_REVENUE', 'PROVIDER_FEES', 'OWNER_WITHDRAWN');

-- CreateEnum
CREATE TYPE "LedgerOriginKind" AS ENUM ('COLLECTION', 'ESCROW_RELEASE', 'PAYOUT_QUEUED', 'PAYOUT_SETTLED', 'PAYOUT_RETURNED', 'REFUND_OWED', 'REFUND_SETTLED', 'PROVIDER_FEE', 'OWNER_WITHDRAWAL');

-- CreateEnum
CREATE TYPE "EscrowClosing" AS ENUM ('RELEASED', 'REFUNDED');

-- CreateTable
CREATE TABLE "LedgerTransaction" (
    "id" UUID NOT NULL,
    "originKind" "LedgerOriginKind" NOT NULL,
    "originId" UUID NOT NULL,
    "lineCount" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LedgerTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LedgerEntry" (
    "id" UUID NOT NULL,
    "transactionId" UUID NOT NULL,
    "account" "LedgerAccount" NOT NULL,
    "amountXaf" BIGINT NOT NULL,
    "orderId" UUID,
    "storeId" UUID,

    CONSTRAINT "LedgerEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderEscrow" (
    "orderId" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "operationId" UUID NOT NULL,
    "heldAt" TIMESTAMP(3) NOT NULL,
    "refundedBooksXaf" INTEGER NOT NULL DEFAULT 0,
    "refundBookedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "closedAs" "EscrowClosing",
    "lateAlertAt" TIMESTAMP(3),

    CONSTRAINT "OrderEscrow_pkey" PRIMARY KEY ("orderId")
);

-- CreateIndex
CREATE UNIQUE INDEX "LedgerTransaction_originKind_originId_key" ON "LedgerTransaction"("originKind", "originId");

-- CreateIndex
CREATE INDEX "LedgerEntry_transactionId_idx" ON "LedgerEntry"("transactionId");

-- CreateIndex
CREATE INDEX "LedgerEntry_account_orderId_idx" ON "LedgerEntry"("account", "orderId");

-- CreateIndex
CREATE INDEX "LedgerEntry_account_storeId_idx" ON "LedgerEntry"("account", "storeId");

-- CreateIndex
CREATE UNIQUE INDEX "OrderEscrow_operationId_key" ON "OrderEscrow"("operationId");

-- CreateIndex
CREATE INDEX "OrderEscrow_open_idx" ON "OrderEscrow"("orderId") WHERE ("closedAt" IS NULL);

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "LedgerTransaction"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "OrderEscrow" ADD CONSTRAINT "OrderEscrow_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "OrderEscrow" ADD CONSTRAINT "OrderEscrow_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "OrderEscrow" ADD CONSTRAINT "OrderEscrow_operationId_fkey" FOREIGN KEY ("operationId") REFERENCES "ProviderOperation"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- A line or an escrow row that names an order and a shop names that order's shop, so money held for one
-- shop's order is never written to another. A null "orderId" or "storeId" is not checked here (MATCH
-- SIMPLE): the keys above still check each, and "LedgerEntry_account_needs" says which an account needs.
-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_orderId_storeId_fkey" FOREIGN KEY ("orderId", "storeId") REFERENCES "Order"("id", "storeId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "OrderEscrow" ADD CONSTRAINT "OrderEscrow_orderId_storeId_fkey" FOREIGN KEY ("orderId", "storeId") REFERENCES "Order"("id", "storeId") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- Checks the schema cannot say.
ALTER TABLE "LedgerTransaction" ADD CONSTRAINT "LedgerTransaction_two_lines" CHECK ("lineCount" >= 2);
-- Never 0, and never above what a JavaScript number holds exactly (2^53 - 1).
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_amount" CHECK ("amountXaf" <> 0 AND "amountXaf" BETWEEN -9007199254740991 AND 9007199254740991);
-- Whose money a line is about.
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_account_needs" CHECK (
  CASE "account"
    WHEN 'ESCROW_HELD' THEN "orderId" IS NOT NULL AND "storeId" IS NOT NULL
    WHEN 'SUSPENSE' THEN "orderId" IS NOT NULL
    WHEN 'REFUNDS_PENDING' THEN "orderId" IS NOT NULL
    WHEN 'SHOP_AVAILABLE' THEN "storeId" IS NOT NULL
    WHEN 'PAYOUT_IN_FLIGHT' THEN "storeId" IS NOT NULL
    ELSE true
  END
);
ALTER TABLE "OrderEscrow" ADD CONSTRAINT "OrderEscrow_closed" CHECK (("closedAt" IS NULL) = ("closedAs" IS NULL));
ALTER TABLE "OrderEscrow" ADD CONSTRAINT "OrderEscrow_refunded" CHECK ("refundedBooksXaf" >= 0 AND ("refundBookedAt" IS NOT NULL OR "refundedBooksXaf" = 0));

-- Append-only. The owner of a table can disable its triggers: they stop code, a script and a hand in
-- psql, not someone who means it (ledger-writes.spec.ts refuses it in the API's source).
CREATE FUNCTION public.binah_ledger_forbid_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  -- No SQLSTATE of its own: a restrict_violation reads « Foreign key constraint violated » in Prisma.
  RAISE EXCEPTION 'The ledger is append-only: % on % is forbidden', TG_OP, TG_TABLE_NAME;
END
$$;

CREATE TRIGGER "LedgerTransaction_append_only" BEFORE UPDATE OR DELETE ON "LedgerTransaction" FOR EACH ROW EXECUTE FUNCTION public.binah_ledger_forbid_change();
CREATE TRIGGER "LedgerTransaction_no_truncate" BEFORE TRUNCATE ON "LedgerTransaction" FOR EACH STATEMENT EXECUTE FUNCTION public.binah_ledger_forbid_change();
CREATE TRIGGER "LedgerEntry_append_only" BEFORE UPDATE OR DELETE ON "LedgerEntry" FOR EACH ROW EXECUTE FUNCTION public.binah_ledger_forbid_change();
CREATE TRIGGER "LedgerEntry_no_truncate" BEFORE TRUNCATE ON "LedgerEntry" FOR EACH STATEMENT EXECUTE FUNCTION public.binah_ledger_forbid_change();

-- At commit, for each transaction written to: it has exactly "lineCount" lines and they sum to 0 (so a
-- line, or a balanced pair, added later to an old one is refused), it names one order at most (one order's
-- money never becomes another's) and one shop at most (a release credits the shop it takes from). No
-- order's money held, set aside or to be refunded goes below 0; no payout's money in flight does (a payout
-- is not both confirmed and returned); and no payout is queued above what its shop has. These are credit
-- accounts: the signed sum never goes above 0. An order is released once, and never refunded more than was
-- received for it. Each line is one of the closed list below: the accounts an entry of each kind touches,
-- and on which side. A migration that adds a kind or an account replaces this function with its lines, or
-- every entry using it is refused.
-- The sums are right because each writer queues on a row, then reads what the one before it committed:
-- READ COMMITTED, the only level accepted. A REPEATABLE READ or SERIALIZABLE writer keeps its old
-- snapshot: beside a READ COMMITTED one it would take the same money again. "pg_temp" comes last, or a
-- temporary table of the same name would be read instead of the ledger's.
CREATE FUNCTION public.binah_ledger_check_transaction()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  transaction_id uuid;
  expected integer;
  counted bigint;
  total numeric;
  orders bigint;
  shops bigint;
  kind "LedgerOriginKind";
  origin_id uuid;
  is_debit boolean;
BEGIN
  -- Another level's snapshot is the transaction's first: it would not see what was taken since.
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'The ledger is written under READ COMMITTED only, not %', upper(current_setting('transaction_isolation')) USING ERRCODE = 'check_violation';
  END IF;
  IF TG_TABLE_NAME = 'LedgerTransaction' THEN
    transaction_id := NEW."id";
  ELSE
    transaction_id := NEW."transactionId";
  END IF;
  SELECT "lineCount", "originKind", "originId" INTO expected, kind, origin_id FROM "LedgerTransaction" WHERE "id" = transaction_id;
  -- A line that names its order and no shop (set aside, to be refunded) is about that order's shop.
  SELECT count(*), COALESCE(sum(e."amountXaf"), 0), count(DISTINCT e."orderId"), count(DISTINCT COALESCE(e."storeId", o."storeId"))
    INTO counted, total, orders, shops
    FROM "LedgerEntry" e LEFT JOIN "Order" o ON o."id" = e."orderId" WHERE e."transactionId" = transaction_id;
  IF counted <> expected THEN
    RAISE EXCEPTION 'Ledger transaction % has % lines, % expected', transaction_id, counted, expected USING ERRCODE = 'check_violation';
  END IF;
  IF total <> 0 THEN
    RAISE EXCEPTION 'Ledger transaction % does not sum to 0', transaction_id USING ERRCODE = 'check_violation';
  END IF;
  IF shops > 1 THEN
    RAISE EXCEPTION 'Ledger transaction % names more than one shop', transaction_id USING ERRCODE = 'check_violation';
  END IF;
  IF orders > 1 THEN
    RAISE EXCEPTION 'Ledger transaction % names more than one order', transaction_id USING ERRCODE = 'check_violation';
  END IF;

  IF TG_TABLE_NAME = 'LedgerEntry' THEN
    is_debit := NEW."amountXaf" > 0;
    -- The closed list (spec.md of 08-04, « What each entry may write »). The last two are typed by the
    -- owner: a mistake is answered by the reverse entry, so both sides are open.
    IF NOT (CASE kind
      WHEN 'COLLECTION' THEN CASE WHEN is_debit THEN NEW."account" = 'PROVIDER_CASH' ELSE NEW."account" IN ('ESCROW_HELD', 'SUSPENSE') END
      WHEN 'ESCROW_RELEASE' THEN CASE WHEN is_debit THEN NEW."account" = 'ESCROW_HELD' ELSE NEW."account" IN ('SHOP_AVAILABLE', 'PLATFORM_REVENUE') END
      WHEN 'PAYOUT_QUEUED' THEN CASE WHEN is_debit THEN NEW."account" = 'SHOP_AVAILABLE' ELSE NEW."account" = 'PAYOUT_IN_FLIGHT' END
      WHEN 'PAYOUT_SETTLED' THEN CASE WHEN is_debit THEN NEW."account" = 'PAYOUT_IN_FLIGHT' ELSE NEW."account" = 'PROVIDER_CASH' END
      WHEN 'PAYOUT_RETURNED' THEN CASE WHEN is_debit THEN NEW."account" = 'PAYOUT_IN_FLIGHT' ELSE NEW."account" = 'SHOP_AVAILABLE' END
      WHEN 'REFUND_OWED' THEN CASE WHEN is_debit THEN NEW."account" IN ('ESCROW_HELD', 'SUSPENSE', 'SHOP_AVAILABLE', 'PLATFORM_REVENUE') ELSE NEW."account" = 'REFUNDS_PENDING' END
      WHEN 'REFUND_SETTLED' THEN CASE WHEN is_debit THEN NEW."account" = 'REFUNDS_PENDING' ELSE NEW."account" = 'PROVIDER_CASH' END
      WHEN 'PROVIDER_FEE' THEN NEW."account" IN ('PROVIDER_FEES', 'PROVIDER_CASH')
      WHEN 'OWNER_WITHDRAWAL' THEN NEW."account" IN ('OWNER_WITHDRAWN', 'PROVIDER_CASH')
      ELSE false
    END) THEN
      RAISE EXCEPTION 'A % of ledger account % does not belong to an entry %', CASE WHEN is_debit THEN 'debit' ELSE 'credit' END, NEW."account", kind USING ERRCODE = 'check_violation';
    END IF;
    -- A release comes from its order: with the unique origin, an order is released once.
    IF kind = 'ESCROW_RELEASE' AND NEW."account" = 'ESCROW_HELD' AND NEW."orderId" <> origin_id THEN
      RAISE EXCEPTION 'The release of order % has another origin, %', NEW."orderId", origin_id USING ERRCODE = 'check_violation';
    END IF;
    -- A refund after the release takes from accounts that may go below 0: the reader's side is what bounds
    -- it. The credits of the held and set aside accounts are what was received, and the list above lets
    -- nothing else write one. The order's row is locked, so two refunds queue.
    IF NEW."account" = 'REFUNDS_PENDING' AND NOT is_debit THEN
      PERFORM 1 FROM "Order" WHERE "id" = NEW."orderId" FOR NO KEY UPDATE;
      SELECT COALESCE(sum(CASE WHEN "account" = 'REFUNDS_PENDING' THEN -"amountXaf" ELSE "amountXaf" END), 0) INTO total FROM "LedgerEntry"
        WHERE "account" IN ('ESCROW_HELD', 'SUSPENSE', 'REFUNDS_PENDING') AND "orderId" = NEW."orderId" AND "amountXaf" < 0;
      IF total > 0 THEN
        RAISE EXCEPTION 'Order % would be refunded more than was received for it', NEW."orderId" USING ERRCODE = 'check_violation';
      END IF;
    END IF;
    -- Only a debit can take a credit account below 0.
    IF is_debit THEN
      IF NEW."account" IN ('ESCROW_HELD', 'SUSPENSE', 'REFUNDS_PENDING') THEN
        -- The order's row, so two transactions taking the same money queue: the second one's sum (a new
        -- statement) then reads what the first committed. The writers of 08 already hold it.
        PERFORM 1 FROM "Order" WHERE "id" = NEW."orderId" FOR NO KEY UPDATE;
        SELECT COALESCE(sum("amountXaf"), 0) INTO total FROM "LedgerEntry" WHERE "account" = NEW."account" AND "orderId" = NEW."orderId";
        IF total > 0 THEN
          RAISE EXCEPTION 'Ledger account % of order % would go below 0', NEW."account", NEW."orderId" USING ERRCODE = 'check_violation';
        END IF;
      ELSIF NEW."account" = 'PAYOUT_IN_FLIGHT' THEN
        -- A payout's entries (08-06) all carry their disbursement as origin: "queued" puts its money in flight,
        -- "settled" and "returned" take it out, together no more than what was queued for that shop. Its
        -- "queued" row is locked, so a "settled" and a "returned" committing together queue.
        PERFORM 1 FROM "LedgerTransaction" WHERE "originKind" = 'PAYOUT_QUEUED' AND "originId" = origin_id FOR NO KEY UPDATE;
        -- The kinds are the first column of the unique index of origins: without them, the whole table is read.
        SELECT COALESCE(sum(e."amountXaf"), 0) INTO total FROM "LedgerEntry" e JOIN "LedgerTransaction" t ON t."id" = e."transactionId"
          WHERE e."account" = 'PAYOUT_IN_FLIGHT' AND e."storeId" = NEW."storeId"
            AND t."originKind" IN ('PAYOUT_QUEUED', 'PAYOUT_SETTLED', 'PAYOUT_RETURNED') AND t."originId" = origin_id;
        IF total > 0 THEN
          RAISE EXCEPTION 'Ledger account PAYOUT_IN_FLIGHT of payout % would go below 0', origin_id USING ERRCODE = 'check_violation';
        END IF;
      ELSIF NEW."account" = 'SHOP_AVAILABLE' AND kind = 'PAYOUT_QUEUED' THEN
        -- The shop's row, so two payouts of one shop queue. 08-06 takes this lock first, before its payout's
        -- rows. A refund is not held to this: it may leave the shop owing.
        PERFORM 1 FROM "Store" WHERE "id" = NEW."storeId" FOR NO KEY UPDATE;
        SELECT COALESCE(sum("amountXaf"), 0) INTO total FROM "LedgerEntry" WHERE "account" = 'SHOP_AVAILABLE' AND "storeId" = NEW."storeId";
        IF total > 0 THEN
          RAISE EXCEPTION 'Ledger account SHOP_AVAILABLE of shop % would go below 0 with a payout', NEW."storeId" USING ERRCODE = 'check_violation';
        END IF;
      END IF;
    END IF;
  END IF;
  RETURN NULL;
END
$$;

CREATE CONSTRAINT TRIGGER "LedgerTransaction_balanced" AFTER INSERT ON "LedgerTransaction" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.binah_ledger_check_transaction();
CREATE CONSTRAINT TRIGGER "LedgerEntry_balanced" AFTER INSERT ON "LedgerEntry" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.binah_ledger_check_transaction();

RESET lock_timeout;
