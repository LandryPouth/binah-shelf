# Tasks — Story 07-05

## Status: done

## Pre-Implementation

- [x] Stories 07-01 and 07-04 landed on `develop`; otherwise stop
- [x] Read this story's `spec.md` and `plan.md`, boards Commandes, Commandes-mobile, Etats

## Implementation

- [x] Failing e2e: ownership, expiry, cancel, back-to-cart, pages
- [x] Reader routes, expiry on read and the sweep job (through 07-01's `transition`); tabs' grouping in `packages/shared`; OpenAPI regenerated
- [x] `/orders` and the order's page from the boards; « Mes commandes » link and route; French copy

## Validation

- [x] Commands of `plan.md` green, via `heavy`
- [x] `cdt` at 390 px and 1440 px with an existing test account

## Human to-do

## Result

- **API:**
  - `GET /v1/orders` takes a tab (`all`, `active` or `received`) and a cursor, and answers pages of 20 with the tabs' counts and the date of the first order.
  - `GET /v1/orders/{ref}` now carries the history, and an order whose 15 minutes have passed expires when it is read.
  - `POST /v1/orders/{ref}/cancel` and `POST /v1/orders/{ref}/back-to-cart` are new.
  - `ORDER_EXPIRY_SWEEP_JOB` runs every minute through `withCronLock` (`CRON_LOCK.ORDER_EXPIRY_SWEEP`, key 5), and a failure is logged the way StockHoldSweep logs one.
  - The holds end inside the order's transaction (`StockHolds.endHolderIn`).
  - Back to cart goes through `CartService.restore`.
- **Web:**
  - `/orders` has the tabs « Toutes », « En cours » and « Reçues », loads the next page on scroll or with « Voir la suite », and shows an empty state.
  - The order page gains the status pill, « Suivi », « Annuler la commande » behind an AlertOverlay, and « Remettre dans le panier ».
  - A buyer sees only two ways to receive, « Livraison » or « Retrait à la boutique » (owner's decision of 12/12/2026).
  - The orders texts exist in fr and en, `orders/layout.tsx` marks both pages `noindex, nofollow`, and the footer's « Mes commandes » leads to `/orders`.
- **Tests:**
  - The e2e `reader-orders.e2e-spec.ts` passes 10/10, and the unit specs `order-cursor` and `order-tabs` pass.
  - The web tests `orders.test.tsx` (11) pass, and `cart` and `checkout` were updated to the new order page.
  - `ai-flow verify --story` is green (`.coding-flow/runs/2026-12-12T13-18-20-480Z-verify.json`): typecheck, the full suite, lint and lint:deps.
- **my-books e2e:**
  - Its cleanup also deletes the editions its stores proposed on other books, the same line as 14-06.
  - An interrupted run had left such editions on `binah_test`, so the cleanup failed on `BookEdition_proposedByStoreId_fkey` in every worktree.
- **cdt check** (new isolated page, test.reader, servers inside `heavy`, then stopped):
  - **`/fr/orders` at 1440 px:**
    - The eyebrow reads « Lecteur · 4 commandes depuis décembre ».
    - The tabs read « Toutes · 4 », « En cours · 0 » and « Reçues · 0 », with no « Litige » tab.
    - The 4 rows show their covers, titles, « shop · ref », status, day and total.
    - All 4 orders had expired, by being read.
  - **The order page BNH-1212-0006 at 1440 px:**
    - It shows « Paiement non reçu · livres remis en rayon », « Livraison » with no carrier named, the « Suivi » history (2 rows) and the « Remettre dans le panier » button.
  - **At 390 px:**
    - No page scrolls sideways, and the 3 tabs fit (they end at 329 px).
    - BNH-1112-0004 reads « Retrait à la boutique ».
    - The shell keeps its minimum height of 844 px.
    - The row's day is hidden on mobile on purpose (`desktop:block`).
  - **Back to cart:** it gives the toast « 1 livre remis dans le panier. · Voir le panier », and the cart becomes « Mon panier, 1 livre ».
  - **`/en/orders`:** it shows « My orders », « All · 4 / Ongoing · 0 / Received · 0 » and « Payment not received · books back on the shelf ».
  - **Everywhere:**
    - No console error, and no carrier word (« coursier », « livreur », « partenaire »).
    - `noindex` is on both pages: it was missing at first and was added by `orders/layout.tsx`.
- **Risks and follow-ups:**
  - There is no index on `(status, holdExpiresAt)` for the sweep; it is noted in plan.md.
  - Back to cart skips copies deleted since the order.
  - Cancelling an order past its 15 minutes answers 409 and expires it.
  - The footer holds the only link to « Mes commandes », as the account menu leads to `/account`.
  - « Reçues » stays empty until epic 09.

- **Review round 1 (STANDARD, PASS, 0 P1; 1 P2 and 7 P3 fixed, commit 1971633):**
  - Back to cart names every line it could not restore, a copy deleted since the order included (`listingId: null`, by its title); the toast names them even when nothing went back.
  - The sweep has its partial index `Order_pending_holdExpiresAt_idx` (migration `20261212150000_order_expiry_index`, rollback in `prisma/rollbacks/`), and one order that fails is logged and skipped instead of stopping the run.
  - A refusal is said from its code in the page's language (fr/en), never the API's French sentence.
  - « Voir la suite » and the end of the list in view at once load the next page once.
  - `/account` links « Mes commandes »: a row under « Acheter » on a phone, beside « Mon étagère » on a wide screen.
  - The eyebrow's month uses Douala's year; « Toutes » is tested to hold every `OrderStatus`; the sweep e2e asserts an exact count.
  - Verify after the fixes: typecheck, test, lint, lint:deps green (`.coding-flow/runs/2026-12-12T15-51-44-354Z-verify.json`).
  - Browser check of the round-1 fixes not run: starting the dev servers was refused by the session's permission classifier. Covered by `account.test.tsx` and `orders.test.tsx`; the orchestrator may run the cdt check.
  - Carrier words on the book page (`books/[slug]/receive.tsx`) are left to story 07-08.

### Rollback Notes

Revert 29331dd and this commit: no migration. CRON_LOCK key 5 is simply no longer taken. The orders texts go back to the 07-04 version (en underlaid by fr).

## Acceptance Traceability

1. apps/api/test/reader-orders.e2e-spec.ts::reader sees only their orders: their 3, newest first, never another reader’s; B reading A’s order is 404
2. apps/api/test/reader-orders.e2e-spec.ts::expires on read: past its 15 minutes, read with no sweep run, the order is PAYMENT_EXPIRED with one history row and its copies are available again
2. apps/api/test/reader-orders.e2e-spec.ts::expires by sweep: nobody reads it, the sweep at 10:16 expires it the same way; the sweep and a read never write two rows
3. apps/api/test/reader-orders.e2e-spec.ts::cancel releases holds once: twice is CANCELLED once, its holds RELEASED, the copies available; a paid order is 409 ORDER_NOT_CANCELLABLE
4. apps/api/test/reader-orders.e2e-spec.ts::back to cart keeps what is available: an expired order of 2 copies, one sold since, puts the other in the empty cart and names the sold one
5. apps/api/test/reader-orders.e2e-spec.ts::cursor pages: 25 orders come in pages of 20 then 5, no repeat, and the tabs count right
5. apps/web/__tests__/orders.test.tsx::scrolled to the end, the second page loads and is added; another tab loads its own first page
6. apps/web/__tests__/orders.test.tsx::tabs and counts: « Toutes · 25 », « En cours · 23 », « Reçues · 0 », never « Litige »; the eyebrow counts since the first month
6. apps/web/__tests__/orders.test.tsx::list and order page: one row per order, its covers, titles, « Page 237 · BNH-… », status and total, opening the order; delivery or pickup only, never who delivers
6. cdt at 390 px and 1440 px (see the cdt check above)
