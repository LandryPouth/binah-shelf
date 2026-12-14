-- Reverse of migrations/20261214230100_reader_week_picks (story 11-07, review round 2). Not run by Prisma.
-- Runbook, on a database where the merge of 11-07 is reverted (run it before
-- 20261214230000_connected_home.down.sql):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261214230100_reader_week_picks.down.sql
-- Lossy on purpose: the week's picks are forgotten; they are worked out again from the reader's
-- signals (the list may then differ until next Monday).

DROP TABLE "ReaderWeekPicks";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261214230100_reader_week_picks';
