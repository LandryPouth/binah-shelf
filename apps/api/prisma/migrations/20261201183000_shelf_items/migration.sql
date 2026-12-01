-- Story 06-06: « Mon étagère », the copies a reader keeps aside (one shop's listing each).
-- Rollback (by hand): DROP TABLE "ShelfItem"; (readers' kept copies are lost).

-- CreateTable
CREATE TABLE "ShelfItem" (
    "userId" UUID NOT NULL,
    "listingId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShelfItem_pkey" PRIMARY KEY ("userId","listingId")
);

-- CreateIndex
CREATE INDEX "ShelfItem_listingId_idx" ON "ShelfItem"("listingId");

-- AddForeignKey
ALTER TABLE "ShelfItem" ADD CONSTRAINT "ShelfItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShelfItem" ADD CONSTRAINT "ShelfItem_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

