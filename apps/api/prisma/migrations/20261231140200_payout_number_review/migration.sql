-- Story 08-05, review round 1. The holder of a payout number is compared with the owner's name
-- recorded when their shop was approved, never with one a session can edit; a number once sent to
-- the admin stays theirs to decide; and an approved number never moves. Reverse:
-- `prisma/rollbacks/20261231140200_payout_number_review.down.sql`.

-- The two new reasons a number waits for the admin (added, never used in this transaction).
ALTER TYPE "PayoutNumberReview" ADD VALUE IF NOT EXISTS 'FLAGGED_BEFORE';
ALTER TYPE "PayoutNumberReview" ADD VALUE IF NOT EXISTS 'NAME_CHANGED';

ALTER TABLE "Store" ADD COLUMN "ownerNameAtApproval" TEXT;

-- The shops approved before this: today's name is the one recorded.
UPDATE "Store" s SET "ownerNameAtApproval" = u."name"
FROM "User" u
WHERE u."id" = s."ownerId" AND u."deletedAt" IS NULL AND s."status" IN ('APPROVED', 'SUSPENDED');

-- A number keeps its shop, operator and digits from the start (they may only be masked, at account
-- deletion); once approved, its dates and whether it is a change never move either.
CREATE FUNCTION "payout_number_frozen"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."storeId" <> OLD."storeId" OR NEW."operator" <> OLD."operator"
     OR (NEW."msisdn" <> OLD."msisdn" AND NEW."msisdn" <> '*******' || right(OLD."msisdn", 2))
     OR (OLD."confirmedAt" IS NOT NULL AND (NEW."confirmedAt" IS DISTINCT FROM OLD."confirmedAt" OR NEW."change" <> OLD."change"))
     OR (OLD."activeFrom" IS NOT NULL AND NEW."activeFrom" IS DISTINCT FROM OLD."activeFrom")
  THEN
    RAISE EXCEPTION 'PayoutNumber_frozen: a payout number, its shop and its dates never move' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER "PayoutNumber_frozen" BEFORE UPDATE ON "PayoutNumber" FOR EACH ROW EXECUTE FUNCTION "payout_number_frozen"();
