-- Reverse of migrations/20261218100000_disputes (story 09-04). Not run by Prisma.
-- Runbook, when the merge of 09-04 is reverted: run it once the reverted code is up (that code never
-- reads "Dispute"), in one transaction:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261218100000_disputes.down.sql
-- Every dispute, thread entry and photo row is lost (the Cloudinary assets are then left to the photo cleanup).
DROP TABLE IF EXISTS "DisputePhoto";
DROP TABLE IF EXISTS "DisputeMessage";
DROP TABLE IF EXISTS "Dispute";
DROP TYPE IF EXISTS "DisputeDisagreeReason";
DROP TYPE IF EXISTS "DisputeEntryKind";
DROP TYPE IF EXISTS "DisputeSide";
DROP TYPE IF EXISTS "DisputeEscalatedBy";
DROP TYPE IF EXISTS "DisputeOutcomeBy";
DROP TYPE IF EXISTS "DisputeOutcome";
DROP TYPE IF EXISTS "DisputeStatus";
DROP TYPE IF EXISTS "DisputeReason";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261218100000_disputes';
