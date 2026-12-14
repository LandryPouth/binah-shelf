-- Reverse of migrations/20261215010000_request_answered_by_a_copy (story 11-09). Not run by Prisma.
-- Runbook, on a database where the merge of 11-09 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261215010000_request_answered_by_a_copy.down.sql
-- Lossy, and said so: the budgets dropped by the migration are not recovered (the column comes back
-- empty, every request « any price »); which copy answered a request is forgotten (the answers stay,
-- with the price and condition they recorded); a draft forgets the request it was opened for.
-- Roll back 20261215010100_request_answer_by_copy_check first.

ALTER TABLE "ListingDraft" DROP COLUMN "requestId";

DROP INDEX "RequestAnswer_copyId_idx";
ALTER TABLE "RequestAnswer" DROP CONSTRAINT "RequestAnswer_copyId_fkey";
ALTER TABLE "RequestAnswer" DROP COLUMN "copyId";

ALTER TABLE "BookRequest" ADD COLUMN "budgetXaf" INTEGER;
ALTER TABLE "BookRequest" ADD CONSTRAINT "BookRequest_budget_range" CHECK ("budgetXaf" IS NULL OR "budgetXaf" BETWEEN 500 AND 200000);

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261215010000_request_answered_by_a_copy';
