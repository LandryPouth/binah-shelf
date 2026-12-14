# Story 07-08 — Deux modes de remise et prix de livraison par quartier

## User Value

A reader chooses between two things only: « Livraison » or « Retrait à la boutique ». The shop delivers by itself; who carries the parcel is the shop's business and never shown to buyers. The shop sets its delivery prices in advance, by district, and the reader sees the price of their district the moment they pick it, on the book page and at checkout. The seller's settings lose the question « Qui livre ». *(décidé par le propriétaire le 12/12/2026, carte Trello GkguzaAw)*

**Must land first:** stories 07-04 (checkout, order snapshot), 07-05 (the reader's order page) and 07-06 (« Vos colis »), all on `develop`. Drawn as its own root in the epic's tree. If 07-07 has landed, its parcel page is swept too (see Requirements); if not, 07-07's own spec already carries the two-mode wording.

## Requirements

- Data (migration owned by `shops` for the zones and `orders` for the orders, one migration folder, plan.md « Migration »):
  - `DeliveryZone` loses `carrier` and `carrierName`; the enum `DeliveryCarrier` is dropped;
  - `HandoverMode` keeps `CUSTOMER_PICKUP` and `SELLER_DELIVERY` only: every `Order` row in `SELLER_PARTNER_DELIVERY` becomes `SELLER_DELIVERY` (fee, zone label, delay, address unchanged), then the value is removed;
  - `Order` loses `carrier` and `carrierName`; the CHECK `Order_handover_snapshot` no longer names `carrier` (a delivery keeps its zone label, district and address line);
  - a rollback file, tested like 07-03's (plan.md « Rollback »).
- Delivery prices by district, built on 07-03's zones (no new table): a zone stays « the districts that share one price » (1–30 districts, or « Reste de <ville> »), its delay and its fee 0–50 000 F. One district is in one zone only (07-03's `DISTRICT_TWICE`), so a district has exactly one price. A seller who wants a different price for each district makes one-district zones.
- Seller API (`shops`, 07-03's routes): `PUT /v1/seller/delivery/zones` no longer accepts `carrier` / `carrierName` (400 `VALIDATION_FAILED` if sent, `forbidNonWhitelisted`); `GET /v1/seller/delivery` no longer returns them.
- `shops/public`: `deliveryOptions` and `offerHandovers` return no carrier; they add, for the book page and checkout, the **district grid**: every named district of the shop with its fee and delay (sorted by name, accent-insensitive), plus the « Reste de <ville> » fee when there is one.
- `/seller/settings`, tab « Livraison » (boards Vendeur-reglages, Vendeur-reglages-mobile): the section reads « Vos prix de livraison par quartier » with the sentence « Le client voit le prix de son quartier dès qu'il le choisit. Vous livrez vous-même ; les frais vous sont reversés en entier. »; each row shows its districts, delay and fee (no « votre livreur · Serge », no « coursier partenaire »); the zone editor (`Overlay`) has districts, delay, fee — no « Qui livre », no « Son nom ». « + Ajouter une zone » reads « + Ajouter un prix ».
- Book page « Recevoir » (boards Livre, Livre-mobile): the line keeps « Livraison dès 1 000 F · Retrait gratuit »; the drawer « Recevoir le livre » shows two modes: « Livraison » with the district grid (district → delay · fee, then « Autres quartiers de Yaoundé · 2 000 F » for a « Reste de » zone) and « Retrait à la boutique » (address, note, « Gratuit »). No carrier wording.
- `/checkout` (boards Checkout, Checkout-mobile, Checkout-recevoir-mobile):
  - « 01 Comment recevoir vos livres ? »: exactly two `RadioGroup` rows, « Livraison » (« dès 1 000 F » until a district is picked, then that district's fee) and « Retrait à la boutique » (« Gratuit »); a shop with no zone shows only the pickup row, a shop with no pickup hours only the delivery row (07-04's decision kept);
  - « 02 Où vous livrer ? »: the district comes first — a shadcn `Combobox` (Command + Popover) of the shop's named districts, plus « Autre quartier de <ville> » with a free district field when a « Reste de » zone exists; picking it shows its fee and delay at once, and the summary's « Livraison » row and « Total à payer » update; then name, « Téléphone (pour la livraison) », address line, landmark; a saved address whose district the shop serves is offered first with its fee; one it does not serve reads « La boutique ne livre pas à <quartier> » and is not selectable;
  - the mobile `TapRow` « Recevoir » drawer shows the same two modes.
- `POST /v1/orders` (07-04): `mode` is `SELLER_DELIVERY` or `CUSTOMER_PICKUP`; for a delivery the client sends the district, `zoneId` and `feeXaf` it showed; the API resolves the zone from the district (07-04's `zoneServes`), and refuses a mismatch with 409 `HANDOVER_CHANGED` as today. `SELLER_PARTNER_DELIVERY` in a request is 400.
- Every buyer-facing surface says only « Livraison » or « Retrait à la boutique »: book page, checkout, order page and list (07-05), the new-order email (14-05, `new-order-mail.ts`: « Livraison par coursier » goes), `packages/shared` mode labels. Seller-facing copy that promises a partner (`fr.json`/`en.json` lines « Votre livreur, un coursier partenaire… », « Choisissez vos zones, vos tarifs, votre livreur », the settings placeholder) says the shop delivers. On 07-07's parcel page, if landed, the header and the money block read « Livraison » instead of « coursier partenaire ».
- `docs/product/business-rules.md` R1 reads: « Deux modes : livraison par la boutique elle-même, ou retrait à la boutique. Le prix de livraison est fixé par la boutique pour chaque quartier, à l'avance ; pas de prix inventé. » with the source « décision du propriétaire, 12/12/2026 ».
- Bilingual: every new or changed string is a next-intl message in `fr.json` and `en.json` (epic 12); the API's new message (if any) through the error-code mapping of 12-02. Components shadcn only (`RadioGroup`, `Combobox`/`Command`, `Popover`, `Input`, `Select`, `Overlay`, `TapRow`), no native element (`check-native-elements`).

## Acceptance Criteria

- [x] Given a database with a zone in `PARTNER` (« Yango Delivery ») and an order in `SELLER_PARTNER_DELIVERY` with fee 2 000 F, when the migration runs, then the zone keeps its districts, delay and fee without carrier columns, the order reads `SELLER_DELIVERY` with fee 2 000 F and its zone label, delay and address unchanged, and `HandoverMode` has two values; when the rollback file runs in one transaction, then the columns and the enum value are back (zones as `SELLER`, carrier name « — ») and the order data is intact.
- [x] Given the owner of an approved shop, when they save zones « Bastos, Nlongkak · Demain · 1 000 F » and « Reste de Yaoundé · Sous 48 h · 2 000 F », then `GET /v1/seller/delivery` answers them in order with no `carrier` field; when a body still carries `carrier` or `carrierName`, then 400 `VALIDATION_FAILED` and nothing changes.
- [x] Given that shop, when a reader opens one of its copies at 390 px, then « Recevoir » reads « Livraison dès 1 000 F · Retrait gratuit » and its drawer lists « Bastos · Demain · 1 000 F », « Nlongkak · Demain · 1 000 F », « Autres quartiers de Yaoundé · Sous 48 h · 2 000 F » and « Retrait à la boutique · Gratuit », with no « livreur » or « partenaire » anywhere on the page, in `/fr` and `/en`.
- [x] Given `/checkout` for that shop, when rendered, then « Comment recevoir vos livres ? » shows exactly « Livraison · dès 1 000 F » and « Retrait à la boutique · Gratuit »; when the reader picks « Nlongkak », then the row and the summary read 1 000 F and « Total à payer » is books + 1 000 F before any other field is filled; when they pick « Autre quartier de Yaoundé » and type « Mvog-Mbi », then 2 000 F.
- [x] Given that choice, when the reader pays, then the order is `SELLER_DELIVERY`, fee 2 000 F, zone label « Reste de Yaoundé », district « Mvog-Mbi »; given a body with mode `SELLER_PARTNER_DELIVERY`, then 400; given the seller changed Nlongkak's fee after the page loaded, then 409 `HANDOVER_CHANGED` as in 07-04.
- [x] Given a saved address in « Odza » and a shop with no zone serving Odza and no « Reste de » zone, when `/checkout` opens, then that address reads « La boutique ne livre pas à Odza » and cannot be chosen, and pickup stays available.
- [x] Given the strings of the book page, checkout, order page and list, the new-order email and `/seller/settings` in fr and en, when searched (web tests and the mail spec), then none says « livreur de la boutique », « coursier partenaire », « partner courier » or « Livraison par coursier »; the seller's zone editor has no « Qui livre » field.
- [~] Given `/seller/settings` « Livraison » and `/checkout` at 390 px and 1440 px, when rendered in the browser, then they match boards Vendeur-reglages(-mobile) and Checkout, Checkout-mobile, Checkout-recevoir-mobile with the two modes and the district price shown on pick. *(browser check, outside verify)* — not done here: see tasks.md `## Human to-do` (before: deploy) and plan.md Decisions « Criterion 8 left to the human ».

## Edge Cases

- Districts compared without case or accents (07-03's `districtKey`): « nlongkak » picks Nlongkak's price; a free district typed under « Autre quartier » that a named zone serves is answered with that zone's price (07-04's `zoneServes` rule: one district, one price).
- A shop with no zone: book page « Retrait à la boutique » alone; checkout shows only the pickup row.
- A shop whose only zone is « Reste de Yaoundé »: the grid is one row « Tous les quartiers de Yaoundé · 2 000 F »; the combobox is replaced by the free district field.
- A zone deleted or repriced while `/checkout` is open: 409 `HANDOVER_CHANGED` with the new grid (07-04), never a silent new price.
- Orders created before the migration keep their fee and snapshot; only their mode value changes, and no screen showed the carrier to buyers anyway.
- 12 zones of 30 districts stay the caps (07-03): up to 12 distinct prices per shop.

## UX

Boards: Vendeur-reglages, Vendeur-reglages-mobile (« Livraison » tab, minus « Qui livre »), Livre, Livre-mobile (« Recevoir » drawer), Checkout, Checkout-mobile, Checkout-recevoir-mobile. Where a board draws « votre livreur · Serge » or « Coursier partenaire de la boutique », the owner's decision of 12/12/2026 wins. Minimal first: the district grid sits in the drawer, not on the offer row.

## Out of Scope

- Automatic pricing (by distance, weight, a courier's quote, a map): **Plus tard** — listed in the Trello « 💡 Idées » list.
- A delivery partner, a courier network or a deliverer's name anywhere, including on the seller side.
- Time slots for delivery (07-03/07-04: pickup only).
- The 4-digit code and the handover (epic 09); payment (epic 08).
- Changing the 12-zone / 30-district caps.
