# Story 07-05 — Mes commandes

## User Value

The reader finds every order they placed, newest first, with its shop, books, total and where it stands. An order not paid in time expires by itself, and its books go back on the shelves. The reader can cancel an unpaid order themselves, and put its books back in the cart.

**Must land first:** stories 07-01 and 07-04 (the snapshot's mode and address).

## Requirements

- API (`orders`, session guard, keyed on the session's user):
  - `GET /v1/orders?status=active|received|all&cursor=` → the reader's orders, newest first, 20 per page: ref, shop, titles, cover colours, item count, total, status, `createdAt`, `holdExpiresAt`;
  - `GET /v1/orders/{ref}` (07-01) gains the status history;
  - `POST /v1/orders/{ref}/cancel` → only from `PENDING_PAYMENT`: releases the holds (`StockHolds.release`), status `CANCELLED`, a history row, in one transaction; idempotent; any other status → 409 `ORDER_NOT_CANCELLABLE`;
  - `POST /v1/orders/{ref}/back-to-cart` → only from `PAYMENT_EXPIRED` or `CANCELLED`: puts its still-available copies back in the cart (07-01's rules: same shop or empty cart, otherwise 409 `CART_OTHER_SHOP`), answers which lines were not available.
- Expiry: `PENDING_PAYMENT` → `PAYMENT_EXPIRED` once `holdExpiresAt` has passed, with a history row:
  - on read (`GET` routes) in the request's transaction, so the reader never sees a stale state;
  - and by a job `ORDER_EXPIRY_SWEEP_JOB` (`@Cron` every minute), next to epic 05's hold sweep. The holds themselves expire through `inventory` (05-02).
- Status labels (written by 07-01 in `packages/shared/src/orders.ts`, used by every screen of the epic): `PENDING_PAYMENT` « En attente de paiement », `PAYMENT_EXPIRED` « Paiement non reçu · livres remis en rayon », `CANCELLED` « Annulée », `PAID` « Payée · en attente de la boutique », `ACCEPTED` « En préparation », `READY_FOR_HANDOVER` « Prête · livraison » or « Prête · à retirer » depending on the mode.
- `/orders` (boards Commandes, Commandes-mobile): eyebrow « Aïcha · 7 commandes depuis mars », title « Mes commandes », the tabs « Toutes · N », « En cours · N », « Reçues · N » (« Litige » is not shown, epic 09). One row per order: covers, titles, « Page 237 · BNH-2611-0482 », status, date, total, opening the order's page. The board's featured block « En route · arrive aujourd'hui » with the code is **not** shown (epic 09).
- `/orders/{ref}` (07-01's page, completed): status and its history, shop, books with the snapshot's condition and price, mode, delay, address or pickup slot, fee, total. While `PENDING_PAYMENT`: « Vos livres sont réservés jusqu'à 14 h 32 » and « Annuler la commande » (an `AlertOverlay`). Once expired or cancelled: « Remettre dans le panier ».
- The account menu's « Mes commandes » (`reader-shell.tsx`, today → `/account`) leads to `/orders`; `navigation.ts` gains the route and its active item.
- Empty → the empty state « Pas encore de commande » with « Chercher un livre ».
- An expired or cancelled order offers « Remettre dans le panier » (the cart was emptied when the order was created, story 07-01). *(décidé par le propriétaire le 07/12/2026)*

## Acceptance Criteria

- [ ] Given reader A with 3 orders and reader B with 1, when A calls `GET /v1/orders`, then A gets their 3, newest first, and never B's; given B calling `GET /v1/orders/<A's ref>`, then 404.
- [ ] Given a `PENDING_PAYMENT` order created at 10:00 with 15-minute holds, when A reads it at 10:16 with no sweep run, then it reads `PAYMENT_EXPIRED` with a history row and its copies are available again; given no read, when the sweep runs at 10:16, then the same.
- [ ] Given a `PENDING_PAYMENT` order, when A cancels it twice, then it is `CANCELLED` once, its holds are `RELEASED` and the copies available; given a `PAID` order, when cancelled, then 409 `ORDER_NOT_CANCELLABLE`.
- [ ] Given an expired order of 2 copies, one sold since, when « Remettre dans le panier » runs on an empty cart, then the available copy is in the cart and the answer names the other.
- [ ] Given 25 orders, when `/orders` scrolls to the end, then the second page loads and the counts of the tabs are right.
- [ ] Given `/orders` and an order's page at 390 px and 1440 px, when rendered, then they match boards Commandes and Commandes-mobile without the featured code block or the « Litige » tab.

## Edge Cases

- A payment arriving after expiry is epic 08's case (§6.3 exception state); this story only stops showing the order as payable.
- The sweep and a read may expire the same order: the update is conditional (`WHERE status = 'PENDING_PAYMENT'`), one history row.
- An anonymised buyer's orders are never listed to anyone else.

## UX

Boards: Commandes, Commandes-mobile; Etats (empty state). Rows, not cards (ui-rules). shadcn `Tabs`, `AlertOverlay`.

## Out of Scope

Tracking, the 4-digit code, « En route », « Reçue », disputes (epic 09); receipts and refunds (epic 08); notifications.
