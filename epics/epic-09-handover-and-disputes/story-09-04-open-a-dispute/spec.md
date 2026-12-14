# Story 09-04 — Ouvrir un litige

## User Value

When the books never came, came damaged, or are not what was announced, the reader says so from the order page in a minute: a reason, a few words, up to 3 photos. The shop sees it at once, answers, and they settle it on WhatsApp (11-08). Either side marks it resolved and the reader confirms. Most problems end there, without the owner. Nothing about money: what a refund would be is epic 08.

**Must land first:** 09-01 (`HANDED_OVER`, `handedOverAt`).

## Requirements

- New module `apps/api/src/disputes` (Boundaries of the epic) and a migration:
  - `Dispute`: `id`, `orderId` (one open dispute per order), `openedById`, `reason` (`NOT_HANDED_OVER | DAMAGED | WRONG_TITLE | CONDITION_NOT_AS_DESCRIBED | MISSING_ITEM | CODE_CONTESTED | OTHER`), `status` `OPEN | SHOP_ANSWERED | RESOLVED | ESCALATED | DECIDED`, `openedAt`, `resolvedAt?`, `escalatedAt?`;
  - `DisputeMessage`: `id`, `disputeId`, `authorId?`, `side` `READER | SHOP | OWNER`, `text` (10–1 000), `photoIds` (0–3, the listing photo pipeline), `createdAt`.
- Window (Assumption (owner absent 13/12), plan question 4): a dispute can be opened from `HANDED_OVER` for 48 hours after `handedOverAt`; `NOT_HANDED_OVER` can be opened when the order has been `ACCEPTED` or `READY_FOR_HANDOVER` for more than 3 days without handover. Outside → 409 `DISPUTE_WINDOW_CLOSED`.
- Routes (session; the order's buyer or the order's shop through `ownApprovedShop`):
  - `POST /v1/orders/{ref}/dispute { reason, text, photoIds? }` (buyer) → 201; a second open dispute → 409 `DISPUTE_ALREADY_OPEN`;
  - `GET /v1/orders/{ref}/dispute` (buyer) and `GET /v1/seller/orders/{ref}/dispute` (shop);
  - `POST …/dispute/messages { text, photoIds? }` (either party) → `SHOP_ANSWERED` on the shop's first message;
  - `POST …/dispute/resolve` (either party): the shop's marks « proposé résolu », the reader's confirms → `RESOLVED`; the reader can also resolve directly;
  - `POST …/dispute/escalate` (either party, from 24 h after opening) → `ESCALATED` (09-05);
  - texts through 14-02's guard (no phone, link or email: they already have WhatsApp after acceptance, and the dispute is a record); writes in 14-03's per-account limits (`perUserDispute`).
- Notifications (`notifications/public`, the recipient's preference and language): `DISPUTE_OPENED` to the shop's verified number, `DISPUTE_ANSWERED` to the reader. Never the text or photos in the message, only a link.
- Web:
  - reader's order page: « Un souci avec cette commande ? » (when the window is open) → board Litige(-mobile): reason (`RadioGroup`), text, photos (up to 3), « Envoyer »; then the thread, « Marquer comme résolu », « Demander l'aide de Binah Shelf » (from 24 h);
  - shop's parcel page: a « Litige » banner and the same thread with « Répondre », « Proposer comme résolu », « Demander l'aide de Binah Shelf »; the seller's parcel list shows a « Litige » chip;
  - the 11-08 WhatsApp link stays the place to talk; the thread is the record.
- 10-01's FAQ answer on disputes stops saying « bientôt » (fr/en). Journal lines `DISPUTE_OPENED`, `DISPUTE_RESOLVED`, `DISPUTE_ESCALATED`.

## Acceptance Criteria

- [ ] Given Aïcha's order handed over 2 h ago, When she opens a dispute « Livre endommagé » with a text and 1 photo, Then one `OPEN` dispute exists, Page 237's parcel page shows it, and a `DISPUTE_OPENED` outbox row exists for the shop.
- [ ] Given an order handed over 49 h ago, or ready for 1 day, When a dispute (resp. `NOT_HANDED_OVER`) is opened, Then 409 `DISPUTE_WINDOW_CLOSED`; Given ready for 4 days, Then `NOT_HANDED_OVER` opens.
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

Boards: Litige, Litige-mobile (form and thread), Vendeur-commande (banner). `RadioGroup`, `Textarea`, photo picker of the listing form, `Button`, Toast. No amount, no « remboursement » wording (epic 08).

- WhatsApp contact (from 09-01's review): 11-08's « Écrire à la boutique » closes at `HANDED_OVER`. Decide whether an open dispute reopens it.

## Out of Scope

The owner's view and decision (09-05), any refund or payout hold (09-06 / epic 08), a dispute about a shop or a book sheet (epic 10's reports).
