-- Reverse of migrations/20261231140200_payout_number_review (story 08-05). Not run by Prisma.
-- Runbook, when the merge of 08-05 is reverted: the first of its three, right BEFORE the reverted
-- code starts (then 20261231140100_payout_number_notification.down.sql, then
-- 20261231140000_payout_number.down.sql):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/rollbacks/20261231140200_payout_number_review.down.sql
-- One DO block: all of it or nothing, with or without `-1`.
-- Lossy: the owners' names recorded at approval go (a re-run of the migration records today's).
-- The two enum labels stay (Postgres cannot drop one) and go with their type in 140000's rollback.
DO $$
BEGIN
  DROP TRIGGER "PayoutNumber_frozen" ON "PayoutNumber";
  DROP FUNCTION "payout_number_frozen"();
  ALTER TABLE "Store" DROP COLUMN "ownerNameAtApproval";
  DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261231140200_payout_number_review';
END
$$;
