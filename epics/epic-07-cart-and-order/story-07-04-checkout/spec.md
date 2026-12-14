# Story 07-04 — Choisir comment recevoir, commander

## User Value

From the cart, the reader chooses how to receive their books among the shop's own modes, gives an address and a phone number once (rule C2), or picks when they come to the shop. They see the fee and the total before committing, then « Payer » creates the order with everything the seller and the reader will need later, frozen in its snapshot (§10.2).

**Must land first:** stories 07-01 and 07-03. Story 07-02 is not required: `/checkout` reads the cart through 07-01's API.

## Requirements

- Migration (owned by `orders`):
  - `Order` gains the delivery snapshot: `zoneLabel?`, `carrier?`, `carrierName?`, `delayLabel?`, `recipientName`, `recipientPhone` (E.164), `district?`, `addressLine?`, `landmark?`, `pickupAddress?`, `pickupSlot?` (text, e.g. « Samedi · 9 h – 12 h »), `termsAcceptedAt`; CHECK: a delivery mode has a district and an address, pickup has a pickup address and slot;
  - `DeliveryAddress` (`id`, `userId` cascade, `label` ≤ 30 « Maison », `recipientName`, `phone` E.164, `city`, `district`, `addressLine` ≤ 120, `landmark?` ≤ 160, `phoneVerifiedAt?` (null in this epic), `lastUsedAt`), at most 5 per reader;
  - `Order.recipientPhoneVerified` (boolean, default false, copied from the address at creation).
- API (`orders`, session guard, keyed on the session's user):
  - `GET /v1/checkout` → the cart's shop, lines and `booksXaf` (from `cart/public`), the shop's `deliveryOptions` (07-03), the reader's saved addresses (last used first), and `paused`;
  - `POST /v1/orders` `{ idempotencyKey, mode, zoneId?, district?, addressId? | address?, pickupSlot?, acceptTerms: true }`. The API checks the mode against the shop's current options (a zone that covers the district for a delivery; a pickup slot among the offered ones), recomputes the fee and total, and refuses a stale choice with 409 `HANDOVER_CHANGED` (the current options in `details`). A new address is saved in the same transaction. Then 07-01's creation: holds, snapshot, empty cart;
  - no address routes of their own: an address is saved by the order that uses it. `/v1/me*` stays identity's namespace (06-06's decision).
- Phone: Cameroon numbers only, `+237` then 9 digits starting with 2 or 6, normalised to E.164 by the rule shared with the shops (`packages/shared`). Asked in the address form; a reader who already saved one gets it prefilled.
- `/checkout` (board Checkout, 1440 px): the steps « ✓ Panier · 2 Remise & paiement · 3 Confirmation », « Votre commande chez Page 237 »:
  - « 01 Comment recevoir vos livres ? »: one radio row per mode (shadcn `RadioGroup`): « Livraison par la boutique » (districts · delay, « 1 000 F »), « Coursier partenaire de la boutique », « Retrait à la boutique » (« Gratuit »);
  - delivery: « 02 Où vous livrer ? » Nom, « Téléphone (pour le livreur) », Quartier (the shop's districts of the chosen zone, as toggle chips; « Reste de Yaoundé » shows a free district field), « Repère pour trouver la maison »; saved addresses offered first;
  - pickup: « 02 Quand passez-vous ? » the shop's address and the half-days of 07-03;
  - « 03 Payer avec » is **not** shown (epic 08);
  - « Récapitulatif »: lines, « Livres », the mode's fee, « Total à payer », « Payer 14 000 F », and « En payant, vous acceptez les conditions de Page 237 et la politique de remise et de litige de Binah Shelf. Aucun frais ajouté par Binah Shelf. »;
  - the note « Vos 2 livres sont réservés 15 minutes à partir du moment où vous payez. Passé ce délai, ils redeviennent disponibles pour les autres lecteurs. »
- `/checkout` on a phone (boards Checkout-mobile, Checkout-recevoir-mobile): « Commander · Chez Page 237 · 2 livres », covers, `TapRow`s « Recevoir », « Adresse » opening drawers (modes; saved addresses with « + Nouvelle adresse »), the totals, the note « Vos livres sont réservés 15 min pendant le paiement… », and a `GlassBar` « Payer 14 000 F ». The « Payer avec » row is not shown.
- `/cart`'s « Passer la commande » now leads to `/checkout` (07-01's direct creation is removed). `/checkout/:path*` joins the private matcher.
- « Payer » creates the order and leads to `/orders/{ref}`. That page reads « Commande créée · paiement à venir », says when the hold ends, and shows the mode, fee, address or pickup slot.
- Before epic 08, « Payer » only creates the `PENDING_PAYMENT` order and its holds; no payment step follows. *(décidé par le propriétaire le 07/12/2026)*
- The phone number is asked with the first delivery address, saved with it and copied on the order, with no code at checkout; it is not an identity field (`User` is unchanged). For a pickup, the phone is asked too and saved on the order only. *(décidé par le propriétaire le 07/12/2026)*
- The phone is ready to be verified later: `DeliveryAddress.phoneVerifiedAt` (nullable, always null in this epic) and `Order.recipientPhoneVerified` (boolean copied at creation, false in this epic). A later story lets the buyer verify their WhatsApp number with epic 03's code (`phone-verification` module, `PhoneCodeSender` of `common/phone-messages`); it is listed in the Trello « 💡 Idées » list, not in this epic.

