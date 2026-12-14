-- Story 09-01 (« Remise par code »): the shop types the reader's 4-digit code and the order moves
-- READY_FOR_HANDOVER → HANDED_OVER. The code is never stored: it is HMAC(HANDOVER_CODE_SECRET,
-- id:generation), so the order only keeps its generation (1). Every typed code is an attempt row
-- (right or wrong, never the code), read by the lock: 5 wrong in 15 minutes hold the handover.
-- Nothing to backfill: no order is handed over yet.

ALTER TYPE "OrderStatus" ADD VALUE 'HANDED_OVER' AFTER 'READY_FOR_HANDOVER';

ALTER TABLE "Order" ADD COLUMN "handedOverAt" TIMESTAMP(3),
  ADD COLUMN "handedOverBy" UUID,
  ADD COLUMN "handoverCodeGeneration" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Order" ADD CONSTRAINT "Order_handedOverBy_fkey" FOREIGN KEY ("handedOverBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Order" ADD CONSTRAINT "Order_handoverCodeGeneration_positive" CHECK ("handoverCodeGeneration" >= 1);

CREATE TABLE "HandoverCodeAttempt" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "actorId" UUID,
    "ok" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HandoverCodeAttempt_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "HandoverCodeAttempt_orderId_createdAt_idx" ON "HandoverCodeAttempt"("orderId", "createdAt");

ALTER TABLE "HandoverCodeAttempt" ADD CONSTRAINT "HandoverCodeAttempt_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HandoverCodeAttempt" ADD CONSTRAINT "HandoverCodeAttempt_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
