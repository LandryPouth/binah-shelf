-- Reverse of migrations/20261218300000_payments (story 08-01). Not run by Prisma.
-- Runbook, when the merge of 08-01 is reverted: once the reverted code is up,
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261218300000_payments.down.sql
-- Lossy, and said so: every payment intent and provider operation goes. Before running it in
-- production, export both tables (money records: the owner reconciles them by hand against MMGate's
-- dashboard). Orders already paid stay paid.

DROP TABLE "ProviderOperation";
DROP TABLE "PaymentIntent";
DROP TYPE "PaymentOrderOutcome";
DROP TYPE "ProviderOperationState";
DROP TYPE "ProviderOperationKind";
DROP TYPE "PaymentIntentStatus";
DROP TYPE "PaymentOperator";
DROP TYPE "PaymentPurpose";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261218300000_payments';
