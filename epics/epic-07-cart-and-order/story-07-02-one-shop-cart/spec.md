# Story 07-02 — Un panier, une boutique

## User Value

The reader manages their cart as on board Panier: how many of each copy, within what the shop has; a line removed; a clear summary; other books from the same shop to add to the same parcel. When they add a book from another shop, they are asked what to do instead of getting an error. The cart count in the navigation is real.

**Must land first:** story 07-01.

## Requirements

- API (`cart`):
  - `PUT /v1/cart/items/{listingId}` `{ quantity }` sets the quantity; above available → 409 `QUANTITY_UNAVAILABLE` with `details.available`;
  - `DELETE /v1/cart/items/{listingId}` (idempotent, 204); the last line removed → the cart is deleted (no shop left);
  - `DELETE /v1/cart` empties it;
  - `PUT /v1/cart/items/{listingId}?replace=true` empties a cart of another shop and adds the copy, in one transaction (the drawer's « Vider le panier et ajouter ce livre »);
  - `GET /v1/cart` gains, per line, `available` and `state` (`OK`, `LOW` when the quantity asked is above available, `SOLD_OUT`, `WITHDRAWN`), and at the cart level `count` (number of copies), the shop's district, city and « prépare sous 24 h » text, and `suggestions`: up to 4 other in-stock copies of the same shop (« Aussi chez Page 237 »), cheapest of the newest first, never one already in the cart;
  - `GET /v1/cart/count` → `{ count }` for the navigation (light, no line detail).
- *Decided during the story (plan.md › Decisions)*: « prépare sous 24 h » is not shown until a shop's data says it (07-03/07-04, no fake data), and « Livraison ou retrait » reads « Retrait à la boutique » until 07-04 brings the choice.
- `/cart` (boards Panier, Panier-mobile):
  - eyebrow « Panier · étape 1 sur 3 », title « Votre panier », the shop row (initial, name, « Bastos, Yaoundé · prépare sous 24 h », « Boutique vérifiée »);
  - one row per line: cover, title, author, condition, stock line (« 3 en stock », « Plus que 1 en stock »), stepper − / + (shadcn `Button`s, 44 px targets, + disabled at available), « Retirer », price. A sold-out or withdrawn line is dimmed with « Plus en stock » and only « Retirer »;
  - the note « Un panier = une boutique. Pour un livre d'une autre boutique, terminez d'abord cette commande ou videz le panier. Chaque libraire prépare et remet son propre colis. »;
  - « Aussi chez Page 237 · Même colis, même livraison. » with « + Ajouter » on each suggestion;
  - « Récapitulatif »: « 2 livres · 13 000 F », « Livraison ou retrait · à choisir », « Total estimé », « Passer la commande » (disabled while a line is sold out or above available), the two notes « Le stock n'est pas réservé tant que le panier reste ouvert… » and « Votre argent est versé au libraire seulement après la remise… »;
  - on a phone, the summary is a `GlassBar` at the bottom: « 2 livres · hors livraison · 13 000 F » and « Commander »;
  - empty cart → the empty state of board Etats: « Votre panier attend son premier livre. » with « Chercher un livre » → `/search`, filling the page's height.
- The conflict (board Panier-conflit-mobile), when « Ajouter au panier » meets 409 `CART_OTHER_SHOP`: an `Overlay` (a drawer on a phone, a dialog on a computer) with the book, « Votre panier est chez Page 237 », « « Ville cruelle » est vendu par Feuillets, à Douala. Un panier ne contient les livres que d'une seule boutique : chaque libraire prépare son propre colis. », and three actions:
  - « Terminer ma commande chez Page 237 » → `/cart`, nothing added;
  - « Vider le panier et ajouter ce livre » → the `replace` put, then the add toast;
  - « Garder ce livre dans mon étagère » → keeps the copy on the shelf (06-06's `PUT /v1/shelf/{listingId}`), toast « Livre ajouté à votre étagère. », nothing in the cart.
- The three actions behave as listed above, and an order awaiting payment does not block a new cart from any shop. *(décidé par le propriétaire le 07/12/2026)*
- Navigation: `CART_COUNT` in `reader-navigation.tsx` is replaced by the signed-in reader's count (server-read for the first paint, updated after each add, change or removal without a reload); signed out → no count.
- The book page's phone bar (board Livre-mobile): with one offer, « Ajouter au panier » replaces « Voir l'offre ». With several offers, it stays a link to « Où l'acheter ».
- Toast « Votre panier expire dans 2 min. » (board Toasts) is **not** used: the cart does not hold stock.

## Acceptance Criteria

- [x] Given a line of a copy with 3 available, when its quantity is set to 3, then it is saved; when set to 4, then 409 `QUANTITY_UNAVAILABLE` with `available: 3` and the line stays at 3.
- [x] Given a cart of one line, when that line is removed, then `GET /v1/cart` answers an empty cart with no shop, and a copy of any shop can be added next.
- [x] Given a cart at Page 237, when « Ajouter au panier » is tapped on a Feuillets copy, then the conflict drawer opens; « Terminer ma commande chez Page 237 » leads to `/cart` with the cart unchanged; « Vider le panier et ajouter ce livre » leaves only the Feuillets copy; « Garder ce livre dans mon étagère » keeps it on `/shelf` and leaves the cart unchanged.
- [x] Given a cart line whose copy was sold meanwhile, when `/cart` renders, then the line is dimmed with « Plus en stock » and « Passer la commande » is disabled until it is removed.
- [x] Given Page 237 with 6 other in-stock copies, when `/cart` renders, then « Aussi chez Page 237 » shows 4 of them, none already in the cart, and « + Ajouter » adds one and updates the summary.
- [x] Given a signed-in reader with 2 copies in the cart, when any page renders, then the bag's count reads 2 at both widths; when a line is removed on `/cart`, then it reads 1 without a reload.
- [x] Given an empty cart, when `/cart` renders, then the empty state fills the page with « Chercher un livre ».
- [x] Given `/cart` with 2 lines, at 390 px and 1440 px, when rendered, then it matches boards Panier and Panier-mobile (summary column on a computer, glass bar on a phone).

## Edge Cases

- Two tabs: a quantity set in one and a removal in the other → the last write wins; the count follows on the next read.
- A copy whose shop is no longer approved (03-01) → `WITHDRAWN` state, dimmed, removable; its suggestions are empty.
- Replace race: the `replace` put runs under the reader's advisory lock (07-01), so two replaces never mix shops.
- A stepper tapped fast: one request at a time per line, the last wanted quantity sent once the one in flight settles (06-06's pattern).

## UX

Boards: Panier, Panier-mobile, Panier-conflit-mobile, Livre-mobile (bar), Etats (empty cart), Toasts. shadcn components only (`Button`, the `Overlay`, `GlassBar`, `EmptyState` of `packages/ui`).

## Out of Scope

Delivery modes and fees (07-03, 07-04); a hold while the cart is open (rule: the cart holds nothing); a cart for a signed-out visitor (decided 07/12/2026: signed-in readers only).
