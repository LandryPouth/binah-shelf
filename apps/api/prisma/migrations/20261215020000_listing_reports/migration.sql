-- Story 10-05: « Signaler » a copy. One report per reader and copy while open; the owner closes
-- every open report of a copy at once, « Retirer » (REMOVED) or « Ignorer » (DISMISSED).

-- CreateEnum
CREATE TYPE "ListingReportReason" AS ENUM ('OTHER_COPY_PHOTOS', 'MISLEADING_CONDITION', 'PIRATED', 'OTHER');

-- CreateEnum
CREATE TYPE "ListingReportOutcome" AS ENUM ('REMOVED', 'DISMISSED');

-- CreateTable
CREATE TABLE "ListingReport" (
    "id" UUID NOT NULL,
    "listingId" UUID NOT NULL,
    "reporterId" UUID,
    "reason" "ListingReportReason" NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),
    "closedById" UUID,
    "outcome" "ListingReportOutcome",

    CONSTRAINT "ListingReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ListingReport_listingId_idx" ON "ListingReport"("listingId");

-- CreateIndex
CREATE INDEX "ListingReport_reporterId_createdAt_idx" ON "ListingReport"("reporterId", "createdAt");

-- AddForeignKey
ALTER TABLE "ListingReport" ADD CONSTRAINT "ListingReport_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListingReport" ADD CONSTRAINT "ListingReport_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListingReport" ADD CONSTRAINT "ListingReport_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- One open report per reader and copy (Prisma cannot express a partial index): a second « Signaler »
-- answers the first; once the owner closes it, the same reader may report the copy again.
CREATE UNIQUE INDEX "ListingReport_open_per_reader" ON "ListingReport"("listingId", "reporterId") WHERE "closedAt" IS NULL;

-- The guichet reads the open reports, oldest first.
CREATE INDEX "ListingReport_open_createdAt_idx" ON "ListingReport"("createdAt") WHERE "closedAt" IS NULL;

-- The note: 1 to 300 characters when given (the API trims it), required for « Autre ».
ALTER TABLE "ListingReport" ADD CONSTRAINT "ListingReport_note_length" CHECK ("note" IS NULL OR char_length("note") BETWEEN 1 AND 300);
ALTER TABLE "ListingReport" ADD CONSTRAINT "ListingReport_other_has_note" CHECK ("reason" <> 'OTHER' OR "note" IS NOT NULL);

-- Closed whole: a closed report has its date and its outcome, an open one neither.
ALTER TABLE "ListingReport" ADD CONSTRAINT "ListingReport_closed_whole" CHECK (("closedAt" IS NULL) = ("outcome" IS NULL));
