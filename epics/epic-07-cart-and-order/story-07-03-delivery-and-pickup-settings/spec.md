# Story 07-03 — Où la boutique livre, quand on vient chercher

## User Value

The owner of an approved shop says, once, how buyers get their books: the districts it delivers to, who delivers (its own deliverer or a partner), how fast, and for what fee; where and when to collect in the shop; and when the shop pauses orders. Readers see on the book page how they can receive a copy and for how much, before they add it. No fee is invented (rule R1, §7.3).

**Must land first:** story 07-01 (the tree's root). Nothing of 07-02.

## Requirements

- Migration (owned by `shops`):
  - `DeliveryZone` (`id`, `storeId` cascade, no stored label — a zone's title is its districts or « Reste de <ville> » (plan.md Decisions), `districts` text[] 1–30 entries of ≤ 40 characters, or `restOfCity` true; `city` (enum `City`); `carrier` (`SELLER` | `PARTNER`, mapping to `SELLER_DELIVERY` / `SELLER_PARTNER_DELIVERY`); `carrierName` ≤ 60 (« Serge », « Yango Delivery », « agence de voyage »); `delay` enum (`SAME_DAY`, `NEXT_DAY`, `WITHIN_48H`, `THREE_TO_FOUR_DAYS`); `feeXaf` 0–50 000 integer; `position`), at most 12 zones per shop;
  - `PickupHours` (`storeId`, `weekday` 1–7, `opensAt`, `closesAt` as minutes in Africa/Douala, or closed), one row per open day;
  - `Store.pickupNote` ≤ 120 (« en face de la pharmacie, à l'étage »), `Store.ordersPausedFrom?`, `Store.ordersPausedUntil?`, `Store.ordersPausedNote?` ≤ 120.
- Seller API (`@Roles` seller, `ownApprovedShop` read `FOR SHARE` in each write's transaction):
  - `GET /v1/seller/delivery` → zones, pickup address (`Store.address`, 03-02), note, weekly hours, pause;
  - `PUT /v1/seller/delivery/zones` (the whole ordered list, validated, replaced in one transaction), `PUT /v1/seller/delivery/pickup`, `PUT /v1/seller/delivery/pause` (from ≤ until, until ≤ 60 days ahead; `null` lifts it).
- `shops/public` exports `deliveryOptions(storeId, now)` for `orders` and the book page: the modes a reader can pick (each zone with its carrier, delay label, fee and districts; pickup with address, note and the next open half-days), and `paused`.
- Public API: the book page's offer (`BookOffer`) gains `handover`: the shop's cheapest delivery fee (or none), whether pickup is offered, the zones (without the deliverer's name), the pickup address and note, and `pausedUntil` (the last day of the pause covering today, or null).
- `/seller/settings` (boards Vendeur-reglages, Vendeur-reglages-mobile), replacing the placeholder: header « Page 237 · Brice Mballa, propriétaire », title « Réglages ». The tabs this story serves:
  - « Livraison »: « Où vous livrez », « Le client voit le tarif de son quartier avant de payer. Les frais vous sont reversés en entier. », one row per zone (districts, « votre livreur · Serge » or « coursier partenaire · Yango Delivery », delay, fee), each opening an `Overlay` to edit or delete, « + Ajouter une zone »;
  - « Retrait & horaires »: « Retrait en boutique », the address and note with « modifier », the week LUN–DIM with hours or « Fermé », « Fermeture exceptionnelle » with its dates and note, « Modifier ».
  - The other tabs of the board (« Versements », « Équipe », « Politique de retour », « Demandes des lecteurs ») are not shown.
- Book page (boards Livre, Livre-mobile): each offer row shows « Recevoir »: « Livraison dès 1 000 F · Retrait gratuit », or « Retrait à la boutique » alone. On a phone, the row opens the drawer « Recevoir le livre » listing the shop's modes with delay and fee. A paused shop's row reads « Commandes en pause jusqu'au 26 déc. » and has no « Ajouter au panier ».
- A shop with no zone offers pickup only. Pickup is always offered at `Store.address`.
- A zone is a list of districts or « Reste de <ville> », with an own deliverer or a named partner, a delay from the four fixed choices, and a fee of 0–50 000 F. The whole delivery fee goes to the shop, which pays its partner (« Les frais vous sont reversés en entier »). Pickup is always on. *(décidé par le propriétaire le 07/12/2026)*
- Pickup times are the next 3 open half-days computed from the weekly hours; a delivery has no time slot, only the zone's delay. *(décidé par le propriétaire le 07/12/2026)*
- `Store.hours` (03-07's one-line « Horaires » on the storefront) stays the seller's own text, separate from the weekly grid. *(décidé par le propriétaire le 07/12/2026)*

## Acceptance Criteria

- [x] Given the owner of an approved shop, when they save zones « Bastos, Nlongkak, Etoa-Meki · votre livreur · Serge · Demain · 1 000 F » and « Reste de Yaoundé · coursier partenaire · Yango Delivery · Sous 48 h · 2 000 F », then `GET /v1/seller/delivery` answers them in that order.
- [x] Given a reader, or the owner of a shop not approved, when any `/v1/seller/delivery` write is called, then it answers 403 and nothing changes; another shop's owner can only write their own shop (no request names a shop: a `storeId` field is 400, and the other shop is unchanged); given no session, then 401.
- [x] Given a zone with a fee of −1, 50 001, 0 districts and no « reste de la ville », 31 districts or a 13th zone, when saved, then 400 `VALIDATION_FAILED` with a French message and nothing changes.
- [x] Given hours Mon–Fri 9 h–19 h, Sat 9 h–15 h, Sun closed, when `deliveryOptions` is read on a Friday at 17 h 30, then pickup offers « Aujourd'hui · 17 h 30 – 19 h », « Samedi · 9 h – 12 h », « Samedi · 12 h – 15 h ».
- [x] Given a pause from 24 to 26 December, when a reader opens a book page on the 25th, then the shop's offer reads « Commandes en pause jusqu'au 26 déc. » with no « Ajouter au panier ». When `PUT /v1/cart/items` is called for it, then 409 `SHOP_PAUSED`.
- [x] Given a shop with one zone at 1 000 F, when a reader opens one of its copies at 390 px, then « Recevoir » reads « Livraison dès 1 000 F · Retrait gratuit » and opens the drawer with both modes. Given a shop with no zone, then it reads « Retrait à la boutique ».
- [x] Given `/seller/settings` at 390 px and 1440 px, when rendered, then the « Livraison » and « Retrait & horaires » tabs match boards Vendeur-reglages and Vendeur-reglages-mobile without the other tabs. *(Browser check 11/12 at 390 and 1440 px, headless Chromium, outside verify; see plan.md traceability.)*

## Edge Cases

- Districts are free text (the seller's words), trimmed, compared case- and accent-free (`unaccent`), unique within a shop's zones; a district in two zones → 400 `DISTRICT_TWICE`.
- A zone deleted while a reader is on `/checkout` → `POST /v1/orders` refuses the stale choice (story 07-04).
- An order already created keeps its snapshot fee (07-04); changing a fee never changes an order.
- Closing hour past midnight is refused.

## UX

Boards: Vendeur-reglages, Vendeur-reglages-mobile (tabs Livraison, Retrait & horaires), Livre, Livre-mobile (« Recevoir » and its drawer). shadcn only: `Tabs`, `Input`, `Select`, `Switch` for open/closed days, the `Overlay`.

## Out of Scope

Payout number (« Versements », epic 08/09; board Vendeur-reglages-numero-mobile, epic 09), staff (« Équipe »), return policy, reader requests, a map, partner integrations (the partner is a name).
