-- Rollback of 20270101010000_reconciliation_run (story 08-09). Revert the code first: nothing else
-- reads the table, and no money depends on it (the ledger and the operations are untouched; the
-- comparisons recorded are lost, the journal keeps its lines). Safe to run with a plain `psql -f`:
-- the file is one DO block, so it applies whole or not at all, and a second run does nothing.
DO $rollback$
BEGIN
  SET LOCAL lock_timeout = '5s';
  DROP TABLE IF EXISTS "ReconciliationRun";
  DROP TYPE IF EXISTS "ReconciliationKind";
  DROP TYPE IF EXISTS "ReconciliationVerdict";
  DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20270101010000_reconciliation_run';
END
$rollback$;
