-- Story 10-03: the owner suspends a shop, then may reinstate it.
-- SUSPENDED is a status of its own: every public read and every seller write already asks for
-- APPROVED (`approvedShop`, `inApprovedShop`, `ownApprovedShop`), so a suspended shop is hidden
-- and locked without any new filter. The reason lives in the journal (`SHOP_SUSPENDED`), never here.
-- The new value is used by the next migration only: PostgreSQL refuses it in the transaction that adds it.
ALTER TYPE "StoreStatus" ADD VALUE 'SUSPENDED';

ALTER TABLE "Store" ADD COLUMN "suspendedAt" TIMESTAMP(3);
