-- Story 11-05 inside 15-06's studio: the draft holds its table of contents among its photos (so the
-- daily photo cleanup keeps it) and names it here. Its own migration, so a database that already applied
-- 20261214170000_seller_requests still gets the column. Idempotent.
ALTER TABLE "ListingDraft" ADD COLUMN IF NOT EXISTS "tableOfContentsUploadId" UUID;
