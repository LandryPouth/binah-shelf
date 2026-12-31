-- Story 15-15: an order's line keeps the language of the copy bought, beside its title, ISBN and
-- price. Nullable with no default and no backfill: orders already placed keep none, and the table is
-- not rewritten. The code from before writes null and never reads the column, so migrate first,
-- then deploy. A lock not obtained in 5 s applies nothing: deploy again.
SET LOCAL lock_timeout = '5s';

ALTER TABLE "OrderItem" ADD COLUMN "language" TEXT
  CONSTRAINT "OrderItem_language_iso" CHECK ("language" ~ '^[a-z]{2}$');
