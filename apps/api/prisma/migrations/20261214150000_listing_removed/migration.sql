-- Story 10-04: the owner removes a copy that misleads buyers, then may restore it.
-- REMOVED is a status of its own, distinct from the seller's WITHDRAWN: its seller cannot undo it.
-- Every public read already asks for PUBLISHED (`in-stock-copies.ts`, the book stock summary of
-- 20261207130000), so a removed copy leaves search, the book page and the storefront without any
-- new filter. Its stock (quantity, held, sold) is untouched. The reason and the status it had live
-- in the journal (`LISTING_REMOVED`), never here.
ALTER TYPE "ListingStatus" ADD VALUE 'REMOVED';
