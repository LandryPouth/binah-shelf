-- Reverse of migrations/20261231211000_payout_number (story 08-05). Not run by Prisma.
-- Runbook, when the merge of 08-05 is reverted: after 20261231211100_payout_number_notification.down.sql,
-- right BEFORE the reverted code starts (its pre-deploy step), never while 08-05's code still runs:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/rollbacks/20261231211000_payout_number.down.sql
-- One DO block: all of it or nothing, with or without `-1`.
-- Lossy, and said so: every shop's payout number goes; export "PayoutNumber" first once money was
-- paid to one. The journal's PAYOUT_NUMBER_* lines stay. The codes asked for a payout number are
-- deleted: the reverted code would accept a live one as the account's own phone code.
DO $$
BEGIN
  DELETE FROM "PhoneVerification" WHERE "context" IS NOT NULL;
  ALTER TABLE "PhoneVerification" DROP COLUMN "context";
  DROP TABLE "PayoutNumber";
  DROP TYPE "PayoutNumberStatus";
  DROP TYPE "PayoutNumberReview";
  DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261231211000_payout_number';
END
$$;
