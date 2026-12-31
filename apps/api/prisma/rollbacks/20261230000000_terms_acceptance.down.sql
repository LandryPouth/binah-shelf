-- Rollback of 20261230000000_terms_acceptance, after the code that reads the columns is reverted.
-- Destroys every recorded acceptance (date and version): export them first if they must be kept.
-- Run in one transaction (psql --single-transaction).
ALTER TABLE "User" DROP CONSTRAINT "User_terms_acceptance_whole";
ALTER TABLE "User" DROP COLUMN "termsAcceptedAt", DROP COLUMN "termsVersion";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261230000000_terms_acceptance';
