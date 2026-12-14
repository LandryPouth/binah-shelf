# Epic 07 — Panier & commande

## Intent

- Problem: a reader finds a shop's copy on its book page but cannot buy it. The book page has no « Ajouter au panier », `/cart`, `/seller/orders` and `/seller/settings` are « à venir » placeholders, and the cart and parcel counts in the navigation are the constants `CART_COUNT = 0` and `PARCELS_TO_PREPARE = 0`. The holds of epic 05 exist, but nothing calls them. *(repo-observed: `apps/web/app/(reader)/books/[slug]/page.tsx` « No « Ajouter au panier » before the cart exists (epic 07) », `apps/web/app/(reader)/cart/page.tsx`, `apps/web/components/shell/{reader,seller}-navigation.tsx`, `apps/api/src/inventory/public/index.ts`)*
- Actors:
  - a signed-in reader, often on a phone on 3G, who buys from one shop at a time;
  - the owner of an approved shop, who sets how buyers get their books and sees the parcels to prepare;
  - the API's `inventory` module (holds, epic 05) and, later, epic 08's payment, which marks an order paid.
- Success signal: on « Les Impatientes », a reader taps « Ajouter au panier » on Page 237's copy and adds « Petit Pays » from the same shop. A book from Feuillets opens the conflict drawer. On `/checkout` the reader picks « Livraison par la boutique · 1 000 F » for Bastos and taps « Payer 14 000 F ». The order `BNH-0712-0001` is created awaiting payment, with its snapshot, and both copies are held 15 minutes. The reader sees it under « Mes commandes ». Once the order is marked paid (dev script, then epic 08), Page 237 sees it in « Vos colis » under « À accepter », accepts it, picks the books and marks it ready. Works at 390 px and 1440 px. *(user-stated: `docs/roadmap.md` row 07; boards Panier, Checkout, Commandes, Vendeur-colis, Vendeur-commande)*
- Appetite: 8 stories (7 planned on 07/12/2026, story 08 added by the owner's decisions of 12/12/2026).
- No-gos:
  - no payment: no « Payer avec » Orange Money / MTN block, no provider, no webhook, no ledger, no payout (epic 08, which also owns board Checkout-payer-mobile per the roadmap). This epic ends with an order created and awaiting payment;
  - no 4-digit code, no tracking page `Suivi*`, no « En route » / « Remis » lanes, no « Saisir le code », no dispute, no parcel photo, no « Litige » tab, no payout number change (epic 09; board Vendeur-reglages-numero-mobile is epic 09);
  - no refund and no « Retirer un livre de la commande » (needs refunds, epics 08/09); no buyer fees (rule A3); no multi-shop cart (Hors MVP);
  - no staff accounts (« Équipe », « Serge · livreur »), no return-policy settings, no « Demandes des lecteurs » (epic 11); no WhatsApp or SMS notification of a new order (epic 09 or later).
- Must not change: the book page's offers (rule P5, one row per in-stock offer); epic 05's `StockHolds` contract (`reserve`, `release`, `convertToSale`) and its rule that only `inventory` writes stock columns; epic 06's shelf; the reader and seller shells.
- Assumptions:
  - (feasibility, riskiest) an order and its holds are created in one database transaction: `inventory` gains an additive `StockHolds.reserveIn(tx, …)` (today `reserve` opens its own transaction), called with the order id as `holderRef`, so an order row never exists without its holds, or the reverse. Tested by story 07-01.
  - (usability) a reader on a phone picks a mode, a district and an address through `TapRow` drawers (board Checkout-mobile) without a long form. Tested by story 07-04 in the browser at 390 px.
  - (value) a seller's delivery zones (districts, own deliverer or partner, delay, fee) are enough to show a real fee before paying, with no quote (§7.3 « ne pas inventer un prix »). Tested by stories 07-03 and 07-04.

## Backbone

Backbone: add a shop's copy to the cart → keep the cart to one shop → the shop says how it delivers → choose how to receive and place the order (snapshot + 15-min hold, awaiting payment) → find my orders → the shop sees its parcels → prepare the parcel

```text
s1
├── s2
└── s3
    └── s4
        ├── s5
        └── s6
            └── s7

s8
```

- s1 is the walking skeleton: « Ajouter au panier » on one offer row → `PUT /v1/cart/items/{listingId}` → `Cart` / `CartItem` rows → `/cart` → « Passer la commande » → `POST /v1/orders` → `Order` + `OrderItem` snapshot + `StockHolds.reserve`, in-shop pickup only → the order's page « en attente de paiement ».
- s2 (the full cart) and s3 (the shop's delivery settings) run in parallel after s1. s2 owns `apps/api/src/cart`, `/cart` and the book page's add/conflict flow; s3 owns the delivery tables in `apps/api/src/shops`, `/seller/settings` and the book page's « Recevoir » line. Both touch `apps/web/app/(reader)/books/[slug]/*` (s2 the add button and mobile bar, s3 the « Recevoir » row) and `apps/api/src/cart/cart.service.ts` (s3 adds the `SHOP_PAUSED` check to the put): the second to land merges `develop` first.
- s4 needs s3's delivery options (modes, fees, districts) and s1's order creation. It moves « Passer la commande » from `/cart` to `/checkout`.
- s5 (reader « Mes commandes ») and s6 (seller « Vos colis ») run in parallel after s4: both show the mode, fee and address that s4 writes into the snapshot. s5 owns `/orders`, expiry and cancel; s6 owns `/seller/orders`, `markPaid` and acceptance. Both only call s1's `transition()` (`orders/order-transitions.ts`, the epic's whole status machine), so neither edits it.
- s7 needs s6's paid and accepted orders.
- s8 (two handover modes, prices by district, owner's decisions of 12/12/2026) is its own root: it needs s4, s5 and s6 on `develop` (checkout, order page, « Vos colis ») and rewrites what s3 and s4 built (carrier removed, district grid). It touches `fr.json` / `en.json`, `packages/shared/src/orders.ts` and, when s7 has landed, s7's parcel page: if s7 runs at the same time, the second to land merges `develop` first. s7's spec already carries the two-mode wording.
- Migrations: s1 (cart, orders), s3 (delivery settings), s4 (order delivery snapshot, saved addresses), s6 (paid, accepted, commission rate), s7 (picked items), s8 (carrier columns and `SELLER_PARTNER_DELIVERY` removed, order rows rewritten). Pick each timestamp when the story starts, after every landed one. Never edit a landed migration folder.

## Boundaries

Two new API modules (approved by the owner on 07/12/2026; delivery settings stay in `shops`, as §13.3 puts « zones et options de remise » under `stores`):

- allowed: `apps/api/src/cart` (new: the reader's one-shop cart) → `apps/api/src/identity/public` (guard, `@CurrentUser`, `AccountDeletionHooks`), `apps/api/src/catalog/public` (copy facts and availability through an exported service, e.g. `CatalogCopiesService`), `apps/api/src/prisma`, `apps/api/src/common`, of the generated Prisma client only `client` and `enums`, `packages/shared`
- allowed: `apps/api/src/orders` (new: checkout, orders, status history, saved addresses, seller parcels) → `identity/public`, `cart/public` (read and empty the reader's cart), `inventory/public` (`StockHolds` only), `catalog/public` (the snapshot facts), `listings/public` (a copy's `sellerRef` for the parcel's page, story 07-07), `shops/public` (`ownApprovedShop`, the shop's delivery options), `prisma`, `common`, the generated client's `client` and `enums`, `packages/shared`
- writes: `Cart`, `CartItem` only from `cart`; `Order`, `OrderItem`, `OrderStatusHistory`, `DeliveryAddress` only from `orders`; the delivery-zone and pickup tables only from `shops`; stock columns and `StockReservation` still only from `inventory` (through `StockHolds`)
- forbidden: `cart` → `orders`; `cart` / `orders` → the internals of `catalog`, `listings`, `inventory`, `shops`, `identity` (only their `public`); `catalog`, `listings`, `inventory`, `shops`, `identity` → `cart` or `orders`; any module → `cart` / `orders` internals; `apps/web` computing a total, a fee or availability (the API answers them)
- Enforced by dependency-cruiser: rules `cart-boundaries`, `cart-public-only` (story 07-01), `orders-boundaries`, `orders-public-only` (story 07-01), plus a spec that no module other than `orders` writes the order tables (pattern of `inventory-writes.spec.ts`)
- Account deletion: `cart` registers an `AccountDeletionHooks` hook that empties the cart (07-01), `orders` one that deletes saved addresses (07-04). Orders are commercial records, kept with the anonymised user (§14.6).

approved by: Landry Pouth, 07/12/2026 (Claude Code, questions epic 07)

## Stories

1. [story-07-01-add-to-cart-and-order](story-07-01-add-to-cart-and-order/spec.md) — walking skeleton: « Ajouter au panier » on an offer row, `/cart` from the database, « Passer la commande » creates one order with its snapshot and 15-min holds, in-shop pickup only, awaiting payment *(STRICT)*
2. [story-07-02-one-shop-cart](story-07-02-one-shop-cart/spec.md) — the full cart of board Panier: quantities within available stock, remove, summary, « Aussi chez », live cart count, empty state, and the conflict drawer when a book comes from another shop *(STANDARD)*
3. [story-07-03-delivery-and-pickup-settings](story-07-03-delivery-and-pickup-settings/spec.md) — the seller sets delivery zones (districts, own deliverer or partner, delay, fee), pickup address and weekly hours, and a closing period on « Réglages »; readers see « Recevoir » on the book page *(STRICT)*
4. [story-07-04-checkout](story-07-04-checkout/spec.md) — `/checkout` of boards Checkout and Checkout-mobile: choose a mode among the shop's, an address with a phone (rule C2) or a pickup time, see the fee and total, « Payer » creates the order with its full snapshot *(STRICT)*
5. [story-07-05-my-orders](story-07-05-my-orders/spec.md) — « Mes commandes » and one order's page: status, shop, books, mode, total; an unpaid order expires with its holds or is cancelled by the reader *(STANDARD)*
6. [story-07-06-seller-parcels](story-07-06-seller-parcels/spec.md) — « Vos colis »: a paid order reaches its shop under « À accepter » with its deadline, « Accepter » moves it to « À préparer »; `markPaid` for epic 08 and a dev script; the live parcel count *(STRICT)*
7. [story-07-07-prepare-a-parcel](story-07-07-prepare-a-parcel/spec.md) — the parcel's page of board Vendeur-commande: steps, the picking checklist, the buyer's contact and landmark, the money block, « Colis prêt » *(STANDARD)*
8. [story-07-08-two-handover-modes-and-district-prices](story-07-08-two-handover-modes-and-district-prices/spec.md) — buyers see « Livraison » or « Retrait à la boutique » only, the shop delivers itself (« Qui livre » and `SELLER_PARTNER_DELIVERY` removed, rows migrated); a price per district set in advance on 07-03's zones, shown as soon as the reader picks their district *(STRICT)*

## Context Strategy

- Default execution mode: `STANDARD`. s1, s3, s4, s6 and s8 are `STRICT`: new modules and migrations, user-owned and shop-owned rows, holds on stock, personal data (phone, address) shown to a seller.
- Scout pre-step: s1 only (the book page's offer row and mobile bar, `catalog-copies.service.ts`, `StockHolds`, the shelf module as the model of a per-reader module).
- Patterns in the repo:
  - a per-reader module behind the session: `apps/api/src/shelf/*`, `apps/api/test/shelf.e2e-spec.ts` (two users, 401, `NoFieldsDto`, advisory lock per reader, `AccountDeletionHooks`);
  - the sign-in modal from a signed-out action, with `next` back to the same copy: `apps/web/components/catalog/keep-heart.tsx`, `modalHref` / `openModal` in `apps/web/lib/overlays.ts`;
  - holds: `StockHolds` in `apps/api/src/inventory/stock-holds.service.ts` (exported by `inventory/public`; `reserve` answers `ok`, `unavailable` or `ENDED`; `HOLD_LINES_MAX` 50; `STOCK_HOLD_MINUTES`), `apps/api/test/stock-holds.e2e-spec.ts`, the dev script `apps/api/src/inventory/scripts/stock-hold.ts` (refused in production);
  - the shop gate in a write's transaction: `ownApprovedShop` of `shops/public`; the seller pages' `requireRole` and `@Roles` routes (RULES.md, Security);
  - jobs: `@Cron` in `inventory/stock-hold-sweep.service.ts`;
  - shared rules web/API held equal by a spec: `packages/shared/src/listings.ts` ↔ `apps/api/src/listings/listing-rules.ts`;
  - UI: `Overlay`, `AlertOverlay`, `TapRow`, `GlassBar`, `EmptyState` of `packages/ui` (shadcn only, never a native element, ui-rules.md); money formatted by `formatXaf` of `packages/shared`.
- Boards (`docs/design/maquette/`): Panier, Panier-mobile, Panier-conflit-mobile, Livre and Livre-mobile (« Ajouter au panier », « Recevoir »), Checkout, Checkout-mobile, Checkout-recevoir-mobile, Commandes, Commandes-mobile, Vendeur-colis, Vendeur-colis-mobile, Vendeur-commande, Vendeur-commande-mobile, Vendeur-reglages, Vendeur-reglages-mobile, Etats (« Votre panier attend son premier livre »), Toasts. The mobile boards Panier-mobile, Commandes-mobile, Vendeur-* -mobile import the desktop component at 390 px. Checkout-payer-mobile is epic 08; Vendeur-reglages-numero-mobile is epic 09.
- Board content left out (later epics): « Payer avec » and the operators (08); « Votre code, à donner… », « Ouvrir le suivi », « En route », « Remis cette semaine », « Saisir le code », « Litige » (09); « Prendre la photo du colis » and « Retirer un livre de la commande » (09 / 08); « Équipe », « Politique de retour », « Versements », « Demandes des lecteurs ». Board figures that contradict the rules follow the rules: the board's « Commission · 5 % » is 10 % (rule A1).
- Mockup data (Aïcha, Page 237, Bastos, the Djaïli Amadou Amal titles, the fees) becomes the development seed, never content written in a component.
- Test database: each worktree runs its e2e on its own `_test` database through `TEST_DATABASE_URL` in its ignored `apps/api/.env`.
- Shared generated files: `apps/api/openapi.json`, `packages/openapi-client/src/schema.ts`. On a conflict, take either side, then `pnpm run generate:api`. In `fr.json`, each story adds its own top-level keys (`cart`, `cartConflict`, `delivery`, `checkout`, `orders`, `parcels`, `parcel`).
- Private routes: `/checkout` and `/orders` join the matcher of `apps/web/proxy.ts` (`/cart` is already private).
- Heavy operations (suites, verify, build, push, dev servers, commits whose hook runs the tests) go through `heavy`.

## Human prerequisites

- None outside the repo: no external service (the payment provider is epic 08's prerequisite).

## Dependencies on other epics

- Epic 05: story 05-02 (`StockHolds`, the sweep, available stock in `IN_STOCK`) is on `develop` (merge `c9114b1`, PR #63), and 05-04 too (PR #64). Story 05-05 (« Mes livres » shelf view, planned) and branch `story-05-06-search-stock-summary` are seller « Mes livres » displays: this epic does not need them. They share `fr.json` and the generated OpenAPI files only.
- Epic 02 (`identity/public`: guard, `@CurrentUser`, `AccountDeletionHooks`, `lockActiveAccount`), epic 03 (`ownApprovedShop`, `Store.address`, `Store.hours`), epic 04 (book page offers, story 04-09) and epic 06 (book page, shelf) are done on `develop`.
- Epic 08 builds on this epic's `orders/public` (`markPaid`, the `PENDING_PAYMENT` order and its holds). Epic 09 builds on `READY_FOR_HANDOVER`.

## Decisions of the owner (07/12/2026)

Asked by the coordinator in one round of 10; each answer is the recommended option, recorded in the stories' `## Decisions`.

1. The 15-minute hold starts at « Payer », when the order is created; before epic 08, « Payer » only creates the `PENDING_PAYMENT` order and its holds (07-01, 07-04).
2. The seller sees an order only from `PAID`; before epic 08, `markPaid` runs only through the dev script `order:mark-paid`, and the commission rate is copied then (07-06).
3. Only signed-in readers have a cart, stored on the server (07-01).
4. The cart is emptied at order creation; an expired or cancelled order offers « Remettre dans le panier » (07-01, 07-05).
5. The conflict drawer works as proposed; an unpaid order does not block a new cart (07-02).
6. A delivery zone = districts or « Reste de <ville> », own deliverer or named partner, 4 delays, fee 0–50 000 F, the whole fee to the shop; pickup always offered (07-03).
7. Time slots for pickup only (07-03, 07-04).
8. No phone code at checkout: the phone is asked with the first address, saved and copied on the order. The data carries a later verification (`DeliveryAddress.phoneVerifiedAt`, `Order.recipientPhoneVerified`, unset in this epic), to reuse epic 03's WhatsApp code; listed in the Trello « 💡 Idées » list (07-04).
9. « réponse sous 2 h » is a countdown only (07-06).
10. The seller's weekly hours stay separate from the storefront's « Horaires » line (07-03).

Boundaries `cart` and `orders` approved as proposed.

## Decisions of the owner (12/12/2026)

Trello card GkguzaAw; story 07-08.

1. Two handover modes for buyers: « Livraison » and « Retrait à la boutique ». The shop delivers by itself; no « livreur de la boutique » or « coursier partenaire » is shown to buyers (book page, checkout, orders). Seller settings drop « Qui livre »; `SELLER_PARTNER_DELIVERY` is removed and its rows migrated. Supersedes decision 6's « own deliverer or named partner » and business rule R1's three modes.
2. Delivery price: set by the shop in advance for each district (grid on 07-03's zones); the buyer sees it as soon as they pick their district. Automatic pricing: later (the Trello « 💡 Idées » list).
3. No in-app chat: WhatsApp opens between reader and shop once the shop accepts the order — epic 11, story 11-08 (needs s5, s6, s7 of this epic).

## Readiness

ready — boundaries approved and all 10 questions answered by the owner on 07/12/2026 (hold at « Payer », seller from `PAID` via `markPaid`, signed-in server cart emptied at order, zones and pickup as proposed, pickup slots only, phone saved unverified but verifiable later, countdown only, hours kept separate). Story 07-01 is the first to run. Story 07-08 (added 12/12/2026): ready, all its decisions taken by the owner on 12/12/2026.
