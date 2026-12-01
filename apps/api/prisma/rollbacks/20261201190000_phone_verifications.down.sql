-- Reverse of migrations/20261201190000_phone_verifications (story 03-02). Not run by Prisma.
-- Runbook, on a database where the merge of 03-02 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261201190000_phone_verifications.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again (`prisma migrate resolve --rolled-back` refuses
-- an applied migration, P3012).
-- LOSSY: every code and verification is dropped; « one approved shop per number » is then
-- checked by the API only. Applications already sent keep their phone
-- (`Store.phone`, from 03-01); a pending applicant whose phone is re-checked later verifies again.

DROP INDEX "Store_phone_approved_key";
DROP TABLE "PhoneVerification";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261201190000_phone_verifications';
