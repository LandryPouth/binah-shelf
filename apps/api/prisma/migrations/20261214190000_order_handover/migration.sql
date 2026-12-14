-- Story 09-01 (« Remise par code »): the shop types the reader's 4-digit code and the order moves
-- READY_FOR_HANDOVER → HANDED_OVER. The code is never stored: it is HMAC(HANDOVER_CODE_SECRET,
-- id:generation), so the order only keeps its generation (1). Every typed code is an attempt row
-- (right or wrong, never the code), read by the lock: 5 wrong in 15 minutes hold the handover.
-- Nothing to backfill: no order is handed over yet.
-- Idempotent: renamed from 20261214120000_… when develop was merged (newer migrations had landed
-- first), so a database that ran the old name already has every object below.

ALTER TYPE "OrderStatus" ADD VALUE IF NOT EXISTS 'HANDED_OVER' AFTER 'READY_FOR_HANDOVER';

ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "handedOverAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "handedOverBy" UUID,
  ADD COLUMN IF NOT EXISTS "handoverCodeGeneration" INTEGER NOT NULL DEFAULT 1;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Order_handedOverBy_fkey') THEN
    ALTER TABLE "Order" ADD CONSTRAINT "Order_handedOverBy_fkey" FOREIGN KEY ("handedOverBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Order_handoverCodeGeneration_positive') THEN
    ALTER TABLE "Order" ADD CONSTRAINT "Order_handoverCodeGeneration_positive" CHECK ("handoverCodeGeneration" >= 1);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "HandoverCodeAttempt" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "actorId" UUID,
    "ok" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HandoverCodeAttempt_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "HandoverCodeAttempt_orderId_createdAt_idx" ON "HandoverCodeAttempt"("orderId", "createdAt");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'HandoverCodeAttempt_orderId_fkey') THEN
    ALTER TABLE "HandoverCodeAttempt" ADD CONSTRAINT "HandoverCodeAttempt_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'HandoverCodeAttempt_actorId_fkey') THEN
    ALTER TABLE "HandoverCodeAttempt" ADD CONSTRAINT "HandoverCodeAttempt_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
