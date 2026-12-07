# Story 07-01 — Ajouter au panier, passer une commande

## User Value

A signed-in reader adds one shop's copy to their cart from its book page, sees it on `/cart`, and places one order. The order is real: a row in the database, with an immutable snapshot of what was bought, and the copies held 15 minutes through epic 05's `StockHolds`. The order waits for payment (epic 08). This is the walking skeleton: every later story of the epic enriches this path.

**Must land first:** nothing in this epic. The epic's `## Boundaries` were approved on 07/12/2026.

## Requirements

- Migration:
  - `Cart` (`id`, `userId` unique, `storeId`, `updatedAt`): one cart per reader, tied to one shop (rule S5);
  - `CartItem` (`cartId`, `listingId`, `quantity` 1–99, `addedAt`), PK (`cartId`, `listingId`), cascade from `Cart` and `Listing`;
  - enum `OrderStatus` with the values this epic uses: `PENDING_PAYMENT`, `PAYMENT_EXPIRED`, `CANCELLED`, `PAID`, `ACCEPTED`, `READY_FOR_HANDOVER` (names of dossier §10.1). Epic 09 adds the later ones;
  - enum `HandoverMode` (`CUSTOMER_PICKUP`, `SELLER_DELIVERY`, `SELLER_PARTNER_DELIVERY`, dossier §8.1);
  - `Order` (`id`, `ref` unique, `buyerId` → `User` RESTRICT, `storeId` → `Store` RESTRICT, `status`, `mode`, `booksXaf`, `deliveryFeeXaf` (0 here), `totalXaf`, `holdExpiresAt`, `idempotencyKey`, `createdAt`), unique (`buyerId`, `idempotencyKey`); CHECK `totalXaf = booksXaf + deliveryFeeXaf`, amounts ≥ 0;
  - `OrderItem` (`orderId`, `listingId` nullable, FK SET NULL, `quantity`, `unitPriceXaf`, and the snapshot: `title`, `author`, `editionLabel?`, `isbn?`, `condition`, `photoUrl?`, `storeName`, `storeDistrict`);
  - `OrderStatusHistory` (`orderId`, `from?`, `to`, `at`, `actorId?`);
  - the whole status machine of the epic, written once: `apps/api/src/orders/order-transitions.ts` (`PENDING_PAYMENT → PAYMENT_EXPIRED | CANCELLED | PAID`, `PAID → ACCEPTED`, `ACCEPTED → READY_FOR_HANDOVER`; `transition(tx, order, to, actorId?, now)` = a conditional update plus its history row) and the French labels in `packages/shared/src/orders.ts`. Stories 07-05 and 07-06 run in parallel and only call it;
  - a Postgres sequence for the ref: `BNH-DDMM-NNNN` (day and month of creation in Africa/Douala, then the sequence modulo 10 000, 4 digits), as on boards Commandes and Vendeur-colis (`BNH-2611-0482`).
- API module `cart` (behind the session guard of `identity/public`, keyed on the session's user, never a user id from the request):
  - `GET /v1/cart` → the shop, the lines (the copy as `ListingCopyDto` plus `quantity`, `available`), `booksXaf`;
  - `PUT /v1/cart/items/{listingId}` `{ quantity }` → adds or sets the line. This story accepts it only when the cart is empty or of the same shop; another shop → 409 `CART_OTHER_SHOP` (the drawer is story 07-02). The copy not public or not available → 409 `COPY_UNAVAILABLE`. Unknown → 404 `LISTING_NOT_FOUND`;
  - `cart/public` exports what `orders` needs: read the reader's cart, empty it in a given transaction.
- API module `orders`:
  - `POST /v1/orders` `{ idempotencyKey }` (UUID made by the browser when `/cart` renders) → creates from the reader's cart, in one transaction: reads the current price and snapshot facts through `catalog/public`; calls `StockHolds.reserve({ holderRef: order.id, idempotencyKey, lines })`; writes `Order` (`PENDING_PAYMENT`, `mode = CUSTOMER_PICKUP`, fee 0, `holdExpiresAt` = the holds' `expiresAt`), its items and a first history row; empties the cart. `reserve` answering `unavailable` → 409 `COPIES_UNAVAILABLE` with `details.listingIds`, nothing written, cart kept. Same key again → the same order (200), never a second one. Empty cart → 409 `CART_EMPTY`;
  - `GET /v1/orders/{ref}` → the reader's own order (another reader's or unknown → 404 `ORDER_NOT_FOUND`).
