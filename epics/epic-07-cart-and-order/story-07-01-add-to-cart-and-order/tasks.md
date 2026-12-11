# Tasks — Story 07-01

## Status: in-progress

## Pre-Implementation

- [x] Read `RULES.md`, this story's `spec.md` and `plan.md`, boards Livre, Livre-mobile, Panier, Toasts
- [x] Scout: offer row and mobile bar, `catalog-copies.service.ts`, `StockHolds` and `stock-holds.e2e-spec.ts`, the shelf module
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing e2e: criteria 1–7 (two users, parallel keys, a line taken meanwhile)
- [x] Migration and rollback file; `cart` and `orders` modules with their dependency-cruiser rules and `orders-writes.spec.ts`
- [x] `StockHolds.reserveIn(tx, …)` in `inventory`, with its spec; `reserve` wraps it
- [x] `GET /v1/cart`, `PUT /v1/cart/items/{listingId}`, `POST /v1/orders`, `GET /v1/orders/{ref}`; cart emptied on account deletion; OpenAPI regenerated
- [x] « Ajouter au panier » on the offer rows (signed-out modal, toast), bare `/cart`, `/orders/[ref]`, private matcher, French copy

## Validation

- [ ] Commands of `plan.md` green, via `heavy`
- [x] `cdt` at 390 px and 1440 px with an existing test account

## Human to-do

## Result

- API: `cart` and `orders` modules (session-keyed, no user id accepted), migration `20261210225234_cart_and_orders` (5 tables, `order_ref_seq`, CHECKs), `StockHolds.reserveIn` in the caller's transaction, the epic's status machine (`orders/order-transitions.ts`) with the labels in `@binah/shared`, five dependency-cruiser rules and `orders-writes.spec.ts`. The order, its snapshot items, its first history row and its 15-minute holds are written in one transaction; the cart is emptied in it.
- Web: « Ajouter au panier » on each offer row (signed-out → sign-in modal with `next`, toast « Livre ajouté à votre panier. » + « Voir »), `/cart` from the API with « Passer la commande » (one idempotency key per render), `/orders/[ref]` (status, books, total, hold's end in Douala time, pickup address), `/orders/:path*` in the private matcher.
- Tests: `cart.e2e-spec.ts` (8), `orders.e2e-spec.ts` (8), `stock-holds.e2e-spec.ts` (+1, `reserveIn`), `order-ref.spec.ts`, `order-transitions.spec.ts`, `orders-writes.spec.ts`, web `cart.test.tsx` (7); `book-page.test.tsx` now expects one add button per offer.

Browser check (`cdt`, 11/12/2026, API 8701 + web 3701 from this worktree on the dev database `binah`; web on `next dev --webpack` because Turbopack failed to resolve `next/font/google` in this worktree, unrelated to the story). Test account `test.reader.0701@binah.local` created through « Créer un compte » for this check (password not recorded in the repo).
- 1440 px, signed out, book `kirikou-et-la-sorciere?listing=…`: « Ajouter au panier » opens « Bon retour parmi les livres. » with `next=/books/kirikou-et-la-sorciere?listing=…`; account created from the modal → back on the same copy, `GET /api/v1/cart` = empty (criterion 8).
- 1440 px, signed in: add → toast « Livre ajouté à votre panier. » + « Voir »; `/cart` lines + « Récapitulatif » side by side (section 856 px, aside 340 px), 1 livre 4 000 F, « Retrait à la boutique »; « Passer la commande » → `/orders/BNH-1112-0001` « Commande BNH-1112-0001 · en attente de paiement », « Vos livres sont réservés jusqu’à 1 h 20. », total 4 000 F, « Retrait à la boutique · Page 237 » (the seed shop has no address); no horizontal scroll.
- 390 px: add button 142×38 in the offer row; `/cart` stacked (summary under the lines), `scrollWidth` 390; order → `/orders/BNH-1112-0002`, same content stacked; empty `/cart` → « Votre panier attend son premier livre. ». No console error (font preload warnings only).
- Found and fixed during the check: `cart-view.tsx` (client) imported `storeHref` from server-only `lib/stores.ts` (→ `next/headers`), so `/cart` failed to build; the shop's href now comes from the server page, and `cart.test.tsx` guards the cart's client files against server-only imports.
- The two orders' holds (15 min) expire on their own on the dev database.
- Orders are not yet moved to `PAYMENT_EXPIRED` when their holds end: that sweep is story 07-05. Until it lands, an order past its hold stays « en attente de paiement » with an end time already past, and the two test orders above stay `PENDING_PAYMENT` on `binah` (they no longer count toward the pending cap, which reads `holdExpiresAt`).

Review round 1 (security, PASS, 0 P1) — fixes: at most 3 orders awaiting payment with live holds per reader (409 `TOO_MANY_PENDING_ORDERS`, counted under the account's and the cart's locks) and 20 `POST /v1/orders` a minute per client (`ORDER_IP_LIMIT`); the order's price and shop read again under the copies' locks after `reserveIn`; `/orders/[ref]` no longer decodes its param twice (a malformed ref is the 404 page); the cart's idempotency key is new for each cart content and after an order. Tests: `orders.e2e-spec.ts` (+3), `cart.test.tsx` (+2), `session.test.ts` (+1 assertion: signing in returns to the order).

### Rollback Notes

- Revert the story's commits, then run `apps/api/prisma/rollbacks/20261210225234_cart_and_orders.down.sql` (it refuses while an order still has ACTIVE holds: release or expire them first). No other table changes; `StockHolds.reserve` keeps its behaviour.
