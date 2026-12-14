-- Story 09-02: the order tracking messages of the outbox (epic 11), one kind per step the reader
-- follows. Idempotent: an enum value already there is kept.
ALTER TYPE "NotificationKind" ADD VALUE IF NOT EXISTS 'ORDER_ACCEPTED';
ALTER TYPE "NotificationKind" ADD VALUE IF NOT EXISTS 'ORDER_READY';
ALTER TYPE "NotificationKind" ADD VALUE IF NOT EXISTS 'ORDER_HANDED_OVER';
