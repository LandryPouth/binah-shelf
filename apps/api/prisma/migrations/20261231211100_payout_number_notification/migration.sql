-- Story 08-05: the notice to a shop's current payout number that a new one takes over in 72 h. A
-- second migration: an enum value added in a transaction is not usable in it (09-04's pattern).
-- Idempotent: a value already there is kept.
ALTER TYPE "NotificationKind" ADD VALUE IF NOT EXISTS 'PAYOUT_NUMBER_CHANGING';
