-- Story 18-04: the blind ratings after a handover. One row per order and side; a reader's has stars,
-- the shop's tags only. Public from "publishAt".

-- CreateEnum
CREATE TYPE "RatingSide" AS ENUM ('READER', 'SHOP');

-- CreateEnum
CREATE TYPE "RatingTag" AS ENUM ('WELL_PACKED', 'ON_TIME', 'AS_DESCRIBED', 'COURTEOUS');

-- CreateTable
CREATE TABLE "Rating" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "side" "RatingSide" NOT NULL,
    "readerId" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "stars" INTEGER,
    "tags" "RatingTag"[],
    "comment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishAt" TIMESTAMP(3) NOT NULL,
    "reply" TEXT,
    "repliedAt" TIMESTAMP(3),
    "hiddenAt" TIMESTAMP(3),

    CONSTRAINT "Rating_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Rating_storeId_side_readerId_createdAt_idx" ON "Rating"("storeId", "side", "readerId", "createdAt");

-- CreateIndex
CREATE INDEX "Rating_readerId_side_publishAt_idx" ON "Rating"("readerId", "side", "publishAt");

-- CreateIndex
CREATE UNIQUE INDEX "Rating_orderId_side_key" ON "Rating"("orderId", "side");

-- AddForeignKey
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_readerId_fkey" FOREIGN KEY ("readerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Stars: a reader's rating only, 1 to 5.
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_stars" CHECK (("side" = 'READER') = ("stars" IS NOT NULL) AND ("stars" IS NULL OR "stars" BETWEEN 1 AND 5));

-- Each side's own tags; the shop ticks at least one. Prisma writes a list column nullable: refused here.
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_tags" CHECK ("tags" IS NOT NULL AND CASE "side"
  WHEN 'READER' THEN "tags" <@ ARRAY['WELL_PACKED', 'ON_TIME', 'AS_DESCRIBED']::"RatingTag"[]
  ELSE "tags" <@ ARRAY['ON_TIME', 'COURTEOUS']::"RatingTag"[] AND cardinality("tags") >= 1
END);

-- The comment is the reader's, 1 to 500 characters (the API tidies it).
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_comment" CHECK ("comment" IS NULL OR ("side" = 'READER' AND char_length("comment") BETWEEN 1 AND 500));

-- The shop's answer comes whole, 1 to 500 characters, and only to a comment.
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_reply_whole" CHECK (("reply" IS NULL) = ("repliedAt" IS NULL) AND ("reply" IS NULL OR (char_length("reply") BETWEEN 1 AND 500 AND "comment" IS NOT NULL)));

-- Only a comment is hidden: the stars stay.
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_hidden" CHECK ("hiddenAt" IS NULL OR "comment" IS NOT NULL);
