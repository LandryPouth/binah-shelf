-- Reverse of migrations/20261215010100_request_answer_by_copy_check (story 11-09). Not run by Prisma.
-- Runbook, before the rollback of 20261215010000_request_answered_by_a_copy:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261215010100_request_answer_by_copy_check.down.sql
-- Lossy, and said so: an answer by a copy (a condition, no availability) reads « En rayon » again,
-- which a copy on sale was, so 11-05's CHECK holds.

ALTER TABLE "RequestAnswer" DROP CONSTRAINT "RequestAnswer_availability_needs_condition";
UPDATE "RequestAnswer" SET "availability" = 'IN_SHOP' WHERE "condition" IS NOT NULL AND "availability" IS NULL;
ALTER TABLE "RequestAnswer" ADD CONSTRAINT "RequestAnswer_offer_both" CHECK (("condition" IS NULL) = ("availability" IS NULL));

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261215010100_request_answer_by_copy_check';
