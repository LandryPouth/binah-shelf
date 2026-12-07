# Story 05-02 — Réserver 15 minutes, jamais en négatif

## User Value

When two readers want the last copy at once, only one gets it, and a payment that never comes gives the copy back by itself 15 minutes later. The seller sees what is held and is not allowed to sell at the counter a copy that someone is paying for. Epic 07's checkout will only have to call this API: everything about holds is proved here, without a cart.

**Must land first:** story 05-01.

## Requirements

- Migration:
  - `Listing.reservedQuantity Int @default(0)`, CHECK `0 <= reservedQuantity AND reservedQuantity <= quantity`;
  - enum `StockReservationStatus` (`ACTIVE`, `RELEASED`, `EXPIRED`, `CONVERTED`);
  - table `StockReservation`: `id`, `listingId`, `storeId`, `quantity` (≥ 1), `status`, `holderRef` (an opaque reference the caller gives, e.g. a checkout id; no personal data), `idempotencyKey` (unique per `holderRef`), `expiresAt`, `createdAt`, `endedAt?`; partial index on `ACTIVE` rows by `expiresAt`;
  - `StockMovement` gains `heldDelta Int @default(0)` and `reservationId?`.
- `inventory/public` (no HTTP route, *décidé par l'humain le 05/12*):
  - `reserve({ holderRef, idempotencyKey, lines: [{ listingId, quantity }] }, now)`. All or nothing, in one transaction, listings locked in id order. Each line needs `quantity − reservedQuantity ≥ asked`, the listing `PUBLISHED` and public (approved shop; once story 04-08 has landed there is no reference status, and « public » is published, in stock, approved shop). It answers `{ ok, reservations, expiresAt }`, or `{ ok: false, unavailable: [listingId…] }` with nothing written. The same `holderRef` and key → the same reservations, not new ones. Expiry = now + `STOCK_HOLD_MINUTES` (default 15).
  - `release(reservationId)`: `ACTIVE` → `RELEASED`, gives the held count back. Idempotent.
  - `convertToSale(reservationId, now)`: `ACTIVE` and not expired → `CONVERTED`, `quantity` and `reservedQuantity` both lower by the held count, one `SALE` movement. Called twice → the same answer, one movement. Expired or released → `{ ok: false, reason: 'EXPIRED' | 'RELEASED' }` and nothing changes (epic 08 decides the late-payment exception, brief §6.3).
  - Each change writes one movement with `delta` (on hand) and `heldDelta` (held). Types: `RESERVATION` (0 / +n), `RESERVATION_RELEASE` (0 / −n), `SALE` (−n / −n).
- Expiry, with no waiting on a job for correctness:
  - `reserve`, `convertToSale` and a seller correction first expire the listing's own overdue holds, in their transaction (`EXPIRED`, a `RESERVATION_RELEASE` movement);
  - a job `STOCK_HOLD_SWEEP_JOB` (`@Cron` every minute) expires the rest, so the seller's view and readers catch up within a minute.
- Readers (*décidé par l'humain le 05/12*): a public copy is in stock when `quantity − reservedQuantity > 0`. This is written once in `IN_STOCK` of `catalog/in-stock-copies.ts`. Counts (« 3 en stock », « Dernier exemplaire », shop counts through `ShopStockReader`) use available stock. After story 04-09 (05/12/2026), the book page lists every in-stock offer with its own stock line (rule P5's `lastCopy` / `otherShopsCount` are gone), and after 04-10 the cards count shops and the lowest price: both read `IN_STOCK`, so a fully held copy leaves the offers and the counts. A copy fully held reads « Épuisé », as a copy at 0.
- Seller: the « Réservé » column of « Mes livres » shows « n · paiement en cours », or « — ». The API listing of 04-06 gains `reservedQuantity`.
- Correction guard (05-01's update, *décidé par l'humain le 05/12*): the result may not go below the held count → 409 `STOCK_RESERVED` « n exemplaire(s) réservé(s) par un paiement en cours. »
- Dev script `pnpm --filter api run stock:hold -- <listingId> [quantity] [minutes]` (refused when `NODE_ENV=production`, like the seed guard). It holds through `inventory/public` so a hold can be seen in the browser.

## Acceptance Criteria

- [x] Given a published copy with 1 available, when 20 `reserve` calls for it run at once on separate connections, then exactly one succeeds, the 19 others answer `unavailable`, and `reservedQuantity` is 1.
- [x] Given a cart of two lines where the second has no stock left, when `reserve` runs, then nothing is held on either line.
- [x] Given a hold made at 10:00, when `reserve` runs again at 10:16 for the same copy, then the old hold is `EXPIRED` with a release movement and the new one succeeds; given no call, when the sweep runs at 10:16, then the copy is available again.
- [x] Given an active hold, when `convertToSale` is called twice, then the quantity and the held count each drop once and one `SALE` movement exists; given an expired hold, when converted, then it answers `EXPIRED` and nothing changes.
- [x] Given the same `holderRef` and idempotency key sent twice, when `reserve` runs, then one set of reservations exists.
- [x] Given a copy at 1 fully held, when a reader searches or opens its book page, then it reads « Épuisé » and cannot be bought; when the hold is released, then it is back in the search.
- [x] Given a copy at 2 with 1 held, when its owner posts −2 « Vendu en boutique », then 409 `STOCK_RESERVED` and nothing changes; −1 succeeds.
- [x] Given a copy with 1 held, when its owner opens « Mes livres » at 390 px and 1440 px, then the « Réservé » column (hidden under 1100 px, as on the board) reads « 1 · paiement en cours ».
- [x] Given the search suite of 06-02, when it runs after the seam change, then its p95 budget still holds.
- [x] Given `NODE_ENV=production`, when `stock:hold` runs, then it refuses and holds nothing.

## Edge Cases

- A hold on a copy withdrawn or whose shop loses its approval meanwhile: it lasts until expiry. `convertToSale` re-checks only the hold, not publication (the buyer already paid, epic 08's case).
- Locking in listing-id order avoids deadlocks between two carts that share two copies in opposite order.
- Clock: `now` is passed in (the tests move it). The database uses `expiresAt` in UTC.
- The sweep and a `reserve` may expire the same hold. The `ACTIVE` → `EXPIRED` update is conditional, so only one writes the release movement.
- An admin or a script must never change `reservedQuantity` by hand: only these functions write it (`inventory-writes.spec.ts`).

## UX

Board `Vendeur-stock`: the « Réservé » column and its words. Reader boards unchanged: a fully held copy is « Épuisé » (*décidé par l'humain le 05/12*). No countdown is shown to the seller.

## Out of Scope

Cart, checkout and payment (epics 07, 08) and the late-payment exception; « en livraison » / « à préparer » (orders, epics 07 and 09); the history view (05-03); the « Réservés » chip (05-04).
