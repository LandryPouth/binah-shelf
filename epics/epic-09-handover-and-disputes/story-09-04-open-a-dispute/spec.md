# Story 09-04 — Ouvrir un litige

## User Value

When the books never came, came damaged, or are not what was announced, the reader says so from the order page in a minute: a reason from a short closed list, a few words, and a photo only when the reason needs one. The shop sees it at once and answers first: it can agree to refund the whole order or only the books concerned, talk on WhatsApp (11-08), or disagree with a reason. Most problems end there, without the owner. This story records the outcome; epic 08 (08-07) moves the money.

**Changed on 14/12/2026 (owner decision 12 of epic 08, refund reasons):** closed list of reasons with proportionate proof, window 24 h after handover (aligned on the escrow release, was 48 h), the shop's « Rembourser » (whole or chosen books) as an outcome, the shop's silence escalating after 48 h, and light guards on both sides. Design and research: `docs/plans/payment-mmgate.md` §10; rule R4 of `docs/product/business-rules.md`.

**Must land first:** 09-01 (`HANDED_OVER`, `handedOverAt`).

## Requirements

- New module `apps/api/src/disputes` (Boundaries of the epic) and a migration:
  - `Dispute`: `id`, `orderId` (one open dispute per order), `openedById`, `reason` (`NOT_HANDED_OVER | CODE_CONTESTED | WRONG_BOOK | CONDITION_NOT_AS_DESCRIBED | DAMAGED_OR_PAGES_MISSING | MISSING_BOOK` — no `OTHER`: rule R4), `itemIds` (the order lines concerned; all lines for `NOT_HANDED_OVER` / `CODE_CONTESTED`), `status` `OPEN | SHOP_ANSWERED | RESOLVED | ESCALATED | DECIDED`, `outcome?` (`REFUND_ALL | REFUND_ITEMS | NO_REFUND`, with `refundItemIds`), `outcomeBy?` (`SHOP | OWNER`), `openedAt`, `resolvedAt?`, `escalatedAt?`;
  - `DisputeMessage`: `id`, `disputeId`, `authorId?`, `side` `READER | SHOP | OWNER`, `text` (10–1 000), `photoIds` (0–3, the listing photo pipeline), `createdAt`.
- Reasons and proof (rule R4, one table in `packages/shared/src/dispute-reasons.ts`, read by the API and the web):

  | Reason | Reader's words | When | Proof |
  |---|---|---|---|
  | `NOT_HANDED_OVER` | « Je n'ai pas reçu ma commande » | no handover, 3 days after `ACCEPTED` / `READY_FOR_HANDOVER` | none (the missing code is the fact) |
  | `CODE_CONTESTED` | « Le code a été saisi, mais je n'ai pas eu mes livres » | after handover | none; escalated at once to the owner (09-05) |
  | `WRONG_BOOK` | « Ce n'est pas le bon livre ou la bonne édition » | after handover | 1 photo required (cover or ISBN page) |
  | `CONDITION_NOT_AS_DESCRIBED` | « L'état est pire que ce qui était décrit » | after handover | 1–3 photos required |
  | `DAMAGED_OR_PAGES_MISSING` | « Il est abîmé ou il manque des pages » | after handover | 1–3 photos required |
  | `MISSING_BOOK` | « Il manque un livre » | after handover | none; the shop sees its own picking ticks (07-07 `pickedAt`) |

  « J'ai changé d'avis », « Je l'ai déjà lu », « Trouvé moins cher » are not reasons; the form's footnote says once, kindly, « Les livres se vérifient à la remise ; un changement d'avis ne donne pas lieu à un remboursement. » (fr/en), linking to the FAQ.
