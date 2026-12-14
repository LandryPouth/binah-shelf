# Story 11-08 — WhatsApp débloqué à la confirmation

## User Value

Once the shop has accepted an order, the reader and the shop can talk where they already talk: WhatsApp. On the order's page the reader gets « Écrire à Page 237 sur WhatsApp », which opens a chat with the shop with a message ready, carrying the order's reference, to agree on where to meet or to find the shop. On the parcel's page the shop gets the same toward the reader. Before the shop accepts, no number and no link is given to either side, and the texts the shops write still cannot carry one (story 14-02's guard). Binah has no chat of its own and pushes none. *(décidé par le propriétaire le 12/12/2026, carte Trello GkguzaAw)*

**Must land first:** stories 07-05 (the reader's order page), 07-06 (« Accepter », status `ACCEPTED`) and 07-07 (the seller's parcel page and its buyer block), all on `develop`. Nothing of epic 11's other stories: no message is sent by Binah, so neither `notifications` nor the WhatsApp adapter (simulated or Meta) is involved. Drawn as its own root in the epic's tree.

## Requirements

- One rule, in `orders`: `contactOpen(status)` is true for `ACCEPTED` and `READY_FOR_HANDOVER`, false for `PENDING_PAYMENT`, `PAYMENT_EXPIRED`, `CANCELLED` and `PAID`. Epic 09's later statuses are added to it by epic 09 (see Out of Scope). The API alone decides; the web draws what it returned (review round 1, see plan.md Decisions).
- Reader API (`orders`, session guard, the reader's own order): `GET /v1/orders/{ref}` gains `contact`:
  - `{ whatsapp: "237699123456" }` (the shop's `Store.phone`, digits only, read through a new `shops/public` export `shopWhatsApp(storeId)`) when `contactOpen` and the shop has a phone;
  - `null` otherwise. No other route returns the shop's phone; it stays « never public » (schema comment of `Store.phone`).
- Seller API (07-07's `GET /v1/seller/orders/{ref}`, `@Roles` seller, `ownApprovedShop`, the order's shop only): the buyer's `phone` (and the « Appeler » `tel:` link built from it) is returned only when `contactOpen`; before, `phone: null`, `addressLine: null`, `landmark: null`, and the block reads the name and district only. The list `GET /v1/seller/orders` never carries a phone (07-06, unchanged).
- Link: `whatsAppLink(digits, text)` in `packages/shared` → `https://wa.me/<digits>?text=<encodeURIComponent(text)>`, pure and tested; digits from E.164 without `+`.
- Prefilled messages (next-intl, `fr.json` and `en.json`, namespace `orderContact`; the language is the UI language of the person who taps, `/fr` or `/en`):
  - reader → shop, delivery: « Bonjour {shop}, c'est {firstName} pour la commande {ref} sur Binah Shelf. On convient du lieu et de l'heure de la livraison ? »;
  - reader → shop, pickup: « Bonjour {shop}, c'est {firstName} pour la commande {ref} sur Binah Shelf. Je passe la retirer : comment trouver la boutique ? »;
  - shop → reader, delivery: « Bonjour {firstName}, ici {shop} pour votre commande {ref} sur Binah Shelf. Où et quand vous livrer ? »;
  - shop → reader, pickup: « Bonjour {firstName}, ici {shop} pour votre commande {ref} sur Binah Shelf. Votre commande vous attend à la boutique : {pickupAddress}. »;
  - `{firstName}` is the first word of the order's `recipientName`; the English copy says the same.
- Reader's order page `/orders/{ref}` (07-05): when `contact` is set, a row « Écrire à {shop} sur WhatsApp » with « Convenez du lieu de livraison ou demandez votre chemin. » (shadcn `Button` rendered as a link, opens in a new tab, `rel="noopener noreferrer"`). When the order is `PAID`: the line « Vous pourrez écrire à la boutique sur WhatsApp dès qu'elle aura accepté la commande. » and no link. Other statuses: nothing.
- Seller's parcel page `/seller/orders/{ref}` (07-07): the buyer block's « WhatsApp » becomes « Écrire à {firstName} sur WhatsApp » with the prefilled message, shown with « Appeler » only when `contactOpen`; on a `PAID` order (« Accepter » shown) the block reads « Le numéro de {firstName} s'affiche quand vous acceptez la commande. ».
- No in-app chat, no message stored or sent by Binah, no notification: the link opens WhatsApp on the person's own device. WhatsApp stays the main channel. *(owner, 12/12/2026)*
- Bilingual: every new string in `fr.json` and `en.json` (epic 12); components shadcn only, no native element (`check-native-elements` green).

## Acceptance Criteria

- [x] Given reader A's order at Page 237 in `PAID`, when A calls `GET /v1/orders/{ref}`, then `contact` is `null` and the page shows « Vous pourrez écrire à la boutique sur WhatsApp dès qu'elle aura accepté la commande. » with no `wa.me` link and no digit of the shop's number in the HTML; when Page 237 accepts it, then `contact.whatsapp` is the shop's number without `+` and the page shows « Écrire à Page 237 sur WhatsApp ».
- [x] Given one order in each status `PENDING_PAYMENT`, `PAYMENT_EXPIRED`, `CANCELLED`, `PAID`, `ACCEPTED`, `READY_FOR_HANDOVER`, when the reader reads it and the shop reads its parcel, then the shop's number and the buyer's phone are returned for `ACCEPTED` and `READY_FOR_HANDOVER` only.
- [x] Given reader B, or another shop's owner, when they read A's order or Page 237's parcel, then 404 / 403 as in 07-05 and 07-07, and neither number appears in the answer.
- [x] Given Page 237's owner on a `PAID` parcel, when the page renders, then there is no « Appeler », no `tel:` and no `wa.me` link, and the block reads « Le numéro de Mireille s'affiche quand vous acceptez la commande. »; after « Accepter », then both links are there.
- [x] Given an accepted delivery order `BNH-1212-0001` of Aïcha at Page 237 (`+237699123456`), when Aïcha taps the button on `/fr/orders/BNH-1212-0001`, then its `href` is `https://wa.me/237699123456?text=…` whose decoded text is the French reader → shop delivery message with « Page 237 », « Aïcha » and the ref; on `/en/…` the English one; for a pickup order, the pickup message; on the shop side, the shop → reader message to the buyer's number.
- [x] Given an accepted order whose shop has no phone, or an order of story 07-01 with no recipient phone, when either page renders, then the matching button is absent and the page renders without error.
- [~] Given both pages at 390 px and 1440 px in `/fr` and `/en`, when rendered in the browser on an accepted order, then the WhatsApp row sits under the status (reader) and in the buyer block (shop), and tapping it opens WhatsApp (web or app) with the message filled in. *(browser check, outside verify)* — not run yet: no reader/seller test account with a known password and the dev DB is shared; per the owner (13/12) the run does it itself on the dev DB once the story has landed (tasks.md Human to-do).

## Edge Cases

- The buyer's phone is not verified (07-04 decision 8, `recipientPhoneVerified` false): WhatsApp itself says when the number has no account; the shop still has « Appeler ». Not blocked here.
- An order cancelled or refunded after acceptance (epics 08/09): `contactOpen` follows the status; a status epic 09 adds is closed until epic 09 lists it.
- A shop changes its phone (03-02's code flow): the order page reads the current `Store.phone`, not a copy.
- The ref and names go into a URL: encoded by `encodeURIComponent`; nothing else (no address of the reader, no amount) goes into the reader → shop text.
- The shop's and the reader's texts on Binah stay guarded by 14-02; this story adds no free text.

## UX

No board draws it: one row on the order page under the status, in the existing buyer block of board Vendeur-commande (its « WhatsApp » button). Minimal first: one button and one sentence, no card, no banner. shadcn `Button`; the WhatsApp mark only if `packages/ui` already has an icon for it, otherwise text.

## Out of Scope

- An in-app chat or messaging of any kind *(owner, 12/12/2026: « pas de chat interne »; supersedes 14-02's note « a future in-app chat, a separate epic »)*.
- Messages sent by Binah on WhatsApp (order notifications: epic 09 through `notifications/public`; requests and alerts: 11-01 to 11-06).
- Verifying the buyer's WhatsApp number (the Trello « 💡 Idées » list).
- Whether the link stays open after the handover, during a dispute or after a refund: epic 09 decides when it adds those statuses.
- Showing either number as text on the reader's side.
