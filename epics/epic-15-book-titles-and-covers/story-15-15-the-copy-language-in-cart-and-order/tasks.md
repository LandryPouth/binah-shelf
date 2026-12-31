# Tasks — Story 15-15

## Status: planned

After 15-11; beside 15-13 and 15-12. In order; tests first, seen failing; then the named files only. Paths without a prefix are under `apps/api/`.

## Pre-Implementation

- [ ] Read `spec.md`, `plan.md`, `src/orders/orders.service.ts` (the order's creation) and `src/catalog/catalog-copies.service.ts`
- [ ] If 15-13 or 15-12 has landed, read `books/[slug]/page.tsx` and `src/common/format.ts` again

## Implementation

- [ ] **1. The column** (`prisma/schema.prisma`, `prisma/migrations/<date>_order_item_language/`, `prisma/rollbacks/`)
  - Tests: `test/migrations/order-item-language.e2e-spec.ts` (new): criterion 11
- [ ] **2. The copy's language, live** (`src/catalog/in-stock-copies.ts`, `catalog-copies.{service,dto}.ts`)
  - Tests: `test/cart.e2e-spec.ts`: criteria 1 and 4 (the cart read again); `test/shelf.e2e-spec.ts`
- [ ] **3. The order** (`src/orders/checkout.dto.ts`, `orders.service.ts`, `orders.dto.ts`)
  - Tests: `test/checkout.e2e-spec.ts`: criterion 4: corrected before « Payer », no order and no hold left, the old key accepted; `test/orders.e2e-spec.ts`: criteria 5 and 6
- [ ] **4. What reads the order** (`src/orders/{seller-parcel,reader-orders,seller-orders}.service.ts` and DTOs, `home-read.ts`, `dispute-facts.ts`, `src/disputes/`)
  - Tests: `test/seller-parcel.e2e-spec.ts`, `disputes.e2e-spec.ts`, `disputes-admin.e2e-spec.ts`, `reader-orders.e2e-spec.ts`, `seller-orders.e2e-spec.ts`: criteria 5, 6, 8
- [ ] **5. The messages** (`src/common/format.ts`, `src/orders/{new-order-mail,mark-paid}.ts`, `src/shelf/{shelf-alerts.sweep,shelf.service}.ts`)
  - Tests: `src/orders/new-order-mail.spec.ts`, `test/shelf-alerts.e2e-spec.ts`, `test/new-order-email.e2e-spec.ts`: criterion 9, fr and en
- [ ] **6. Contract**: `pnpm run generate:api`
- [ ] **7. Web, before paying** (`packages/shared/src/format.ts`; `apps/web/`: `lib/{format,checkout}.ts`, `components/catalog/{copy-language,listing-card}.tsx`, `components/cart/{cart-line,cart-view,cart-conflict,add-to-cart}.tsx`, `components/checkout/checkout-view.tsx`, `components/shelf/shelf-view.tsx`, `books/[slug]/page.tsx`, `messages/{fr,en}.json`)
  - Tests: `__tests__/cart.test.tsx`, `cart-one-shop.test.tsx`, `checkout.test.tsx`, `shelf.test.tsx`: criteria 1 to 4, 9, 10; a field absent; fr and en
- [ ] **8. Web, once ordered** (`components/cart/order-view.tsx`, `components/orders/{orders-list,order-actions}.tsx`, `components/seller/{parcel/parcel-view,parcels/parcels}.tsx`, `components/disputes/{reader-dispute,shop-dispute,dispute-thread}.tsx`, `components/admin/disputes/owner-dispute.tsx`, `components/connected-home/connected-home.tsx`)
  - Tests: `__tests__/orders.test.tsx`, `seller-parcel.test.tsx`, `seller-parcels.test.tsx`, `disputes.test.tsx`, `admin-disputes.test.tsx`, `connected-home.test.tsx`: criteria 6, 7, 8

## Validation

- [ ] `heavy pnpm run typecheck`, `pnpm run lint`, `pnpm run lint:deps`
- [ ] Browser check with cdt, through `binah-heavy binah-serve`, 390 and 1440 px, `/fr` and `/en` (criterion 12); servers stopped after
- [ ] `binah-heavy ai-flow verify --story`, once, at the end

## Human to-do

- None.

## Result
