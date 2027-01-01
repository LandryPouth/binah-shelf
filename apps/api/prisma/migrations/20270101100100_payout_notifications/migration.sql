-- Story 08-06: « Versement envoyé » and « numéro refusé », to the shop owner's account. A second
-- migration: an enum value added in a transaction is not usable in it (09-04's pattern). Idempotent:
-- a value already there is kept.
ALTER TYPE "NotificationKind" ADD VALUE IF NOT EXISTS 'PAYOUT_SENT';
ALTER TYPE "NotificationKind" ADD VALUE IF NOT EXISTS 'PAYOUT_NUMBER_REFUSED';
