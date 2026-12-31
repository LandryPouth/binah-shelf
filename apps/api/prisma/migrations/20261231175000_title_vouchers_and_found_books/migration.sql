-- Story 15-12 (review round 1): two facts the pairs and the requests need, before 20261231180000.
--
-- "BookTitleAliasVoucher"."publishedAt": the day a published copy of the shop first carried the title.
-- A draft vouches for nothing (15-03): its voucher has none, and it is written at publication. The row
-- itself is still written when the title is typed: 15-03's catalogue link asks which shops took part.
-- The default is for the previous code, which names no column: it keeps counting as it did.
--
-- "BookRequest"."foundBookIds": the printings of the copies a request was found with. The sweep opens a
-- request again once one of them left the work of the book asked for, never because a copy was sold.
--
-- Its own migration, so that 20261231180000, which holds its locks longer, never blocks a reader. Here
-- each ADD COLUMN takes its table for itself (no rewrite) and keeps it until COMMIT: reads of
-- "BookRequest" and "BookTitleAliasVoucher" wait for the two updates below.
-- Cancelled or refused by lock_timeout, nothing is applied: `prisma migrate resolve --rolled-back
-- 20261231175000_title_vouchers_and_found_books`, then deploy again.
-- Rollback: prisma/rollbacks/20261231175000_title_vouchers_and_found_books.down.sql.

BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE "BookTitleAliasVoucher" ADD COLUMN "publishedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "BookRequest" ADD COLUMN "foundBookIds" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[];

-- The vouchers already there were written when the title was typed: none for one a shop typed only on
-- drafts still here (a claim gone says nothing: it keeps its date).
UPDATE "BookTitleAliasVoucher" v SET "publishedAt" = CASE
  WHEN EXISTS (SELECT 1 FROM "BookTitleAliasClaim" c JOIN "Listing" l ON l."id" = c."listingId"
      WHERE c."aliasId" = v."aliasId" AND c."storeId" = v."storeId")
    AND NOT EXISTS (SELECT 1 FROM "BookTitleAliasClaim" c JOIN "Listing" l ON l."id" = c."listingId"
      WHERE c."aliasId" = v."aliasId" AND c."storeId" = v."storeId" AND l."publishedAt" IS NOT NULL)
  THEN NULL
  ELSE v."createdAt"
END;

-- A request found before this was found by copies of its own book (no pair existed yet): recorded so,
-- so that removing a title never opens it again for a copy sold since.
UPDATE "BookRequest" SET "foundBookIds" = ARRAY["bookId"] WHERE "status" = 'FOUND' AND "bookId" IS NOT NULL;

COMMIT;
