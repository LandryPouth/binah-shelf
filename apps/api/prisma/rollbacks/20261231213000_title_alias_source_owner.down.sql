-- Rollback of migration 20261231213000_title_alias_source_owner (story 15-12): nothing to do.
-- Postgres cannot drop a value of an enum, and the previous code never writes `OWNER`:
-- 20261231213200's rollback, run first, turns the `OWNER` titles into catalogue matches. Applying the
-- migration again is safe (`IF NOT EXISTS`), so its line in "_prisma_migrations" stays.
SELECT 1;
