-- Story 13-03: the terms an account accepted, and when. Both null until the first acceptance:
-- an account created before this migration, or through Google or Facebook, is asked at its next
-- visit. Additive; rollback in prisma/rollbacks/20261230000000_terms_acceptance.down.sql.
ALTER TABLE "User" ADD COLUMN "termsAcceptedAt" TIMESTAMP(3),
ADD COLUMN "termsVersion" TEXT;

-- A version without its date, or a date without its version, proves nothing.
ALTER TABLE "User" ADD CONSTRAINT "User_terms_acceptance_whole" CHECK (("termsAcceptedAt" IS NULL) = ("termsVersion" IS NULL));
