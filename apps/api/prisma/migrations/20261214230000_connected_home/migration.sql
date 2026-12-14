-- Story 11-07: the connected home. The reader's tastes and the books they opened, both owned by
-- `home`, both removed with the account (cascade on a hard delete; `home`'s deletion hook on the
-- anonymisation). A view is one row per reader, book and Douala day (CHECK ProductView_day_iso).

-- CreateEnum
CREATE TYPE "ReaderTasteKind" AS ENUM ('ROMANS', 'SCOLAIRE', 'JEUNESSE', 'BUSINESS', 'BD_MANGAS', 'RELIGION', 'ESSAIS', 'ENGLISH', 'USED');

-- CreateTable
CREATE TABLE "ReaderTaste" (
    "userId" UUID NOT NULL,
    "taste" "ReaderTasteKind" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReaderTaste_pkey" PRIMARY KEY ("userId","taste")
);

-- CreateTable
CREATE TABLE "ProductView" (
    "userId" UUID NOT NULL,
    "bookId" UUID NOT NULL,
    "day" TEXT NOT NULL,
    "viewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductView_pkey" PRIMARY KEY ("userId","bookId","day"),
    CONSTRAINT "ProductView_day_iso" CHECK ("day" ~ '^\d{4}-\d{2}-\d{2}$')
);

-- CreateIndex
CREATE INDEX "ProductView_viewedAt_idx" ON "ProductView"("viewedAt");

-- CreateIndex
CREATE INDEX "ProductView_userId_viewedAt_idx" ON "ProductView"("userId", "viewedAt");

-- AddForeignKey
ALTER TABLE "ReaderTaste" ADD CONSTRAINT "ReaderTaste_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductView" ADD CONSTRAINT "ProductView_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductView" ADD CONSTRAINT "ProductView_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book"("id") ON DELETE CASCADE ON UPDATE CASCADE;