- Web:
  - book page (board Livre): each offer row gains « Ajouter au panier » (shadcn `Button`). Signed out → the sign-in modal with `next` back to the same copy (the heart's pattern of 06-06), nothing added. Signed in → added, toast « Livre ajouté à votre panier. » with « Voir » → `/cart` (board Toasts). A 409 → error toast with the API's French message;
  - `/cart`, bare but from the API: the shop's name, one row per line (cover, title, condition, price), « Récapitulatif » with the books' total, « Passer la commande »;
  - « Passer la commande » → `POST /v1/orders`, then `/orders/{ref}`: « Commande BNH-… · en attente de paiement », the books, the total, « Vos livres sont réservés jusqu'à 14 h 32. », « Retrait à la boutique · <address> ». `/orders/:path*` joins the private matcher of `proxy.ts`.
- The hold starts when the order is created (« Passer la commande » here, « Payer » once story 07-04 lands), not when the item is added or the checkout opens. This reading follows boards Panier (« Il l'est 15 minutes dès que vous commencez le paiement ») and Checkout. The dossier's §6.3 reading (« à l'ouverture du checkout ») is set aside. *(décidé par le propriétaire le 07/12/2026)*
- The cart is stored on the server per account and only a signed-in reader has one (`/cart` is already private in `apps/web/proxy.ts`). Signed out, « Ajouter au panier » opens the sign-in modal and adds nothing until tapped again. *(décidé par le propriétaire le 07/12/2026)*
- The cart is emptied in the transaction that creates the order; an expired or cancelled order offers « Remettre dans le panier » (story 07-05). *(décidé par le propriétaire le 07/12/2026)*

## Acceptance Criteria

- [ ] Given a signed-in reader and a published copy with 2 available, when `PUT /v1/cart/items/<listing>` `{ quantity: 1 }` is called twice, then `GET /v1/cart` lists that copy once with quantity 1, its shop and `booksXaf`.
- [ ] Given reader A's cart, when reader B calls `GET /v1/cart` or `POST /v1/orders`, then B never sees or orders A's lines; given no session, when any `/v1/cart` or `/v1/orders` route is called, then it answers 401; given a `userId` in a body or query, then it is refused by the pipe.
- [ ] Given a cart of one shop, when a copy of another shop is put, then 409 `CART_OTHER_SHOP` and the cart is unchanged; given a copy at 0 available, when put, then 409 `COPY_UNAVAILABLE`.
- [ ] Given a cart with 2 copies, when `POST /v1/orders` runs, then one `PENDING_PAYMENT` order exists with a `BNH-DDMM-NNNN` ref, 2 items whose snapshot equals the copies' title, condition, price and shop, 2 ACTIVE holds whose `holderRef` is the order id, `holdExpiresAt` 15 min later, and an empty cart.
- [ ] Given an order created, when its copy's price, title or shop name change, then `GET /v1/orders/<ref>` still answers the snapshot values.
- [ ] Given the same idempotency key sent twice (also at once), when `POST /v1/orders` runs, then one order and one set of holds exist and both answers name the same ref.
- [ ] Given a cart whose second line was held by someone else meanwhile, when `POST /v1/orders` runs, then 409 `COPIES_UNAVAILABLE` names that listing, no order and no hold exist, and the cart is unchanged.
- [ ] Given a signed-out visitor on a book page, when « Ajouter au panier » is tapped on an offer, then the sign-in modal opens and, after sign-in, they are back on the same copy with nothing added.
- [ ] Given a signed-in reader at 390 px and 1440 px, when they add a copy, open `/cart` and tap « Passer la commande », then `/orders/<ref>` shows « en attente de paiement », the books, the total and the hold's end time.

## Edge Cases

- The listing is deleted (a never-published draft only, epic 04) → its cart line goes with it; an order item keeps its snapshot with `listingId` null.
- A reader's account is deleted (02-06 anonymises): the cart is emptied through `AccountDeletionHooks`; orders stay, tied to the anonymised user.
- Two tabs order the same cart with two keys: the second finds the cart empty → 409 `CART_EMPTY`. The reader's advisory lock serialises the two transactions.
- `reserve` throws (database error) → the whole transaction rolls back; no order without holds, no hold without an order.

## UX

Boards: Livre, Livre-mobile (« Ajouter au panier » on an offer), Panier and Panier-mobile (structure only; full board in 07-02), Toasts. The order page is bare until story 07-05.

## Out of Scope

Quantities, removal, the conflict drawer, suggestions, the live cart count (07-02); delivery modes and fees (07-03, 07-04); « Mes commandes » (07-05); payment (epic 08).
