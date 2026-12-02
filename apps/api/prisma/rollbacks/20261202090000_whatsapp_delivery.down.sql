-- Reverse of migrations/20261202090000_whatsapp_delivery (story 03-06). Not run by Prisma.
-- Runbook, on a database where the merge of 03-06 is reverted (unregister the webhook URL in
-- the Meta app first, or Meta retries against a 404 for 36 h):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261202090000_whatsapp_delivery.down.sql
-- One transaction (`-1`): the last statement deletes the migration's `_prisma_migrations` row, so
-- a later `prisma migrate deploy` applies it again (`prisma migrate resolve --rolled-back` refuses
-- an applied migration, P3012).
-- LOSSY: the delivery statuses and the received events are dropped. Codes stay, and keep working:
-- 03-02 never read these columns.

DROP TABLE "WhatsAppEvent";
ALTER TABLE "PhoneVerification" DROP CONSTRAINT "PhoneVerification_delivery_sent",
DROP CONSTRAINT "PhoneVerification_delivery_error",
DROP COLUMN "deliveryUpdatedAt",
DROP COLUMN "deliveryError",
DROP COLUMN "deliveryStatus";
DROP TYPE "PhoneDeliveryFailure";
DROP TYPE "PhoneDeliveryStatus";

-- Last: forget the migration, in the same transaction as the reverse above.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261202090000_whatsapp_delivery';
