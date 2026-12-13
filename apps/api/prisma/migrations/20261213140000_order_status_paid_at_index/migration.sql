-- Story 16-03 (« La page des livres n'est jamais vide »): « Les plus demandés » counts the buyers of
-- the orders paid over the last 30 days; this index serves that read by status and payment date.
CREATE INDEX "Order_status_paidAt_idx" ON "Order"("status", "paidAt");
