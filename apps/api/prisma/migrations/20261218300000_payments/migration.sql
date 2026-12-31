-- Story 08-01: the reader pays an order with Mobile Money (epic 08). A PaymentIntent per payment
-- (the collection is unique per order, gap G2) and a ProviderOperation per call to the provider,
-- written SENDING before the HTTP call; the polling job (G1) moves it to its final state.
-- Only new tables and enums: `prisma/rollbacks/20261218300000_payments.down.sql` drops them.

-- CreateEnum
CREATE TYPE "PaymentPurpose" AS ENUM ('COLLECTION', 'PAYOUT', 'REFUND');

-- CreateEnum
CREATE TYPE "PaymentOperator" AS ENUM ('MTN', 'ORANGE');

-- CreateEnum
CREATE TYPE "PaymentIntentStatus" AS ENUM ('OPEN', 'SUCCEEDED', 'FAILED');

-- CreateEnum
CREATE TYPE "ProviderOperationKind" AS ENUM ('COLLECT', 'DISBURSE');

-- CreateEnum
CREATE TYPE "ProviderOperationState" AS ENUM ('SENDING', 'ACCEPTED', 'PENDING', 'SUCCEEDED', 'CANCELLED', 'UNKNOWN', 'REQUIRES_REVIEW');

-- CreateEnum
CREATE TYPE "PaymentOrderOutcome" AS ENUM ('PAID', 'ALREADY_PAID', 'EXPIRED', 'RELEASED', 'PAYMENT_EXPIRED', 'CANCELLED', 'SHOP_SUSPENDED', 'NOT_FOUND');

-- CreateTable
CREATE TABLE "PaymentIntent" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "purpose" "PaymentPurpose" NOT NULL,
    "amountXaf" INTEGER NOT NULL,
    "operator" "PaymentOperator" NOT NULL,
    "msisdn" TEXT NOT NULL,
    "status" "PaymentIntentStatus" NOT NULL DEFAULT 'OPEN',
    "payerDeletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentIntent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProviderOperation" (
    "id" UUID NOT NULL,
    "intentId" UUID NOT NULL,
    "kind" "ProviderOperationKind" NOT NULL,
    "state" "ProviderOperationState" NOT NULL DEFAULT 'SENDING',
    "idoper" TEXT,
    "raw" JSONB,
    "nextPollAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "settledAt" TIMESTAMP(3),
    "orderOutcome" "PaymentOrderOutcome",

    CONSTRAINT "ProviderOperation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PaymentIntent_orderId_idx" ON "PaymentIntent"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentIntent_collection_once" ON "PaymentIntent"("orderId", "purpose") WHERE ("purpose" = 'COLLECTION');

-- CreateIndex
CREATE INDEX "PaymentIntent_payer_deleted_idx" ON "PaymentIntent"("payerDeletedAt") WHERE ("payerDeletedAt" IS NOT NULL);

-- CreateIndex
CREATE UNIQUE INDEX "ProviderOperation_idoper_key" ON "ProviderOperation"("idoper");

-- CreateIndex
CREATE INDEX "ProviderOperation_intentId_createdAt_idx" ON "ProviderOperation"("intentId", "createdAt");

-- CreateIndex
CREATE INDEX "ProviderOperation_due_idx" ON "ProviderOperation"("nextPollAt") WHERE ("nextPollAt" IS NOT NULL);

-- CreateIndex
CREATE UNIQUE INDEX "ProviderOperation_one_open" ON "ProviderOperation"("intentId") WHERE ("state" IN ('SENDING', 'ACCEPTED', 'PENDING', 'UNKNOWN'));

-- AddForeignKey
ALTER TABLE "PaymentIntent" ADD CONSTRAINT "PaymentIntent_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProviderOperation" ADD CONSTRAINT "ProviderOperation_intentId_fkey" FOREIGN KEY ("intentId") REFERENCES "PaymentIntent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Checks the schema cannot say (story 08-01).
ALTER TABLE "PaymentIntent" ADD CONSTRAINT "PaymentIntent_amount_positive" CHECK ("amountXaf" > 0);
ALTER TABLE "PaymentIntent" ADD CONSTRAINT "PaymentIntent_msisdn_shape" CHECK ("msisdn" ~ '^([0-9]{9}|[*]{7}[0-9]{2})$');
-- A number is masked only for a payer who deleted their account.
ALTER TABLE "PaymentIntent" ADD CONSTRAINT "PaymentIntent_masked_when_deleted" CHECK ("msisdn" !~ '^[*]' OR "payerDeletedAt" IS NOT NULL);
ALTER TABLE "ProviderOperation" ADD CONSTRAINT "ProviderOperation_attempts_non_negative" CHECK ("attempts" >= 0);
-- An operation MMGate inserted (accepted, pending, paid) always has its IDOPER.
ALTER TABLE "ProviderOperation" ADD CONSTRAINT "ProviderOperation_idoper_when_inserted" CHECK ("state" NOT IN ('ACCEPTED', 'PENDING', 'SUCCEEDED') OR "idoper" IS NOT NULL);
-- A final operation has its time; a collection that succeeded has what markPaid answered.
ALTER TABLE "ProviderOperation" ADD CONSTRAINT "ProviderOperation_settled_when_final" CHECK ("state" NOT IN ('SUCCEEDED', 'CANCELLED') OR "settledAt" IS NOT NULL);
ALTER TABLE "ProviderOperation" ADD CONSTRAINT "ProviderOperation_outcome_when_collected" CHECK ("kind" <> 'COLLECT' OR "state" <> 'SUCCEEDED' OR "orderOutcome" IS NOT NULL);
