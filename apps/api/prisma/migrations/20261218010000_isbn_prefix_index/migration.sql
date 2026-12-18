-- « L'ISBN se complète en tapant » (story 15-09): the studio asks for the editions whose ISBN starts
-- with the typed digits (`"isbn" LIKE '978207%'`) on every keystroke. The unique index on "isbn" uses
-- the database's collation and cannot serve a LIKE prefix; `text_pattern_ops` can.
-- Rollback: prisma/rollbacks/20261218010000_isbn_prefix_index.down.sql

-- CreateIndex
CREATE INDEX "BookEdition_isbn_prefix_idx" ON "BookEdition"("isbn" text_pattern_ops);