## Acceptance Criteria

- [x] Given Page 237 with zones Bastos (1 000 F, own deliverer) and « Reste de Yaoundé » (2 000 F, partner), when a reader with 13 000 F of books chooses delivery to Bastos and pays, then the order's fee is 1 000 F, its total 14 000 F, and its snapshot holds the zone, carrier, delay, name, phone, district, address and landmark.
- [x] Given a pickup choice « Samedi · 9 h – 12 h », when the reader pays, then the order's mode is `CUSTOMER_PICKUP`, fee 0, with the shop's address and that slot in its snapshot.
- [x] Given the seller changed the Bastos fee to 1 500 F after the page loaded, when the reader pays, then 409 `HANDOVER_CHANGED` and no order. After the page refreshes, the new fee shows. An order paid before the change keeps 1 000 F.
- [x] Given a district no zone covers and no « reste de la ville » zone, when sent, then 409 `HANDOVER_CHANGED`; given a phone « 12345 » or a non-Cameroon number, then 400 `VALIDATION_FAILED` « Numéro camerounais attendu (6XX XX XX XX). »; given `acceptTerms` missing, then 400.
- [x] Given a reader's first order with a new address, when paid, then the address is saved and prefilled at the next checkout; given 5 saved addresses, when a sixth is used, then the oldest unused one is replaced.
- [x] Given reader B, when B reads `GET /v1/checkout`, then A's addresses never appear; given account deletion, then A's saved addresses are removed (an `AccountDeletionHooks` hook) and A's orders keep their snapshot.
- [x] Given a paused shop (07-03), when `/checkout` opens, then it says « Commandes en pause jusqu'au 26 déc. » with no « Payer », and `POST /v1/orders` answers 409 `SHOP_PAUSED`.
- [x] Given `/checkout` at 1440 px and 390 px, when rendered for delivery then pickup, then it matches boards Checkout, Checkout-mobile and Checkout-recevoir-mobile without « Payer avec », and « Payer » leads to the order page.

## Edge Cases

- The total is always the API's; the browser shows what `GET /v1/checkout` and the 409 answer.
- A line sold meanwhile → 07-01's `COPIES_UNAVAILABLE`; `/checkout` sends the reader back to `/cart` with that line marked.
- A pickup slot passed while the page was open → `HANDOVER_CHANGED` with the next slots.
- Names, addresses, landmarks and phones are personal data: never logged; only the shop of the order sees them (stories 07-06, 07-07), and only once the order is paid.

## UX

Boards: Checkout, Checkout-mobile, Checkout-recevoir-mobile. shadcn only: `RadioGroup`, `Input`, `ToggleGroup` for the district chips, `TapRow` and the `Overlay` on a phone, `GlassBar`. The account's « Adresses » entry (« À venir, avec la commande ») stays as it is until a later story manages addresses from the account.

## Out of Scope

« Payer avec » and any payment (epic 08, board Checkout-payer-mobile); managing addresses from « Mon compte »; delivery time slots (decided 07/12/2026: pickup only); verifying the buyer's phone by a WhatsApp code (later, the Trello « 💡 Idées » list); buyer fees (rule A3).
