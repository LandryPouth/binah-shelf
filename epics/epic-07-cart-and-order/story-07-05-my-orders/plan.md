# Plan — Story 07-05

## Implementation Context

Likely files:
- `apps/api/src/orders/{reader-orders.controller,reader-orders.service,order-expiry.service}.ts`, using 07-01's `order-transitions.ts`;
- `packages/shared/src/orders.ts` (07-01's status labels; this story adds the tabs' grouping);
- `apps/api/test/reader-orders.e2e-spec.ts`;
- `apps/web/app/(reader)/orders/page.tsx`, `apps/web/app/(reader)/orders/[ref]/page.tsx`, `apps/web/components/orders/*`, `apps/web/lib/orders.ts`;
- `apps/web/components/shell/reader-shell.tsx` (« Mes commandes » link), `apps/web/lib/navigation.ts`;
- `apps/web/__tests__/orders.test.tsx`, `apps/web/messages/fr.json` (`orders`);
- regenerated OpenAPI files.

Search anchors: `StockHolds.release`, `stock-hold-sweep.service.ts` (`@Cron`, job name constant), `stock-history-cursor.ts` (a cursor page), `t("read.orders")` in `reader-shell.tsx`.

Execution mode: `STANDARD` (no migration; the transitions are new rules but on 07-01's tables). Scout pre-step: `no`.

Avoid: `apps/web/app/(seller)/**` and the seller routes (story 07-06 runs in parallel); epic 09's statuses.

Validation focus: expiry and cancel are conditional and idempotent; ownership; the holds released through `inventory/public` only.

## Technical Notes

- Every status change goes through 07-01's `transition(tx, order, to, actorId?, now)` (`orders/order-transitions.ts`): a conditional update and its history row. Story 07-06 uses the same function in parallel, so neither story edits the transitions table.

## Decisions

- **Expiry on read plus a sweep**, the pattern of 05-02: correctness never waits for a job.
- **Cancel releases holds explicitly** rather than waiting for their expiry, so the copies are back at once.
- **« Remettre dans le panier » goes through `cart/public`**: one-shop rule and availability are the cart's rules, written once.

- **Owner's decision of 07/12/2026** (question 4): the cart is emptied at order creation (07-01), so an expired or cancelled order offers « Remettre dans le panier ».

Taken while implementing (2026-12-12):

- **Owner's decision of 12/12/2026**: a buyer sees only two ways to receive, « Livraison » and « Retrait à la boutique » (en: Delivery / Pickup at the shop). The `orders` messages map both delivery modes to « Livraison »; the list and the order page never say who delivers. The rest (checkout, seller settings, the book page) is story 07-08.
- **Order row first, then the copies**: cancel and expiry run `transition` (the conditional update locks the order's row) before ending the holds, so a cancel, a read's expiry and the sweep on one order are serialised on that row; the loser writes nothing. A payment (07-06 / epic 08) takes the same order.
- **`StockHolds.endHolderIn(tx, holderRef, now)`** (new, `inventory/public`): ends every ACTIVE hold of an order inside the order's transaction: overdue → `EXPIRED` (05-02's `expireOverdueHolds`), the rest → `RELEASED`, one `RESERVATION_RELEASE` line each, copies locked in id order. `release(id)` opens its own transaction, which the spec's « in one transaction » rules out.
- **Cancel past the 15 minutes** expires the order instead and answers 409 `ORDER_NOT_CANCELLABLE`; a second cancel of a cancelled order answers 200 with the order (idempotent). `PAYMENT_EXPIRED` is not « cancellable » even though its books are back: the history says what happened.
- **Back to cart**: `CartService.restore` (`cart/public`) applies `put`'s rules once for all the lines (one shop unless the cart's lines are no longer available; paused shop refused); each line goes back up to what its copy has available now; a line already in the cart is raised to the order's quantity, never added twice; nothing available leaves the cart untouched. A line whose copy was deleted since (`listingId` null) is silently skipped (nothing to name it by but its title; the order page still lists it). Only `PAYMENT_EXPIRED` and `CANCELLED` may go back (409 `ORDER_NOT_RESTORABLE` otherwise).
- **The sweep** (`OrderExpirySweep`, `ORDER_EXPIRY_SWEEP_JOB`) runs through `withCronLock` with its own key `CRON_LOCK.ORDER_EXPIRY_SWEEP = 5` (story 14-04), 5 s minimum hold, 50 s timeout, and logs a failure as the hold sweep does (14-01 wires the error reporter into both catches when it lands). It reads `status = PENDING_PAYMENT AND holdExpiresAt <= now` without a dedicated index (no migration in this story); fine at MVP volume, an index `(status, holdExpiresAt)` is the follow-up if orders grow.
- **List**: each overdue order of the reader is expired first, one transaction per order as the sweep does (one transaction over several orders could deadlock against the sweep on a shared copy), then the page reads (`createdAt`, id) descending with a cursor of the same shape as the stock history's (`orders/order-cursor.ts`; `inventory` keeps its own). Counts come from one `groupBy(status)`; « Reçues » is empty until epic 09 writes its statuses. Tabs: `ORDER_TABS` in `packages/shared`, the API's copy checked equal by `order-tabs.spec.ts`. The shop's slug comes from `shops/public`'s new `shopSlugs`.
- **The `orders` namespace is translated** (en.json) and leaves `PENDING_EN_NAMESPACES`; the list and the order page get their own client segment `orders`.
- **« Mes commandes » link**: the only one was the footer's (reader-shell); it now opens `/orders`, which lights « Moi » / the account icon.