- Window (owner decision of 14/12, was the 13/12 assumption of 48 h): a reason « after handover » can be opened for **24 hours** after `handedOverAt` (`DISPUTE_WINDOW_HOURS`, aligned on 08-04's escrow release); `NOT_HANDED_OVER` when the order has been `ACCEPTED` or `READY_FOR_HANDOVER` for more than 3 days without handover. Outside → 409 `DISPUTE_WINDOW_CLOSED`.
- Photos are uploaded after the dispute form opens (server time after `handedOverAt`); on a phone the picker opens the camera first; one photo is enough.
- The shop answers first, with one of: « Rembourser » (the whole order, or the books it ticks among `itemIds`) → `RESOLVED`, `outcome` `REFUND_ALL` / `REFUND_ITEMS`, `outcomeBy SHOP`, journal `DISPUTE_REFUND_AGREED` (08-07 executes it; until epic 08 lands, the page says « Le remboursement sera envoyé avec le paiement. »); « Répondre » (a message; they may settle on WhatsApp); « Je ne suis pas d'accord » with a reason from `BOOK_AS_DESCRIBED | CHECKED_AT_HANDOVER | NOT_THIS_SHOP_BOOK | OTHER` and a text → `SHOP_ANSWERED`.
- Escalation: either party from 24 h after opening; **automatically when the shop has not answered within 48 h** (daily job of 09-05) and at 3 days unsettled; `CODE_CONTESTED` at once.
- Guards without punishment (points and sanctions are epic 18): one open dispute per order; a reader's 4th dispute in 90 days is escalated to the owner at once (never refused); the owner's view (09-05) shows both parties' counts over 12 months (opened, refunded, decided against). Texts never accuse: « Dites-nous ce qui ne va pas », « La boutique vous répond sous 48 h ».
- Routes (session; the order's buyer or the order's shop through `ownApprovedShop`):
  - `POST /v1/orders/{ref}/dispute { reason, text, photoIds? }` (buyer) → 201; a second open dispute → 409 `DISPUTE_ALREADY_OPEN`;
  - `GET /v1/orders/{ref}/dispute` (buyer) and `GET /v1/seller/orders/{ref}/dispute` (shop);
  - `POST …/dispute/messages { text, photoIds? }` (either party) → `SHOP_ANSWERED` on the shop's first message;
  - `POST /v1/seller/orders/{ref}/dispute/refund { itemIds }` (shop): agrees to refund (all lines or a subset of the dispute's `itemIds`) → `RESOLVED` with the outcome;
  - `POST /v1/seller/orders/{ref}/dispute/disagree { reason, text }` (shop);
  - `POST …/dispute/resolve` (either party): the shop's marks « proposé résolu », the reader's confirms → `RESOLVED` with `NO_REFUND`; the reader can also resolve directly;
  - `POST …/dispute/escalate` (either party, from 24 h after opening) → `ESCALATED` (09-05);
  - texts through 14-02's guard (no phone, link or email: they already have WhatsApp after acceptance, and the dispute is a record); writes in 14-03's per-account limits (`perUserDispute`).
- Notifications (`notifications/public`, the recipient's preference and language): `DISPUTE_OPENED` to the shop's verified number, `DISPUTE_ANSWERED` to the reader. Never the text or photos in the message, only a link.
- Web:
  - reader's order page: « Un souci avec cette commande ? » (when the window is open) → board Litige(-mobile): reason (`RadioGroup`, the six of the table), the books concerned (checkboxes, all ticked for an order of one book), text, photo (asked only for the reasons that need it: « Une photo aide la boutique à comprendre »), « Envoyer »; then the thread, « Marquer comme résolu », « Demander l'aide de Binah Shelf » (from 24 h);
  - shop's parcel page: a « Litige » banner, the reader's photos beside the listing's photos, and the same thread with « Rembourser » (books to tick), « Répondre », « Je ne suis pas d'accord », « Demander l'aide de Binah Shelf »; the seller's parcel list shows a « Litige » chip;
  - the 11-08 WhatsApp link stays the place to talk; the thread is the record.
- 10-01's FAQ answer on disputes stops saying « bientôt » (fr/en). Journal lines `DISPUTE_OPENED`, `DISPUTE_RESOLVED`, `DISPUTE_ESCALATED`.

## Acceptance Criteria

- [ ] Given Aïcha's order handed over 2 h ago, When she opens a dispute « Il est abîmé ou il manque des pages » on 1 of her 3 books with a text and 1 photo, Then one `OPEN` dispute exists with that book in `itemIds`, Page 237's parcel page shows it beside the listing photos, and a `DISPUTE_OPENED` outbox row exists for the shop.
- [ ] Given a reason that needs a photo (`WRONG_BOOK`, `CONDITION_NOT_AS_DESCRIBED`, `DAMAGED_OR_PAGES_MISSING`), When sent without one, Then 422 `DISPUTE_PHOTO_REQUIRED`; Given `NOT_HANDED_OVER` or `MISSING_BOOK`, When sent without a photo, Then it opens; Given an unknown reason (« changed my mind », `OTHER`), Then 400.
- [ ] Given an order handed over 25 h ago, or ready for 1 day, When a dispute (resp. `NOT_HANDED_OVER`) is opened, Then 409 `DISPUTE_WINDOW_CLOSED`; Given ready for 4 days, Then `NOT_HANDED_OVER` opens.
- [ ] Given Aïcha's open dispute on 1 book, When Page 237 taps « Rembourser » with that book, Then the dispute is `RESOLVED` with `REFUND_ITEMS` for that line, `outcomeBy SHOP`, one `DISPUTE_REFUND_AGREED` line, and no money row is written by this module.
- [ ] Given a dispute the shop has not answered for 48 h, or a `CODE_CONTESTED` dispute, When the escalation job (09-05) runs or the dispute opens, Then it is `ESCALATED` by « Système »; Given a reader opening her 4th dispute in 90 days, Then it is escalated at once.
- [ ] Given an open dispute, When Page 237 answers then proposes resolved and Aïcha confirms, Then it is `RESOLVED` with one journal line, and the thread shows the 3 steps.
- [ ] Given a text with a phone number, When sent by either side, Then the 14-02 guard refuses it with its code.
- [ ] Given another reader, another shop or the owner, When they call the party routes, Then 404/403 and nothing changes; a second open dispute on one order answers 409.
- [ ] Given a dispute opened 23 h ago, When a party escalates, Then 409; at 25 h, Then `ESCALATED` with one journal line.
- [ ] Given the reader's and shop's pages at 390 px and 1440 px in `/fr` and `/en`, When rendered, Then they match boards Litige / Litige-mobile with shadcn components only.

## Edge Cases

- A dispute on a shop later suspended (epic 10): the thread stays readable by both; the owner can decide (09-05).
- Photos: same types, sizes and cleanup as listing photos; deleted 1 year after the dispute closes (cleanup job under 14-04's cron lock).
- A reader's account anonymised: the dispute stays, author shown as « Compte supprimé ».

## UX

Boards: Litige, Litige-mobile (form and thread), Vendeur-commande (banner). `RadioGroup`, `Textarea`, photo picker of the listing form, `Button`, Toast. Amounts appear only as the books' prices on the order; the word « remboursement » is used for the shop's agreement, with « envoyé avec le paiement » until epic 08 lands. Tone: never accusing, on both sides (« Dites-nous ce qui ne va pas »).

- WhatsApp contact (from 09-01's review): 11-08's « Écrire à la boutique » closes at `HANDED_OVER`. Decide whether an open dispute reopens it.

## Out of Scope

The owner's view and decision (09-05); executing a refund, the escrow freeze and debts (epic 08: 08-04, 08-07; 09-06 absorbed); returns with the book sent back (epic 17); points and sanctions (epic 18); a dispute about a shop or a book sheet (epic 10's reports).
