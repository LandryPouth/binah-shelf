-- Reverse of migrations/20261231120000_order_service_fees (story 08-03). Not run by Prisma.
-- Runbook: stop the API, then
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261231120000_order_service_fees.down.sql
-- then start the old code.
-- It refuses, changing nothing, once an order holds what the old columns cannot say: a fee charged to
-- its reader, or a shop's share the old code would compute otherwise (the commission alone, on the
-- books). From then on there is no way back: correct forward (both rates to 0 stop the fee).
-- One block, so that a refusal changes nothing however psql is called: without ON_ERROR_STOP, psql
-- would go on to the statements that follow a failed check.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Order" WHERE "buyerFeeXaf" > 0) THEN
    RAISE EXCEPTION 'Rollback refused: at least one order charged a service fee to its reader, the old total (books + delivery) would be false for it';
  END IF;
  IF EXISTS (SELECT 1 FROM "Order" WHERE "shopFeeXaf" <> (("booksXaf"::bigint * "commissionRateBps" + 5000) / 10000)::int) THEN
    RAISE EXCEPTION 'Rollback refused: at least one shop''s fee is not its commission alone, the old code would pay that shop another amount';
  END IF;

  ALTER TABLE "Order"
    DROP CONSTRAINT "Order_amounts",
    DROP CONSTRAINT "Order_providerFeeBps_range",
    DROP CONSTRAINT "Order_buyerShareBps_range";
  ALTER TABLE "Order"
    DROP COLUMN "providerFeeBps",
    DROP COLUMN "buyerShareBps",
    DROP COLUMN "buyerFeeXaf",
    DROP COLUMN "shopFeeXaf",
    ALTER COLUMN "commissionRateBps" DROP NOT NULL;
  ALTER TABLE "Order" ADD CONSTRAINT "Order_amounts" CHECK (
    "booksXaf" >= 0 AND "deliveryFeeXaf" >= 0 AND "totalXaf" >= 0 AND "totalXaf" = "booksXaf" + "deliveryFeeXaf"
  );
  DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261231120000_order_service_fees';
END $$;
