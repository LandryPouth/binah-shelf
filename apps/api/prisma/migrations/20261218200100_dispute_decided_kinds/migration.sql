-- Story 09-05: the owner's decision as a step of the dispute's thread, and its outbox message to both
-- parties. A second migration: an enum value added in a transaction is not usable in it (09-04's
-- pattern). Idempotent: a value already there is kept.
ALTER TYPE "DisputeEntryKind" ADD VALUE IF NOT EXISTS 'DECIDED';
ALTER TYPE "NotificationKind" ADD VALUE IF NOT EXISTS 'DISPUTE_DECIDED';
