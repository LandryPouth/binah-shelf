-- Story 11-06: the shelf's alerts. Each kept copy remembers the price last announced (or kept
-- at) and whether it was in stock, so the sweep tells the reader once about a drop (at most once
-- a week) and once each time the copy comes back. Rollback: prisma/rollbacks/20261214130000_shelf_alerts.down.sql.
ALTER TYPE "NotificationKind" ADD VALUE IF NOT EXISTS 'SHELF_PRICE_DROP';
ALTER TYPE "NotificationKind" ADD VALUE IF NOT EXISTS 'SHELF_BACK_IN_STOCK';

ALTER TABLE "ShelfItem"
  ADD COLUMN "seenPriceXaf" INTEGER,
  ADD COLUMN "seenInStock" BOOLEAN,
  ADD COLUMN "priceDropNotifiedAt" TIMESTAMP(3),
  ADD COLUMN "backInStockNotifiedAt" TIMESTAMP(3),
  ADD COLUMN "droppedFromXaf" INTEGER,
  ADD COLUMN "priceDropSeenAt" TIMESTAMP(3);

-- Existing rows start from their copy as it is now: no alert for what happened before.
-- In stock = rule P3 (published, on hand minus held above zero) in an approved shop, as `copiesWithStock` reads it.
UPDATE "ShelfItem" si
SET "seenPriceXaf" = l."priceXaf",
    "seenInStock" = (l."status" = 'PUBLISHED' AND l."quantity" - l."reservedQuantity" > 0 AND s."status" = 'APPROVED')
FROM "Listing" l
JOIN "Store" s ON s."id" = l."storeId"
WHERE l."id" = si."listingId";

-- Both stay nullable: code from before this story keeps copies without them (a deploy window, a
-- revert), and the sweep then sets them silently from the copy as it is, announcing nothing.

-- The sweep reads each reader's last price-drop message.
CREATE INDEX "ShelfItem_userId_priceDropNotifiedAt_idx" ON "ShelfItem" ("userId", "priceDropNotifiedAt");
