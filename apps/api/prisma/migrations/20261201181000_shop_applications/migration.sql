-- A shop becomes an application with an owner (story 03-01), and the journal of rule D1.
-- The whole application schema lands here, nullable, so stories 03-02, 03-03 and 03-05 add
-- no column. Its reverse is prisma/rollbacks/20261201181000_shop_applications.down.sql.

-- 1. Where a shop stands, what it sells, how it works.
CREATE TYPE "StoreStatus" AS ENUM ('DRAFT', 'PENDING', 'APPROVED', 'REFUSED', 'CHANGES_REQUESTED');
CREATE TYPE "StoreSpeciality" AS ENUM ('LITTERATURE_AFRICAINE', 'JEUNESSE', 'NEUF', 'OCCASION', 'SCOLAIRE', 'BD_MANGAS', 'UNIVERSITAIRE', 'ANGLAIS');
CREATE TYPE "StoreActivityType" AS ENUM ('SHOP_WITH_PREMISES', 'MARKET_STAND');

-- 2. Every existing shop (seed, dev data) is APPROVED and has no owner. The default serves
-- them and the tests that create ownerless shops; an owned shop is APPROVED only once an
-- admin reviewed it (the CHECK below), so a forgotten status can never publish an application.
ALTER TABLE "Store"
  ADD COLUMN "ownerId" UUID,
  ADD COLUMN "status" "StoreStatus" NOT NULL DEFAULT 'APPROVED',
  ADD COLUMN "submittedAt" TIMESTAMP(3),
  ADD COLUMN "reviewedAt" TIMESTAMP(3),
  ADD COLUMN "reviewedById" UUID,
  ADD COLUMN "reviewNote" TEXT CONSTRAINT "Store_reviewNote_length" CHECK (char_length("reviewNote") BETWEEN 1 AND 1000),
  ADD COLUMN "tagline" TEXT CONSTRAINT "Store_tagline_length" CHECK (char_length("tagline") BETWEEN 1 AND 120),
  ADD COLUMN "address" TEXT CONSTRAINT "Store_address_length" CHECK (char_length("address") BETWEEN 1 AND 300),
  ADD COLUMN "specialities" "StoreSpeciality"[] NOT NULL DEFAULT ARRAY[]::"StoreSpeciality"[],
  ADD COLUMN "activityType" "StoreActivityType",
  -- E.164: a plus, then 8 to 15 digits, the first not zero.
  ADD COLUMN "phone" TEXT CONSTRAINT "Store_phone_e164" CHECK ("phone" ~ '^\+[1-9][0-9]{7,14}$'),
  ADD CONSTRAINT "Store_owned_approved_reviewed" CHECK (
    "ownerId" IS NULL OR "status" <> 'APPROVED' OR ("reviewedAt" IS NOT NULL AND "reviewedById" IS NOT NULL)
  );

-- One shop per account (decision of 01/12/2026).
CREATE UNIQUE INDEX "Store_ownerId_key" ON "Store"("ownerId");
-- The admin's queue: one status, oldest first.
CREATE INDEX "Store_status_submittedAt_idx" ON "Store"("status", "submittedAt");

-- A shop outlives no owner silently: deleting an account is a soft delete (story 02-06).
ALTER TABLE "Store" ADD CONSTRAINT "Store_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- Its reviewer too: RESTRICT, not SET NULL, which the CHECK above would refuse on an approved
-- shop anyway (an owned APPROVED row keeps its reviewer). Accounts are anonymised, never deleted.
ALTER TABLE "Store" ADD CONSTRAINT "Store_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 3. The journal: append-only, no foreign key, so a line outlives what it names.
CREATE TABLE "AuditEntry" (
    "id" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "action" TEXT NOT NULL CONSTRAINT "AuditEntry_action_code" CHECK ("action" ~ '^[A-Z][A-Z_]{1,63}$'),
    "subjectType" TEXT NOT NULL,
    "subjectId" UUID NOT NULL,
    "reason" TEXT,
    "before" JSONB,
    "after" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditEntry_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AuditEntry_subjectType_subjectId_createdAt_idx" ON "AuditEntry"("subjectType", "subjectId", "createdAt");
