-- Story 15-08 (« Les couvertures en arrière-plan, gardées à la publication »): an ISBN's cover is
-- fetched in the background, held here as a candidate, and enters the catalogue ("EditionCover",
-- Cloudinary) only when a copy of that ISBN is published (owner, 13/12).
--
-- "CoverCandidate": the covers' lookup cache, keyed by ISBN-13 like "EditionCover" and "IsbnFacts"
-- (no foreign key: the studio asks before the edition exists).
--   QUEUED: to fetch (`nextAttemptAt`), claimed by one worker at a time (`claimedAt`).
--   FOUND: fetched and checked; the image held in `bytes` until a published copy promotes it, or
--          for 7 days (then `bytesDroppedAt`, the bytes gone).
--   NONE: nobody has it (a 404, or an image too small); asked again after 30 days.
--   FAILED: two attempts failed (timeout, network, 5xx); a new lookup queues it again.
-- Idempotent: a database that applied it runs it again as a no-op.

DO $$ BEGIN
  CREATE TYPE "CoverFetchStatus" AS ENUM ('QUEUED', 'FOUND', 'NONE', 'FAILED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "CoverCandidate" (
  "isbn" TEXT NOT NULL,
  "status" "CoverFetchStatus" NOT NULL DEFAULT 'QUEUED',
  "attempts" SMALLINT NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "claimedAt" TIMESTAMP(3),
  "sourceId" TEXT,
  "bytes" BYTEA,
  "type" TEXT,
  "width" INTEGER,
  "height" INTEGER,
  "fetchedAt" TIMESTAMP(3),
  "bytesDroppedAt" TIMESTAMP(3),
  "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CoverCandidate_pkey" PRIMARY KEY ("isbn"),
  CONSTRAINT "CoverCandidate_isbn_13" CHECK ("isbn" ~ '^97[89][0-9]{10}$'),
  CONSTRAINT "CoverCandidate_attempts_range" CHECK ("attempts" BETWEEN 0 AND 2),
  -- 1 KB (15-01's smallest cover) to 5 MB.
  CONSTRAINT "CoverCandidate_bytes_size" CHECK ("bytes" IS NULL OR octet_length("bytes") BETWEEN 1024 AND 5242880),
  CONSTRAINT "CoverCandidate_type_known" CHECK ("type" IS NULL OR "type" IN ('image/jpeg', 'image/png', 'image/webp')),
  CONSTRAINT "CoverCandidate_size_positive" CHECK (("width" IS NULL OR "width" > 0) AND ("height" IS NULL OR "height" > 0)),
  -- FOUND holds its image and its facts, unless its bytes were dropped; any other status holds no image.
  CONSTRAINT "CoverCandidate_found_complete" CHECK (
    ("status" = 'FOUND' AND "sourceId" IS NOT NULL AND "fetchedAt" IS NOT NULL
      AND (("bytes" IS NOT NULL AND "type" IS NOT NULL AND "width" IS NOT NULL AND "height" IS NOT NULL AND "bytesDroppedAt" IS NULL)
        OR ("bytes" IS NULL AND "bytesDroppedAt" IS NOT NULL)))
    OR ("status" <> 'FOUND' AND "bytes" IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS "CoverCandidate_status_nextAttemptAt_idx" ON "CoverCandidate" ("status", "nextAttemptAt");
