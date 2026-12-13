-- Story 07-07 (« Préparer un colis »): the shop ticks each book of an accepted order as it has it in
-- hand (`OrderItem.pickedAt`, saved per item so every device of the owner sees the same progress),
-- then « Colis prêt » moves the order to READY_FOR_HANDOVER (`Order.readyAt`). Both empty on
-- existing rows: nothing to backfill.

ALTER TABLE "OrderItem" ADD COLUMN "pickedAt" TIMESTAMP(3);
ALTER TABLE "Order" ADD COLUMN "readyAt" TIMESTAMP(3);
