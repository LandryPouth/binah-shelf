-- Story 15-12: the source of a title the owner gives by hand (story 15-16 writes it). Sure by itself,
-- and first among the links (20261231180000_one_book_two_titles). Its own migration: a new enum value
-- cannot be used in the transaction that adds it.
-- Rollback: prisma/rollbacks/20261231170000_title_alias_source_owner.down.sql.
ALTER TYPE "BookTitleAliasSource" ADD VALUE IF NOT EXISTS 'OWNER';
