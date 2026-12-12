-- Story 07-05: the expiry sweep's read, unpaid orders past their 15 minutes, oldest first.
CREATE INDEX "Order_pending_holdExpiresAt_idx" ON "Order"("holdExpiresAt") WHERE ("status" = 'PENDING_PAYMENT');
