# Tasks — Story 15-15

## Status: in-progress

After 15-11; beside 15-13 and 15-12. In order; tests first, seen failing; then the named files only. Paths without a prefix are under `apps/api/`.

## Pre-Implementation

- [x] Read `spec.md`, `plan.md`, `src/orders/orders.service.ts` (the order's creation) and `src/catalog/catalog-copies.service.ts`
- [x] If 15-13 or 15-12 has landed, read `books/[slug]/page.tsx` and `src/common/format.ts` again

## Implementation

- [x] **1. The column** (`prisma/schema.prisma`, `prisma/migrations/<date>_order_item_language/`, `prisma/rollbacks/`)
  - Tests: `test/migrations/order-item-language.e2e-spec.ts` (new): criterion 11
- [x] **2. The copy's language, live** (`src/catalog/in-stock-copies.ts`, `catalog-copies.{service,dto}.ts`)
  - Tests: `test/cart.e2e-spec.ts`: criteria 1 and 4 (the cart read again); `test/shelf.e2e-spec.ts`
- [x] **3. The order** (`src/orders/checkout.dto.ts`, `orders.service.ts`, `orders.dto.ts`)
  - Tests: `test/checkout.e2e-spec.ts`: criterion 4: corrected before « Payer », no order and no hold left, the old key accepted; `test/orders.e2e-spec.ts`: criteria 5 and 6
- [x] **4. What reads the order** (`src/orders/{seller-parcel,reader-orders,seller-orders}.service.ts` and DTOs, `home-read.ts`, `dispute-facts.ts`, `src/disputes/`)
  - Tests: `test/seller-parcel.e2e-spec.ts`, `disputes.e2e-spec.ts`, `disputes-admin.e2e-spec.ts`, `reader-orders.e2e-spec.ts`, `seller-orders.e2e-spec.ts`: criteria 5, 6, 8
- [x] **5. The messages** (`src/common/format.ts`, `src/orders/{new-order-mail,mark-paid}.ts`, `src/shelf/{shelf-alerts.sweep,shelf.service}.ts`)
  - Tests: `src/orders/new-order-mail.spec.ts`, `test/shelf-alerts.e2e-spec.ts`, `test/new-order-email.e2e-spec.ts`: criterion 9, fr and en
- [x] **6. Contract**: `pnpm run generate:api`
- [x] **7. Web, before paying** (`packages/shared/src/format.ts`; `apps/web/`: `lib/{format,checkout}.ts`, `components/catalog/{copy-language,listing-card}.tsx`, `components/cart/{cart-line,cart-view,cart-conflict,add-to-cart}.tsx`, `components/checkout/checkout-view.tsx`, `components/shelf/shelf-view.tsx`, `books/[slug]/page.tsx`, `messages/{fr,en}.json`)
  - Tests: `__tests__/cart.test.tsx`, `cart-one-shop.test.tsx`, `checkout.test.tsx`, `shelf.test.tsx`: criteria 1 to 4, 9, 10; a field absent; fr and en
- [x] **8. Web, once ordered** (`components/cart/order-view.tsx`, `components/orders/{orders-list,order-actions}.tsx`, `components/seller/{parcel/parcel-view,parcels/parcels}.tsx`, `components/disputes/{reader-dispute,shop-dispute,dispute-thread}.tsx`, `components/admin/disputes/owner-dispute.tsx`, `components/connected-home/connected-home.tsx`)
  - Tests: `__tests__/orders.test.tsx`, `seller-parcel.test.tsx`, `seller-parcels.test.tsx`, `disputes.test.tsx`, `admin-disputes.test.tsx`, `connected-home.test.tsx`: criteria 6, 7, 8

## Validation

- [x] `heavy pnpm run typecheck`, `pnpm run lint`, `pnpm run lint:deps`
- [ ] Browser check with cdt, through `binah-heavy binah-serve`, 390 and 1440 px, `/fr` and `/en` (criterion 12); servers stopped after
- [ ] `binah-heavy ai-flow verify --story`, once, at the end

## Human to-do

- [ ] (before: deploy) Apply `20261231090000_order_item_language` (`prisma migrate deploy`) before the new API and web go out. Rolling back: the old code first, then `apps/api/prisma/rollbacks/20261231090000_order_item_language.down.sql` (the languages kept since are lost).
- [ ] (before: later) Once the web and the API are both deployed with story 15-15, drop the old `cartKey` form (`listingId:quantity`, no language) in `orders.service.ts` and `checkout.dto.ts`: it has no end date.

## Result

Built on `e27734ae` (31/12/2026). Three commits: the column, the API, the screens.

- Migration `20261231090000_order_item_language`: `OrderItem.language`, nullable, CHECK on two lower-case letters, with its rollback. No backfill.
- Criteria 1 to 11: proven by the tests named in `plan.md`, « Acceptance Traceability ». Criterion 12 (browser check) is not done.

Runs (targeted, private database `binah_s1515_test`):

- API e2e, 25 files: 313 of 315 passed; the two failures were assertions this story moves (`orders`, `shelf-alerts`), then those two files: 25 of 25.
- API unit: `legal-register`, `common/format`, `new-order-mail`: 12 passed. `packages/shared` `format.test.ts`: 21 passed.
- Web: the tests related to the story's files (74 of 133 files) through the pre-commit hook, passed. One test added to `shelf.test.tsx` after that commit: the file passes, 33 of 33.
- Typecheck and lint: the pre-commit hook (touched packages and their dependents) passed on each commit; the root lint scripts and `lint:deps` passed. Lint warnings remain in touched files, on lines this story did not write.

Not run: the full verify, a build, the browser check.
