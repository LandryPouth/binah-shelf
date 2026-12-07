# Story 05-01 — Corriger un stock, avec un motif

## User Value

A bookseller who sold a copy at the counter, or received a delivery, sets the right quantity from « Mes livres » in two taps and one reason. Readers stop seeing a copy that is gone. This is the epic's walking skeleton: the stepper on the page, the `inventory` API, one conditional update with its movement, and the reader search.

**Must land first:** story 04-06 (« Mes livres » at `/seller/books`, Vendeur-stock layout), and through it 04-05, on `develop`.

## Requirements

- New API module `apps/api/src/inventory` (see the epic's `## Boundaries`), with `inventory/public`. From now on it is the only writer of `Listing.quantity`.
- Migration:
  - enum `StockMovementType`: `OPENING_BALANCE`, `RESTOCK`, `MANUAL_ADJUSTMENT`, `DAMAGE`, `LOSS`, `RESERVATION`, `RESERVATION_RELEASE`, `SALE`, `RETURN`, `CANCELLATION`, `ADMIN_CORRECTION`. These are brief §6.2's types plus `RESTOCK`; only the first five are written here.
  - enum `StockReason`: `RESTOCK_RECEIVED`, `COUNT_ERROR`, `SOLD_IN_SHOP`, `DAMAGED`, `LOST`.
  - table `StockMovement`: `id`, `listingId`, `storeId`, `type`, `reason?`, `delta` (change of on hand), `quantityAfter`, `note?` (≤ 200, CHECK), `actorId?` (the user, null for the backfill), `createdAt`; index `(storeId, createdAt)` and `(listingId, createdAt)`.
  - backfill: one `OPENING_BALANCE` per existing listing with `quantity > 0`, no actor, at the listing's `createdAt`.
  - `Listing_quantity_max` CHECK becomes `quantity <= 999` (*décidé par l'humain le 05/12*).
- Creation (story 04-02's `writeCopy`) writes the listing at quantity 0, then calls `inventory/public` `openingBalance(tx, listing, quantity, actorId)` in the same transaction: the quantity and one `OPENING_BALANCE` movement. The opening quantity is now 1–999 (`QUANTITY_MAX` in `listing-rules.ts` and `packages/shared` `LISTING_RULES`).
- Correct: `POST /v1/seller/listings/{id}/stock-movements` with `{ delta, reason, note?, expectedQuantity }`, `@Roles('SELLER')`. The caller must own an approved shop (`ownApprovedShop`, read `FOR SHARE` in the write's transaction). Any status counts, drafts and withdrawn copies included (*décidé par l'humain le 05/12*). Rules (*décidé par l'humain le 05/12*):
  - `delta` is a whole number, not 0, and the result is 0–999;
  - « + » reasons: `RESTOCK_RECEIVED` (type `RESTOCK`), `COUNT_ERROR` (type `MANUAL_ADJUSTMENT`);
  - « − » reasons: `SOLD_IN_SHOP` (`MANUAL_ADJUSTMENT`), `DAMAGED` (`DAMAGE`), `LOST` (`LOSS`), `COUNT_ERROR` (`MANUAL_ADJUSTMENT`); a reason of the wrong sign → 400;
  - note optional, trimmed, 1–200 characters, the listing text rules (`charLength`, no control characters);
  - `expectedQuantity` is the quantity the seller saw. The update is conditional (`UPDATE … SET quantity = quantity + delta WHERE id = … AND quantity = expectedQuantity AND quantity + delta BETWEEN 0 AND 999`). No row updated → 409 `STOCK_CHANGED` « Le stock de ce livre vient de changer. », and nothing is written. A double tap or a stale screen never moves stock twice.
  - The answer is the new quantity and the movement.
- Web, on 04-06's « Mes livres » rows (boards Vendeur-stock, Vendeur-stock-mobile):
  - the « Stock » column becomes the stepper `.qty` « − n + » (« Retirer un exemplaire », « Ajouter un exemplaire »);
  - a tap stages the target, then opens « Corriger un stock »: « « Petit Pays » : 1 → 0 », « Pourquoi ? (obligatoire) » with only the reasons of that sign, « Note », « Enregistrer le mouvement »;
  - on desktop it is the sticky side panel of the board; on mobile it is a Drawer (the one overlay component);
  - after saving: a toast, and the row shows the new quantity. A 409 says the message and reloads the row.
- `/seller/stock` redirects (308) to `/seller/books` (*décidé par l'humain le 05/12*); the « Livres » tab stays lit.
- Readers: nothing new to write. The seam already hides a copy at 0, so a correction to 0 takes it out of search, home, book page, shelf and shop counts.

## Acceptance Criteria

- [x] Given a published copy at quantity 1, when its owner posts −1 « Vendu en boutique » with `expectedQuantity` 1, then its quantity is 0, one `MANUAL_ADJUSTMENT` movement holds delta −1, reason, note, author and quantity after 0, and a reader's `/v1/search` no longer returns the copy.
- [x] Given a copy at 2, when its owner posts +4 « Réassort reçu », then the quantity is 6 and the movement's type is `RESTOCK`; given « Réassort reçu » with −1, or « Perdu » with +1, then 400 and nothing changes.
- [x] Given a copy at 1, when its owner posts −2, or +999 on a copy at 1, or a note of 201 characters, then 400 and nothing changes.
- [x] Given two identical posts −1 with `expectedQuantity` 3 sent at once, when both finish, then the quantity is 2, one movement exists, and the other answers 409 `STOCK_CHANGED`.
- [x] Given another shop's listing id, when the seller posts a movement, then 404 and nothing changes; given a reader, a seller of a pending shop, or an admin, then 403; signed out, 401.
- [x] Given a draft and a withdrawn copy, when their owner corrects them, then the movement is written and they stay draft and withdrawn.
- [x] Given the migration on a database with seeded listings, when it runs, then each listing with stock has one `OPENING_BALANCE` equal to its quantity, and a new listing created at 120 copies has quantity 120 and its opening movement in the same transaction.
- [x] Given « Mes livres » at 390 px and 1440 px, when the seller taps − on « Petit Pays » at 1, then « Corriger un stock » shows « 1 → 0 » with only the « − » reasons (side panel on desktop, drawer on mobile), and « Enregistrer le mouvement » without a reason is not possible.
- [x] Given `/seller/stock`, when opened, then the browser lands on `/seller/books`.

## Edge Cases

- A copy at 0 with « − »: the button is disabled, and the API also refuses (result below 0).
- Several taps before saving: the panel shows the staged target (« 3 → 6 »), and one movement holds the whole delta.
- The shop loses its approval meanwhile: the `FOR SHARE` read makes the correction wait or fail with 403. It never lands after the change.
- Holds do not exist yet. Story 05-02 adds the « not below the held count » guard to this same update.
- A never-published draft deleted by 04-06 takes its movements with it (cascade). Its history has no value for a shop's reliability (decision in `plan.md`).

## UX

Boards `Vendeur-stock` and `Vendeur-stock-mobile`: the stepper `.qty` and the panel « Corriger un stock », copy word for word. The reason labels are « Réassort reçu », « Erreur de comptage », « Vendu en boutique », « Abîmé, retiré de la vente », « Perdu ». The board's preset note « Vendu au comptoir ce matin » is a placeholder, not a value. « Derniers mouvements » under the panel is story 05-03. Tokens only; both widths.

## Out of Scope

Holds and « Réservé » (05-02), history (05-03), thresholds and chips (05-04), shelf view and totals (05-05), admin correction (epic 10), staff accounts.
