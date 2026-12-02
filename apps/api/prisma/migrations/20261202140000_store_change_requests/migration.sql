-- Story 03-07: « Ma vitrine ». After approval, every change to what a reader reads goes back to
-- an admin (décision humaine du 01/12/2026): the seller sends a change request, the live shop
-- keeps its approved values until an admin validates it. Its reverse is
-- prisma/rollbacks/20261202140000_store_change_requests.down.sql.

-- 1. The two texts the storefront adds, written only by an approved change request.
ALTER TABLE "Store"
  ADD COLUMN "about" TEXT CONSTRAINT "Store_about_length" CHECK (char_length("about") BETWEEN 1 AND 1000),
  -- One line: no line break, no tab.
  ADD COLUMN "hours" TEXT CONSTRAINT "Store_hours_line" CHECK (char_length("hours") BETWEEN 1 AND 120 AND "hours" !~ '[\n\r\t]');

-- 2. The requests.
CREATE TYPE "StoreChangeRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REFUSED', 'CANCELLED');

CREATE TABLE "StoreChangeRequest" (
    "id" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    -- The changed fields only: an object, never empty.
    "proposed" JSONB NOT NULL CONSTRAINT "StoreChangeRequest_proposed_object" CHECK (jsonb_typeof("proposed") = 'object' AND "proposed" <> '{}'::jsonb),
    "reason" TEXT NOT NULL CONSTRAINT "StoreChangeRequest_reason_length" CHECK (char_length("reason") BETWEEN 10 AND 500),
    "status" "StoreChangeRequestStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" UUID,
    "reviewNote" TEXT CONSTRAINT "StoreChangeRequest_reviewNote_length" CHECK (char_length("reviewNote") BETWEEN 10 AND 500),

    CONSTRAINT "StoreChangeRequest_pkey" PRIMARY KEY ("id"),
    -- A decided request names its admin and date; a refusal its reason.
    CONSTRAINT "StoreChangeRequest_reviewed" CHECK (
      "status" NOT IN ('APPROVED', 'REFUSED') OR ("reviewedAt" IS NOT NULL AND "reviewedById" IS NOT NULL)
    ),
    CONSTRAINT "StoreChangeRequest_refused_reason" CHECK ("status" <> 'REFUSED' OR "reviewNote" IS NOT NULL)
);

-- At most one request waits per shop: the last word on two sends at once (409 CHANGE_PENDING).
CREATE UNIQUE INDEX "StoreChangeRequest_one_pending_key" ON "StoreChangeRequest"("storeId") WHERE ("status" = 'PENDING');
-- The shop's history, newest first.
CREATE INDEX "StoreChangeRequest_storeId_createdAt_idx" ON "StoreChangeRequest"("storeId", "createdAt");
-- The guichet's queue: the pending ones, oldest first.
CREATE INDEX "StoreChangeRequest_status_createdAt_idx" ON "StoreChangeRequest"("status", "createdAt");

ALTER TABLE "StoreChangeRequest" ADD CONSTRAINT "StoreChangeRequest_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- Accounts are anonymised, never deleted (story 02-06): RESTRICT, as for a shop's reviewer.
ALTER TABLE "StoreChangeRequest" ADD CONSTRAINT "StoreChangeRequest_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
