-- Reverse of migrations/20261202120000_audit_action_index (story 03-04). Not run by Prisma.
-- Runbook, on a database where the merge of 03-04 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261202120000_audit_action_index.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again (`prisma migrate resolve --rolled-back` refuses
-- an applied migration, P3012).
-- Lossless: an index only; the journal's lines stay.

DROP INDEX "AuditEntry_action_subjectType_createdAt_idx";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261202120000_audit_action_index';
