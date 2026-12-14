-- Reverse of migrations/20261214130000_shelf_alerts (story 11-06). Not run by Prisma.
-- Runbook, when the merge of 11-06 is reverted: run it right BEFORE the reverted code starts, as
-- the reverted release's pre-deploy step (Render's pre-deploy command), never after it is up:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261214130000_shelf_alerts.down.sql
-- Why that order: the reverted code's Prisma client does not know the `SHELF_*` notification
-- kinds, so any such outbox row left makes its reads fail (the outbox sweep, every minute) until
-- the rows are gone. Run before, the 11-06 code still serving the switch-over loses its shelf
-- columns for those seconds (shelf reads fail, then the reverted code serves them); nothing is
-- lost that the script does not drop anyway.
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again.
-- Lossy, and said so: the shelf's baselines and alert dates go, and so do the shelf alerts'
-- outbox rows. The kept copies themselves are unchanged.
-- The two labels stay in "NotificationKind": Postgres cannot drop an enum value, and rebuilding
-- the type from a fixed list would drop the kinds later stories add. Nothing uses them once the
-- rows are gone; the migration adds them `IF NOT EXISTS`, so it applies again.

DELETE FROM "Notification" WHERE "kind" IN ('SHELF_PRICE_DROP', 'SHELF_BACK_IN_STOCK');
DROP INDEX "ShelfItem_userId_priceDropNotifiedAt_idx";
ALTER TABLE "ShelfItem"
  DROP COLUMN "seenPriceXaf",
  DROP COLUMN "seenInStock",
  DROP COLUMN "priceDropNotifiedAt",
  DROP COLUMN "backInStockNotifiedAt",
  DROP COLUMN "droppedFromXaf",
  DROP COLUMN "priceDropSeenAt";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261214130000_shelf_alerts';
