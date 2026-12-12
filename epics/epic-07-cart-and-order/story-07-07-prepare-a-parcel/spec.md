# Story 07-07 — Préparer un colis

## User Value

The owner opens one parcel and has what they need to prepare it: where it stands, the books to gather, checked one by one, who the buyer is, how to reach them and find the place, and what the order brings in. Once everything is in hand, « Colis prêt » tells the buyer their parcel is ready for delivery or pickup.

**Must land first:** story 07-06 (paid and accepted orders, the seller routes).

## Requirements

- Migration: `OrderItem.pickedAt?`; `Order.readyAt?`.
- Seller API (`@Roles` seller, `ownApprovedShop`, the order's shop only):
  - `GET /v1/seller/orders/{ref}` → the steps (Payée with `paidAt`, Acceptée with `acceptedAt`, À préparer, « Remise · code » as the next step, epic 09), the items with snapshot title, condition, price, `pickedAt`, and the seller's own `sellerRef` of the copy when it still exists (« rayon Jeunesse, étagère 2 ») read through `catalog/public` or `listings/public`; the buyer (full name, district, landmark or pickup slot, phone, « 4e commande chez vous » = count of this buyer's paid orders at this shop); the money (books, delivery fee and its label, commission at the order's rate, « Pour vous, après la remise » = books − commission + fee);
  - `PUT /v1/seller/orders/{ref}/items/{itemId}/picked` `{ picked }` (only while `ACCEPTED`);
  - `POST /v1/seller/orders/{ref}/ready` → `ACCEPTED → READY_FOR_HANDOVER` once every item is picked (else 409 `ITEMS_NOT_PICKED`), `readyAt`, a history row; idempotent.
- The parcel's page `/seller/orders/[ref]` (boards Vendeur-commande, Vendeur-commande-mobile): « Colis · BNH-2611-0469 », « Le colis de Mireille », « 3 livres · livraison · demain » (two modes only, owner's decision of 12/12/2026, story 07-08); the steps; « Rassemblez les livres », « Cochez chaque livre quand vous l'avez en main. 1 sur 3. », one checkable row per book (shadcn `Checkbox`, 44 px row); « Colis prêt pour la livraison » or « Colis prêt pour le retrait » by mode, enabled at 3 sur 3; « La cliente »: name, « Etoa-Meki · 4e commande chez vous », « Repère : … », « Appeler · 6 •• •• •• 34 » (a `tel:` link with the full number, the visible text masked as on the board) and « WhatsApp » (`https://wa.me/237…`), both only once the order is `ACCEPTED` — before, the API returns no phone (owner's decision of 12/12/2026; story 11-08 adds the prefilled message); « L'argent »: Livres, the mode's fee, « Commission · 10 % des livres », « Pour vous, après la remise ».
- On a paid order not yet accepted, the page shows « Accepter » (07-06's route) instead of the checklist.
- The reader's order page (07-05) shows `READY_FOR_HANDOVER` with its label; nothing else changes for the reader.
- The board's « Conseil : photographiez le colis… », « Prendre la photo du colis » and « Un livre manque ? Le retirer de la commande » are not shown (epics 09 and 08).

## Acceptance Criteria

- [ ] Given an accepted order of 3 books at Page 237, when its owner ticks 2 books and taps « Colis prêt », then 409 `ITEMS_NOT_PICKED`; when the third is ticked and « Colis prêt » is tapped twice, then the order is `READY_FOR_HANDOVER` once with a history row.
- [ ] Given another shop's owner or a reader, when they read or change Page 237's parcel, then 404 / 403 and nothing changes; given an order not `ACCEPTED`, when an item is ticked, then 409.
- [ ] Given an order of books 11 800 F, delivery fee 2 000 F and a 10 % rate, when the page reads « L'argent », then it shows Livres 11 800 F, Livraison 2 000 F, Commission − 1 180 F, Pour vous 12 620 F.
- [ ] Given a buyer with 3 earlier paid orders at this shop, when the page renders, then it reads « 4e commande chez vous », the call link dials the full number and the visible number is masked.
- [ ] Given the page at 390 px and 1440 px, when rendered, then it matches boards Vendeur-commande and Vendeur-commande-mobile without the photo, the « Un livre manque ? » block, and with 10 % instead of the board's 5 %.

## Edge Cases

- A copy deleted since the order: its row shows the snapshot without a shelf location.
- Ticks are saved per item, so two devices of the same owner see the same progress after a reload.
- Commission rounding: integer XAF, rounded half up, computed by one function in `packages/shared` (also used by epic 08).

## UX

Boards: Vendeur-commande, Vendeur-commande-mobile. shadcn `Checkbox`, `Button`; rows, not cards; amounts by `formatXaf`.

## Out of Scope

« Remise · code » and the handover (epic 09); the parcel photo (epic 09); removing a book and refunds (epics 08/09); the seller's statements (epic 08).
