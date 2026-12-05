# Story 05-04 — Stock bas et épuisés : seuils, filtres, alertes

## User Value

A bookseller sees, without counting, which books are about to run out, which are out, and which are held by a payment. The storefront says it first thing in the morning. They reorder before a reader is told « Épuisé ».

**Must land first:** story 05-02 (held counts), and through it 05-01.

## Requirements

- Migration: `Listing.lowStockThreshold Int @default(1)`, CHECK 0–99. It is written only by `inventory` (*décidé par l'humain le 05/12*: default 1, per book 0–99, 0 = no alert).
- `PUT /v1/seller/listings/{id}/stock-threshold` with `{ threshold }`, owner of an approved shop, another shop's id → 404. The change is not a movement: it moves no stock.
- Definitions, written once in `inventory` and in `packages/shared`:
  - « Stock bas »: `PUBLISHED`, threshold > 0, `quantity > 0` and `quantity − reservedQuantity ≤ threshold`;
  - « Épuisé »: `PUBLISHED` and `quantity = 0`;
  - « Réservé »: `reservedQuantity > 0`, any status;
  - drafts and withdrawn copies are never « Stock bas » or « Épuisé » (they are not for sale).
- `GET /v1/seller/stock/summary` → `{ low, soldOut, reserved }` for the caller's shop. Story 05-05 extends it.
- Web, « Mes livres » (boards Vendeur-stock, Vendeur-stock-mobile):
  - chips in the board's order with counts: « Tout · N », « Stock bas · N », « Épuisés · N », « Réservés · N », « Occasion · N », « Brouillons · N ». 04-06's other status chips follow them. The filter is in the URL (`?filtre=stock-bas|epuises|reserves`);
  - the row note « Stock bas » or « Épuisé » in the accent colour of the board (`--accent` token, the board's `#1A4F86`);
  - in « Corriger un stock », the field « Alerte stock bas à » (0–99, help « 0 : jamais d'alerte »), saved on its own.
- Storefront `/seller` (board Vendeur-vitrine): when `low > 0`, the line « Aujourd'hui, <N livres> sont presque épuisés. » (« 1 livre est presque épuisé »), whose link opens « Mes livres » filtered on « Stock bas ». The parts about parcels and readers' requests belong to epics 07 and 11 and are not rendered.
- In-app only: no email, WhatsApp or push (*décidé par l'humain le 05/12*).

## Acceptance Criteria

- [ ] Given published copies at 1, 3 and 0 with threshold 1, a draft at 1 and a copy at 2 with 2 held, when the owner reads the summary, then `low` is 2 (the copy at 1 and the copy with 0 available), `soldOut` is 1, and `reserved` is 1.
- [ ] Given a copy at 3 with threshold 0, when it drops to 1, then it is not « Stock bas »; given threshold 5 on a copy at 4, then it is.
- [ ] Given a threshold of −1, 100 or 2.5, when put, then 400; given another shop's listing, then 404; given a reader, 403; signed out, 401.
- [ ] Given « Mes livres » at 390 px and 1440 px, when « Stock bas » is tapped, then only those books show, the chip counts match the summary, and each row's note reads « Stock bas » or « Épuisé ».
- [ ] Given two books in « Stock bas », when the owner opens `/seller`, then « Aujourd'hui, 2 livres sont presque épuisés. » shows and its link lands on « Mes livres » filtered on « Stock bas »; given none, then the line is absent.
- [ ] Given « Corriger un stock » open on a book, when the owner sets « Alerte stock bas à » 3, then the book's state follows at once and no movement is written.

## Edge Cases

- A threshold change on a draft is kept and applies once the copy is published.
- A hold that expires takes a book out of « Stock bas » within the sweep's minute (05-02).
- Counts and list stay coherent: the chips read the summary, and the list filters on the same definitions sent by the API (a `stockState` per row), never recomputed by the browser.

## UX

Boards `Vendeur-stock` (chips, row note, blue for low) and `Vendeur-vitrine` (the « Aujourd'hui » line, stock part only). « Alerte stock bas à » has no board: it is a field under the reason in the panel, styled as the board's `.field`. Tokens only; both widths.

## Out of Scope

External alerts (email, WhatsApp), readers' « Prévenez-moi » (epic 11), « N vendus ce mois » (epics 07/08), the shelf view's badges (05-05).