## Test Plan

- TDD: e2e for ownership, expiry on read and by sweep (moved clock), cancel, back-to-cart.
- Web Vitest: tabs and counts, order page states (pending with cancel, expired with back-to-cart), empty state.
- Browser: `cdt` at 390 and 1440 px with an existing test account.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | own orders only | `apps/api/test/reader-orders.e2e-spec.ts::reader sees only their orders` |
| 2 | expiry on read and by sweep | `apps/api/test/reader-orders.e2e-spec.ts::expires on read; expires by sweep` |
| 3 | cancel | `apps/api/test/reader-orders.e2e-spec.ts::cancel releases holds once; paid not cancellable` |
| 4 | back to cart | `apps/api/test/reader-orders.e2e-spec.ts::back to cart keeps what is available` |
| 5 | pages and tabs | `apps/api/test/reader-orders.e2e-spec.ts::cursor pages`; `apps/web/__tests__/orders.test.tsx::tabs and counts` |
| 6 | boards | `apps/web/__tests__/orders.test.tsx::list and order page`; `cdt` at 390 and 1440 px |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge. No migration. Orders expired or cancelled by this story stay in those states (they are true).

## Review findings

### Round 1 — PASS (STANDARD, security + spec) — 0 P1, 1 P2, 7 P3: fix and close, no new reviewer

- [x] P2 apps/api/src/cart/cart.service.ts `restore` + reader-orders.service.ts `backToCart` — order lines whose copy was deleted (`listingId = null`) are neither restored nor listed as unavailable; the toast never names them — fix: return unavailable per order item with the snapshot title, `listingId: string | null` in `UnavailableLineDto`, e2e case with a deleted copy — done: `restore` answers the given lines it could not put back; the toast also names them when nothing went back
- [x] P3 schema Order — no index for the sweep (`status='PENDING_PAYMENT' AND holdExpiresAt <= now`) — fix: partial index on holdExpiresAt where status PENDING_PAYMENT (same pattern as `StockReservation_active_expiresAt_idx`), with its migration — done: `Order_pending_holdExpiresAt_idx`, migration 20261212150000_order_expiry_index written by hand (the dev database is shared by every worktree: `migrate dev` would see the others' migrations as drift and offer a reset), checked by `migrate diff` against the migrated test database
- [x] P3 order-expiry.service.ts `expireOverdue` — one order that throws stops the run and is picked first again every minute — fix: catch + log per order, continue; test it
- [x] P3 order-actions.tsx `failed()` — French API message shown on /en — fix: map `failure.code` to `orders.*` fr/en messages
- [x] P3 orders-list.tsx `load` — fast double click on « Voir la suite » loads the same cursor twice (duplicate keys) — fix: ref guard on the cursor in flight, test
- [x] P3 /account — no link to « Mes commandes » except the footer — fix: a `TapRow` « Mes commandes » on /account (fr/en) — done: TapRow under « Acheter » on a phone, a link beside « Mon étagère » on a wide screen (fr only: `myAccount` is not in en.json yet, it falls back to French). account.test.tsx's « no figures » check narrowed from any `commandes` to a count (`\d+ commandes`), its intent; the link would have tripped it
- [x] P3 sinceMonth — "same year" decided in UTC, not Douala time — fix: Africa/Douala
- [x] P3 ORDER_TABS.all — fixed status list would hide future statuses — fix: « all » = no status filter (or a comment + test) — done: order-tabs.spec.ts fails until « Toutes » lists every `OrderStatus` (kept as a list: packages/shared shares it)
- [x] P3 reader-orders e2e sweep test asserts only `swept >= 0` — fix: assert the exact count for the seeded overdue order — done: orders moved ten years back and the sweep run as of their time, so other files' overdue orders are not due: the race asserts 0 or 1, the lone sweep exactly 1
- [~] P3 book page carrier words (`books/[slug]/receive.tsx:74`, `fr.json:105-107`) — outside this story: goes to 07-08 (two handover modes)
