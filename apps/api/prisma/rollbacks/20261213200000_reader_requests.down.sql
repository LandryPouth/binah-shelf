-- Reverse of migrations/20261213200000_reader_requests (story 11-04). Not run by Prisma.
-- Runbook, on a database where the merge of 11-04 is reverted:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261213200000_reader_requests.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Lossy, and said so: every « moi aussi », the requests' details, budgets, links and found facts
-- are dropped; a FOUND request goes back to OPEN; the REQUEST_FOUND outbox rows are deleted
-- (Postgres cannot drop an enum value: the type is rebuilt without it).

DROP TABLE "RequestSupport";
UPDATE "BookRequest" SET "status" = 'OPEN' WHERE "status" = 'FOUND';
ALTER TABLE "BookRequest"
  DROP CONSTRAINT "BookRequest_found_facts",
  DROP COLUMN "author",
  DROP COLUMN "details",
  DROP COLUMN "acceptedCondition",
  DROP COLUMN "budgetXaf",
  DROP COLUMN "school",
  DROP COLUMN "bookId",
  DROP COLUMN "supportCount",
  DROP COLUMN "foundAt",
  DROP COLUMN "foundShops",
  DROP COLUMN "foundPriceXaf",
  DROP COLUMN "foundShopName",
  DROP COLUMN "foundCondition",
  DROP COLUMN "hiddenAt";
DROP TYPE "RequestCondition";

DELETE FROM "Notification" WHERE "kind" = 'REQUEST_FOUND';
ALTER TYPE "NotificationKind" RENAME TO "NotificationKind_old";
CREATE TYPE "NotificationKind" AS ENUM ('REQUEST_ANSWERED');
ALTER TABLE "Notification" ALTER COLUMN "kind" TYPE "NotificationKind" USING ("kind"::text::"NotificationKind");
DROP TYPE "NotificationKind_old";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261213200000_reader_requests';
