-- Story 09-04: the dispute messages of the outbox (epic 11): to the shop when a reader opens a
-- dispute, to the reader when the shop answers. Idempotent: an enum value already there is kept.
ALTER TYPE "NotificationKind" ADD VALUE IF NOT EXISTS 'DISPUTE_OPENED';
ALTER TYPE "NotificationKind" ADD VALUE IF NOT EXISTS 'DISPUTE_ANSWERED';
