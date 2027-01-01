-- Story 08-16: what the owner records of money that moved outside the application, on MMGate's side:
-- the fee MMGate takes from our balance, and the owner's own withdrawals. One row per thing recorded,
-- never updated nor deleted: a mistake is answered by a row that undoes it. Its ledger entry carries
-- the row's id as its origin (PROVIDER_FEE, OWNER_WITHDRAWAL, already in the closed list of 08-04).
--
-- A new table only: no other table is locked, and no migration of the ledger.
--
-- Rollback: prisma/rollbacks/20270101020000_owner_entry.down.sql (refused once one row is recorded).
SET lock_timeout = '5s';

-- CreateEnum
CREATE TYPE "OwnerEntryKind" AS ENUM ('FEE', 'WITHDRAWAL');

-- CreateTable
CREATE TABLE "OwnerEntry" (
    "id" UUID NOT NULL,
    "kind" "OwnerEntryKind" NOT NULL,
    "amountXaf" INTEGER NOT NULL,
    "periodFrom" DATE,
    "periodTo" DATE,
    "reversesId" UUID,
    "reason" TEXT NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OwnerEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex: a row is undone once.
CREATE UNIQUE INDEX "OwnerEntry_reversesId_key" ON "OwnerEntry"("reversesId");

-- CreateIndex
CREATE INDEX "OwnerEntry_createdAt_id_idx" ON "OwnerEntry"("createdAt", "id");

-- AddForeignKey
ALTER TABLE "OwnerEntry" ADD CONSTRAINT "OwnerEntry_reversesId_fkey" FOREIGN KEY ("reversesId") REFERENCES "OwnerEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "OwnerEntry" ADD CONSTRAINT "OwnerEntry_amount" CHECK ("amountXaf" BETWEEN 1 AND 100000000);
-- A fee covers days, a withdrawal none.
ALTER TABLE "OwnerEntry" ADD CONSTRAINT "OwnerEntry_period_of_fee" CHECK (
  ("kind" = 'FEE' AND "periodFrom" IS NOT NULL AND "periodTo" IS NOT NULL) OR ("kind" = 'WITHDRAWAL' AND "periodFrom" IS NULL AND "periodTo" IS NULL)
);
ALTER TABLE "OwnerEntry" ADD CONSTRAINT "OwnerEntry_period_order" CHECK ("periodFrom" <= "periodTo");
ALTER TABLE "OwnerEntry" ADD CONSTRAINT "OwnerEntry_reason" CHECK (char_length("reason") BETWEEN 10 AND 300);

CREATE FUNCTION public.binah_owner_entry_forbid_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  -- No SQLSTATE of its own: a restrict_violation reads « Foreign key constraint violated » in Prisma.
  RAISE EXCEPTION 'Owner entries are append-only: % on % is forbidden', TG_OP, TG_TABLE_NAME;
END
$$;

CREATE TRIGGER "OwnerEntry_append_only" BEFORE UPDATE OR DELETE ON "OwnerEntry" FOR EACH ROW EXECUTE FUNCTION public.binah_owner_entry_forbid_change();
CREATE TRIGGER "OwnerEntry_no_truncate" BEFORE TRUNCATE ON "OwnerEntry" FOR EACH STATEMENT EXECUTE FUNCTION public.binah_owner_entry_forbid_change();

-- An undo is whole: the kind, amount and days of the row it undoes, which itself undoes nothing. A row
-- is never changed (above), so what is read here stays true.
CREATE FUNCTION public.binah_owner_entry_check_reversal()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "OwnerEntry" AS first
    WHERE first."id" = NEW."reversesId" AND first."reversesId" IS NULL AND first."kind" = NEW."kind" AND first."amountXaf" = NEW."amountXaf"
      AND first."periodFrom" IS NOT DISTINCT FROM NEW."periodFrom" AND first."periodTo" IS NOT DISTINCT FROM NEW."periodTo"
  ) THEN
    RAISE EXCEPTION 'An owner entry is undone by its own kind, amount and days, once and not by an undo' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER "OwnerEntry_reversal" BEFORE INSERT ON "OwnerEntry" FOR EACH ROW WHEN (NEW."reversesId" IS NOT NULL) EXECUTE FUNCTION public.binah_owner_entry_check_reversal();
