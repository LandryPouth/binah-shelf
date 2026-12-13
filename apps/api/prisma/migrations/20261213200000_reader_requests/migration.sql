-- Story 11-04: the full « On cherche… » (author, details, accepted condition, budget, « Programme
-- scolaire », the book it is linked to, « moi aussi », found, hidden by the owner). Reverse:
-- prisma/rollbacks/20261213200000_reader_requests.down.sql

-- CreateEnum
CREATE TYPE "RequestCondition" AS ENUM ('NEW_ONLY', 'USED', 'ANY');

-- AlterEnum (IF NOT EXISTS: the rollback leaves the label, so the migration applies again)
ALTER TYPE "NotificationKind" ADD VALUE IF NOT EXISTS 'REQUEST_FOUND';

-- AlterTable
ALTER TABLE "BookRequest"
  ADD COLUMN "author" TEXT,
  ADD COLUMN "details" TEXT,
  ADD COLUMN "acceptedCondition" "RequestCondition" NOT NULL DEFAULT 'ANY',
  ADD COLUMN "budgetXaf" INTEGER,
  ADD COLUMN "school" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "bookId" UUID,
  ADD COLUMN "supportCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "foundAt" TIMESTAMP(3),
  ADD COLUMN "foundShops" INTEGER,
  ADD COLUMN "foundPriceXaf" INTEGER,
  ADD COLUMN "foundShopName" TEXT,
  ADD COLUMN "foundCondition" "BookCondition",
  ADD COLUMN "hiddenAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "RequestSupport" (
    "requestId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RequestSupport_pkey" PRIMARY KEY ("requestId","userId")
);

-- CreateIndex
CREATE INDEX "RequestSupport_userId_idx" ON "RequestSupport"("userId");

-- CreateIndex
CREATE INDEX "BookRequest_status_supportCount_createdAt_idx" ON "BookRequest"("status", "supportCount", "createdAt");

-- CreateIndex
CREATE INDEX "BookRequest_status_foundAt_idx" ON "BookRequest"("status", "foundAt");

-- CreateIndex
CREATE INDEX "BookRequest_bookId_idx" ON "BookRequest"("bookId");

-- AddForeignKey
ALTER TABLE "BookRequest" ADD CONSTRAINT "BookRequest_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequestSupport" ADD CONSTRAINT "RequestSupport_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "BookRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequestSupport" ADD CONSTRAINT "RequestSupport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Rules the database keeps whatever the writer (story 11-04).
ALTER TABLE "BookRequest" ADD CONSTRAINT "BookRequest_author_length" CHECK ("author" IS NULL OR (char_length("author") BETWEEN 1 AND 80 AND "author" = btrim("author")));
ALTER TABLE "BookRequest" ADD CONSTRAINT "BookRequest_details_length" CHECK ("details" IS NULL OR (char_length("details") BETWEEN 1 AND 160 AND "details" = btrim("details")));
ALTER TABLE "BookRequest" ADD CONSTRAINT "BookRequest_budget_range" CHECK ("budgetXaf" IS NULL OR "budgetXaf" BETWEEN 500 AND 200000);
ALTER TABLE "BookRequest" ADD CONSTRAINT "BookRequest_support_count_not_negative" CHECK ("supportCount" >= 0);
-- Found: dated, with what it was found at; never otherwise.
ALTER TABLE "BookRequest" ADD CONSTRAINT "BookRequest_found_facts" CHECK (
  ("status" = 'FOUND' AND "foundAt" IS NOT NULL AND "foundShops" >= 1 AND "foundPriceXaf" > 0
     AND ("foundShops" = 1) = ("foundShopName" IS NOT NULL AND "foundCondition" IS NOT NULL))
  OR ("status" <> 'FOUND' AND "foundAt" IS NULL AND "foundShops" IS NULL AND "foundPriceXaf" IS NULL AND "foundShopName" IS NULL AND "foundCondition" IS NULL)
);

-- « Une photo de la couverture ? »: a reader's upload, through the listings' photo pipeline.
ALTER TABLE "PhotoUpload" ALTER COLUMN "storeId" DROP NOT NULL,
  ADD COLUMN "userId" UUID;
CREATE INDEX "PhotoUpload_userId_createdAt_idx" ON "PhotoUpload"("userId", "createdAt");
ALTER TABLE "PhotoUpload" ADD CONSTRAINT "PhotoUpload_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
-- A shop's or a reader's, never both (ownerless once the reader's account is gone).
ALTER TABLE "PhotoUpload" ADD CONSTRAINT "PhotoUpload_one_owner" CHECK ("storeId" IS NULL OR "userId" IS NULL);

ALTER TABLE "BookRequest" ADD COLUMN "photoUploadId" UUID, ADD COLUMN "photoUrl" TEXT;
CREATE UNIQUE INDEX "BookRequest_photoUploadId_key" ON "BookRequest"("photoUploadId");
ALTER TABLE "BookRequest" ADD CONSTRAINT "BookRequest_photoUploadId_fkey" FOREIGN KEY ("photoUploadId") REFERENCES "PhotoUpload"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BookRequest" ADD CONSTRAINT "BookRequest_photo_both" CHECK (("photoUploadId" IS NULL) = ("photoUrl" IS NULL));
