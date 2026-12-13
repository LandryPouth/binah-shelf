-- Story 15-03: a book's titles in other languages (aliases), who vouches for a typed one (claims).
-- Additive: two new enums, two new tables. `pg_trgm` is installed since 20261129120000_book_search.

CREATE TYPE "BookTitleAliasKind" AS ENUM ('ORIGINAL', 'TRANSLATION', 'VARIANT');
CREATE TYPE "BookTitleAliasSource" AS ENUM ('OPEN_LIBRARY', 'WIKIDATA', 'BNF', 'SELLER', 'CATALOGUE_MATCH');

CREATE TABLE "BookTitleAlias" (
  "id" UUID NOT NULL,
  "bookId" UUID NOT NULL,
  "title" TEXT NOT NULL,
  "language" TEXT NOT NULL,
  "kind" "BookTitleAliasKind" NOT NULL DEFAULT 'TRANSLATION',
  "source" "BookTitleAliasSource" NOT NULL,
  "sourceRef" TEXT,
  -- The same normalisation as Book."searchTitle": the search compares like with like.
  "searchTitle" TEXT GENERATED ALWAYS AS (public.binah_normalise("title")) STORED,
  "linkedBookId" UUID,
  "removedAt" TIMESTAMP(3),
  "removedBy" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BookTitleAlias_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BookTitleAlias_language_iso" CHECK ("language" ~ '^[a-z]{2}$'),
  CONSTRAINT "BookTitleAlias_title_length" CHECK (char_length("title") BETWEEN 1 AND 200),
  -- An open source always says which record it read.
  CONSTRAINT "BookTitleAlias_open_source_ref" CHECK ("source" NOT IN ('OPEN_LIBRARY', 'WIKIDATA', 'BNF') OR "sourceRef" IS NOT NULL),
  -- A removal says who removed it.
  CONSTRAINT "BookTitleAlias_removed_by" CHECK (("removedAt" IS NULL) = ("removedBy" IS NULL)),
  CONSTRAINT "BookTitleAlias_not_self_linked" CHECK ("linkedBookId" IS NULL OR "linkedBookId" <> "bookId"),
  CONSTRAINT "BookTitleAlias_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "BookTitleAlias_linkedBookId_fkey" FOREIGN KEY ("linkedBookId") REFERENCES "Book"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "BookTitleAlias_bookId_language_searchTitle_key" ON "BookTitleAlias"("bookId", "language", "searchTitle");
CREATE INDEX "BookTitleAlias_searchTitle_idx" ON "BookTitleAlias" USING GIN ("searchTitle" gin_trgm_ops);
CREATE INDEX "BookTitleAlias_linkedBookId_idx" ON "BookTitleAlias"("linkedBookId");

CREATE TABLE "BookTitleAliasClaim" (
  "aliasId" UUID NOT NULL,
  "listingId" UUID NOT NULL,
  -- The shop that typed it: in binah a seller is a shop.
  "storeId" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BookTitleAliasClaim_pkey" PRIMARY KEY ("aliasId", "listingId"),
  CONSTRAINT "BookTitleAliasClaim_aliasId_fkey" FOREIGN KEY ("aliasId") REFERENCES "BookTitleAlias"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "BookTitleAliasClaim_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "BookTitleAliasClaim_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "BookTitleAliasClaim_listingId_idx" ON "BookTitleAliasClaim"("listingId");
CREATE INDEX "BookTitleAliasClaim_storeId_idx" ON "BookTitleAliasClaim"("storeId");

-- Every shop that ever vouched for an alias (review round 3): written with each claim, never
-- deleted when the claim goes. A shop that took part in a link never makes it hold on its own
-- (`standsApart` excludes these shops for good, after a dropped claim, a withdrawal, a republish).
CREATE TABLE "BookTitleAliasVoucher" (
  "aliasId" UUID NOT NULL,
  "storeId" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "BookTitleAliasVoucher_pkey" PRIMARY KEY ("aliasId", "storeId"),
  CONSTRAINT "BookTitleAliasVoucher_aliasId_fkey" FOREIGN KEY ("aliasId") REFERENCES "BookTitleAlias"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "BookTitleAliasVoucher_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "BookTitleAliasVoucher_storeId_idx" ON "BookTitleAliasVoucher"("storeId");
