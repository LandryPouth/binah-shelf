-- Story 16-03 (« La page des livres n'est jamais vide »): « Les plus demandés » counts the buyers of
-- the orders paid over the last 30 days; this index serves that read by status and payment date.
-- IF NOT EXISTS: the migration was renamed from 20261213140000_… when develop was merged (newer
-- migrations had landed first), so a database that ran the old name already has the index.
CREATE INDEX IF NOT EXISTS "Order_status_paidAt_idx" ON "Order"("status", "paidAt");
