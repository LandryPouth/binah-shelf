-- Reverse of migrations/20270102010000_reliability (story 18-01). Not run by Prisma.
-- Run once the reverted code is up:
--   psql "$DATABASE_URL" -f prisma/rollbacks/20270102010000_reliability.down.sql
-- What is lost: the facts and faults (applied again, the job notes only what its reads still reach: not a
-- deadline missed more than 9 days before), and the owner's « bad faith » ticks on decisions, which nothing
-- rebuilds (the journal's `DISPUTE_DECIDED` lines keep them).
-- One DO block, so a failure changes nothing, even without ON_ERROR_STOP.

DO $$
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  DROP TABLE "ReliabilityFact";
  DROP TABLE "ReliabilityFault";
  DROP TYPE "ReliabilityParty";
  DROP TYPE "ReliabilityFaultKind";
  DROP TYPE "ReliabilityOrigin";
  DROP INDEX "Order_handedOverAt_idx";
  ALTER TABLE "Dispute" DROP CONSTRAINT "Dispute_bad_faith_side", DROP COLUMN "badFaith";
  DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20270102010000_reliability';
END $$;
