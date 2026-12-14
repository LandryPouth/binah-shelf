-- Story 11-01: reader requests, shop answers and the WhatsApp outbox. Reverse: prisma/rollbacks/20261213170000_book_requests_and_notifications.down.sql

-- CreateEnum
CREATE TYPE "BookRequestStatus" AS ENUM ('OPEN', 'FOUND', 'CLOSED');

-- CreateEnum
CREATE TYPE "NotificationKind" AS ENUM ('REQUEST_ANSWERED');

-- CreateEnum
CREATE TYPE "NotificationChannel" AS ENUM ('WHATSAPP');

-- CreateEnum
CREATE TYPE "NotificationStatus" AS ENUM ('QUEUED', 'SENDING', 'SENT', 'SKIPPED', 'FAILED');

-- CreateEnum
CREATE TYPE "NotificationSkipReason" AS ENUM ('NO_VERIFIED_NUMBER', 'NOT_CONFIGURED', 'REF_GONE', 'PROVIDER_ERROR', 'TOO_MANY_ATTEMPTS');

-- CreateTable
CREATE TABLE "BookRequest" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "city" "City" NOT NULL,
    "status" "BookRequestStatus" NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BookRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RequestAnswer" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "priceXaf" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RequestAnswer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "kind" "NotificationKind" NOT NULL,
    "channel" "NotificationChannel" NOT NULL DEFAULT 'WHATSAPP',
    "status" "NotificationStatus" NOT NULL DEFAULT 'QUEUED',
    "skipReason" "NotificationSkipReason",
    "providerMessageId" TEXT,
    "refType" TEXT NOT NULL,
    "refId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    "claimedAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BookRequest_city_status_createdAt_idx" ON "BookRequest"("city", "status", "createdAt");

-- CreateIndex
CREATE INDEX "BookRequest_userId_createdAt_idx" ON "BookRequest"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "RequestAnswer_storeId_idx" ON "RequestAnswer"("storeId");

-- CreateIndex
CREATE UNIQUE INDEX "RequestAnswer_requestId_storeId_key" ON "RequestAnswer"("requestId", "storeId");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_providerMessageId_key" ON "Notification"("providerMessageId");

-- CreateIndex
CREATE INDEX "Notification_status_createdAt_idx" ON "Notification"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_userId_idx" ON "Notification"("userId");

-- AddForeignKey
ALTER TABLE "BookRequest" ADD CONSTRAINT "BookRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequestAnswer" ADD CONSTRAINT "RequestAnswer_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "BookRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequestAnswer" ADD CONSTRAINT "RequestAnswer_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Rules the database keeps whatever the writer (story 11-01).
ALTER TABLE "BookRequest" ADD CONSTRAINT "BookRequest_title_length" CHECK (char_length("title") BETWEEN 2 AND 120 AND "title" = btrim("title"));
ALTER TABLE "BookRequest" ADD CONSTRAINT "BookRequest_expires_after_created" CHECK ("expiresAt" > "createdAt");
ALTER TABLE "RequestAnswer" ADD CONSTRAINT "RequestAnswer_price_range" CHECK ("priceXaf" BETWEEN 100 AND 500000);
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_sent_at_with_status" CHECK (("status" = 'SENT') = ("sentAt" IS NOT NULL));
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_reason_with_status" CHECK (
  ("status" IN ('QUEUED', 'SENDING', 'SENT') AND "skipReason" IS NULL)
  OR ("status" = 'SKIPPED' AND "skipReason" IS NOT NULL AND "skipReason" IN ('NO_VERIFIED_NUMBER', 'NOT_CONFIGURED', 'REF_GONE'))
  OR ("status" = 'FAILED' AND "skipReason" IS NOT NULL AND "skipReason" IN ('PROVIDER_ERROR', 'TOO_MANY_ATTEMPTS'))
);
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_claimed_when_sending" CHECK ("status" <> 'SENDING' OR "claimedAt" IS NOT NULL);
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_attempts_not_negative" CHECK ("attempts" >= 0);
