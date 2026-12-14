# Story 10-03 — Suspendre une boutique

## User Value

When a shop sells pirated copies or never hands over its parcels, the owner suspends it in two taps with a reason. It disappears from search, book pages and its storefront at once. Its owner sees why and how to reach the team. If the reason no longer holds, he reinstates it. Today the only way is to edit the database by hand.

**Must land first:** story 10-01 (admin tabs). Not 10-02: its journal shows the new lines through `AUDIT_KINDS`.

## Requirements

- Migration: `SUSPENDED` added to `StoreStatus`, plus `Store.suspendedAt?`. The reason lives in the journal line, never on the shop.
- `shops/public` exports:
  - `suspendShop(tx, storeId, adminId, reason)`: `APPROVED → SUSPENDED`, sets `suspendedAt`, writes the journal line `SHOP_SUSPENDED` with the reason in the same transaction;
  - `reinstateShop(tx, storeId, adminId, reason)`: `SUSPENDED → APPROVED`, clears `suspendedAt`, writes `SHOP_REINSTATED`;
  - `listShops({ query?, status?, cursor })` for the guichet.
  - Each is idempotent (same state → no new line). Any other status → `SHOP_NOT_SUSPENDABLE` (409).
- New module `apps/api/src/moderation`, with admin routes (`@Roles('ADMIN')`):
  - `GET /v1/admin/shops?q=&status=approved|suspended&cursor=` → name, city, district, owner's first name and initial, status, published copy count, `suspendedAt`;
  - `POST /v1/admin/shops/{id}/suspend` `{ reason }`;
  - `POST /v1/admin/shops/{id}/reinstate` `{ reason }`.
  - The reason is required, 5–300 characters. Unknown id → 404 `SHOP_NOT_FOUND`.
- Effects, all through the existing `approvedShop` / `inApprovedShop` / `ownApprovedShop` predicates (proven, not re-implemented):
  - its copies leave search, the book page's offers and the shop list;
  - `/stores/{slug}` answers 404 to visitors;
  - its owner's seller writes (listings, stock, storefront) answer `SHOP_NOT_APPROVED`.
- Seller side:
  - the seller space shows a `SuspendedState` (model: `refused-state.tsx`): « Votre boutique est suspendue depuis le 24 déc. », the reason, and « Nous contacter » → `/help#contact`;
  - reads stay possible (« Mes livres » in read-only), so the owner can see what he has.
- Guichet tab « Boutiques »:
  - keeps the existing pending queue (03-04) on top;
  - below it, « Toutes les boutiques »: a search field (shadcn `Input`), status chips « Validées · Suspendues », and one row per shop with « Suspendre » or « Réactiver »;
  - each action opens an `AlertOverlay` with a `Textarea` for the reason and a confirm button;
  - the confirm's toast reads « Librairie Le Baobab est suspendue. ».
- dependency-cruiser rules `moderation-boundaries` and `moderation-public-only`.
- `AUDIT_KINDS` gains `SHOP_SUSPENDED` and `SHOP_REINSTATED` under `moderation`.

Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 10): decision 7 confirmed: a shop with paid orders in progress can be suspended (reason required); its orders wait for epic 09's support.

### Update 13/12/2026

- A shop paused by its owner (`SHOP_PAUSED`) can be suspended; reinstating it brings it back paused, as it was. The seller's « Reprendre » cannot lift a suspension.
- `SuspendedState`, the toast and the guichet rows are message keys in fr and en; the reason the owner types is shown as he wrote it (never machine-translated).
- Orders of a suspended shop: the reader's order page keeps the WhatsApp link of 11-08 when the order was accepted, so the reader can still reach the shop about it.

## Acceptance Criteria

- [x] Given Feuillets approved with 3 published copies, when the owner suspends it with « vend des copies piratées », then its status is `SUSPENDED`, one `SHOP_SUSPENDED` line holds the reason, and search, the book page of each of its books, the stores list and `/stores/feuillets` no longer show it.
- [x] Given Feuillets suspended, when its owner calls any seller write (publish a copy, change stock, edit the storefront), then `SHOP_NOT_APPROVED` and nothing changes. When he opens `/seller`, then he sees « Votre boutique est suspendue » with the reason.
- [x] Given Feuillets suspended, when the owner reinstates it with « pièces fournies », then it is `APPROVED`, one `SHOP_REINSTATED` line exists, and its in-stock copies show again.
- [x] Given a shop `PENDING` or `REFUSED`, when the owner suspends it, then 409 `SHOP_NOT_SUSPENDABLE`. Given a reason of 4 characters, then 400 and nothing changes.
- [x] Given suspend sent twice, when both run, then one status change and one journal line.
- [x] Given a reader or a seller, when they call the admin shop routes, then 403 and nothing changes.
- [x] Given the guichet's « Boutiques » at 390 px and 1440 px, when the owner searches « baob » and suspends, then the row, the reason drawer (phone) or dialog (desktop) and the toast match the guichet's layout.
- [x] Given a shop paused by its owner, when the owner suspends it then reinstates it, then it is paused again, and its seller's « Reprendre » answered `SHOP_NOT_APPROVED` while it was suspended.

## Edge Cases

- A copy held in a reader's cart or checkout when the shop is suspended: epic 07's own checks refuse the order (`ownApprovedShop` / `approvedShop`); this story adds no cart code.
- Paid orders of a suspended shop stay as they are (owner decision 7); the shop owner reads them (« Vos colis », read only) but cannot act on them. An order still awaiting payment is not paid once the shop is suspended (`markPaid` answers `SHOP_SUSPENDED`, nothing sold); refunding a payment received meanwhile is epic 08/09's, recorded on the Trello card « Rembourser un paiement arrivé après la suspension d'une boutique » (https://trello.com/c/pgHYpiK4).
- The search index or caches: the public reads are live queries, proven fresh after the suspension (search, suggestions, book page, stores, storefront, the home as computed); the HTTP and page caches on the way are bounded in plan.md's Decisions.

## UX

Board: Admin-guichet (bar « Boutiques », rows), Etats (the seller's suspended state, as the refused one). AlertOverlay, Textarea, Input, chips and Toast from `packages/ui`. No card.

## Out of Scope

Suspending a reader account, a time-limited suspension, notifying the shop on WhatsApp or by email, handling its paid orders (epic 09).
