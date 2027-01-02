-- Reverse of migrations/20270101110000_refunds (story 08-07). Not run by Prisma.
-- Runbook, when the merge of 08-07 is reverted: first MONEY_OUT=off and no REFUND disbursement left
-- unfinished; run 20270101110100_refund_notifications.down.sql; then, once the reverted code is up,
--   psql "$DATABASE_URL" -f prisma/rollbacks/20270101110000_refunds.down.sql
-- One DO block, so a refusal changes nothing, even without ON_ERROR_STOP. With one refund it refuses,
-- with no override: it is the record of money owed to a reader. Correct forward instead.

DO $$
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  LOCK TABLE "Refund", "RefundItem" IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM "Refund") THEN
    RAISE EXCEPTION 'Refund has rows: it is the record of money owed to readers. Nothing changed; correct forward.';
  END IF;

  DROP TABLE "RefundItem";
  DROP TABLE "Refund";
  DROP FUNCTION public."RefundItem_guard"();
  DROP FUNCTION public."Refund_guard"();
  DROP TYPE "RefundStatus";
  DROP TYPE "RefundCause";
  DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20270101110000_refunds';
END $$;
