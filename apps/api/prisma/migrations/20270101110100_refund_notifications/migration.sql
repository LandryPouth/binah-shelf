-- Story 08-07: the reader is told on WhatsApp that their refund was sent. A value of its own file:
-- Postgres refuses to use a new enum value in the transaction that adds it.
ALTER TYPE "NotificationKind" ADD VALUE IF NOT EXISTS 'REFUND_SENT';
