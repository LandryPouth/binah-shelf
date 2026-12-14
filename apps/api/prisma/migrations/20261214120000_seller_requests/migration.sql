-- Story 11-05: the shops' « Demandes » (answer's condition, availability and book; the shop’s last visit of « Demandes »)
-- and the copy's table-of-contents photo. Rollback: prisma/rollbacks/20261214120000_seller_requests.down.sql.

-- CreateEnum
CREATE TYPE "ListingPhotoKind" AS ENUM ('PHOTO', 'TABLE_OF_CONTENTS');

-- CreateEnum
CREATE TYPE "AnswerAvailability" AS ENUM ('IN_SHOP', 'ORDER_7_DAYS', 'ORDER_15_DAYS');

-- AlterTable
ALTER TABLE "ListingPhoto" ADD COLUMN     "kind" "ListingPhotoKind" NOT NULL DEFAULT 'PHOTO';

-- AlterTable
ALTER TABLE "RequestAnswer" ADD COLUMN     "availability" "AnswerAvailability",
ADD COLUMN     "bookId" UUID,
ADD COLUMN     "condition" "BookCondition";

-- CreateTable
CREATE TABLE "RequestVisit" (
    "storeId" UUID NOT NULL,
    "seenAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RequestVisit_pkey" PRIMARY KEY ("storeId")
);

-- CreateIndex
CREATE UNIQUE INDEX "ListingPhoto_one_table_of_contents" ON "ListingPhoto"("listingId") WHERE ("kind" = 'TABLE_OF_CONTENTS');

-- CreateIndex
CREATE INDEX "RequestAnswer_bookId_idx" ON "RequestAnswer"("bookId");

-- AddForeignKey
ALTER TABLE "RequestAnswer" ADD CONSTRAINT "RequestAnswer_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequestVisit" ADD CONSTRAINT "RequestVisit_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- An answer of 11-05 carries both its condition and its availability; one of 11-01 neither.
ALTER TABLE "RequestAnswer" ADD CONSTRAINT "RequestAnswer_offer_both" CHECK (("condition" IS NULL) = ("availability" IS NULL));
