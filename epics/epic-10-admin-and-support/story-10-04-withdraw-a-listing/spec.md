# Story 10-04 — Retirer un exemplaire

## User Value

When a copy misleads buyers (another copy's photos, « comme neuf » for a damaged book, a pirated edition, §5.4), the owner finds it from the guichet and withdraws it with a reason. It leaves the book page at once. The seller sees in « Mes livres » that Binah Shelf withdrew it and why. The rest of his shop stays online.

**Must land first:** story 10-03 (the `moderation` module and its boundary rules).

## Requirements

- Migration: `REMOVED` added to `ListingStatus`. It is distinct from the seller's own `WITHDRAWN`: the seller cannot undo it.
- `listings/public` exports:
  - `removeListing(tx, listingId, adminId, reason)`: `DRAFT | PUBLISHED | WITHDRAWN → REMOVED`, keeping the previous status in the journal line `LISTING_REMOVED` (`before`/`after`, reason);
  - `restoreListing(tx, listingId, adminId, reason)`: `REMOVED →` the status kept in the last `LISTING_REMOVED` line, writing `LISTING_RESTORED`;
  - `findListingsForModeration({ q?, storeId?, status?, cursor })`: copies matched by book title, author or shop name, through `catalog/public` for the book facts.
  - Each is idempotent.
- Stock is untouched: quantity, held and sold counts stay, so active holds keep working (epic 05's `StockHolds` contract). A removed copy is not « in stock » for readers.
- `listing-status.ts`:
  - `shownStatus` gains `REMOVED` → « Retiré par Binah Shelf »;
  - every seller write on a `REMOVED` copy (edit, publish, stock correction, photos) answers 409 `LISTING_REMOVED`.
- Public reads: `in-stock-copies.ts` and the book stock summary already keep `PUBLISHED` only. The story proves a `REMOVED` copy is absent from search, the book page and the storefront.
- Admin routes in `moderation` (`@Roles('ADMIN')`):
  - `GET /v1/admin/listings?q=&shop=&status=online|removed&cursor=` → title, author, shop, condition, price, first photo, status;
  - `POST /v1/admin/listings/{id}/remove` `{ reason }`;
  - `POST /v1/admin/listings/{id}/restore` `{ reason }`.
  - Reason 5–300 characters; unknown id → 404 `LISTING_NOT_FOUND`.
- Guichet tab « Catalogue » (board Admin-guichet's bar):
  - a search field, chips « En ligne · Retirés », and rows (thumbnail, « Ville cruelle · Mongo Beti », « Feuillets · Bon état · 4 300 F »);
  - « Retirer » or « Remettre » opens an `AlertOverlay` with the reason;
  - « Voir sur la fiche » opens the book page in a new tab.
- Seller « Mes livres »: the row reads « Retiré par Binah Shelf », and tapping it shows the reason and « Nous contacter ». Its actions are hidden.
- `AUDIT_KINDS` gains `LISTING_REMOVED` and `LISTING_RESTORED` under `moderation`.

Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 10): decision 6 confirmed: a withdrawn copy can be neither republished nor edited by its seller; only the owner restores it.

### Update 13/12/2026

- Seller writes on a `REMOVED` copy include the single studio of 15-06 (create/edit, draft autosave, publish): opening it on a removed copy shows « Retiré par Binah Shelf » with the reason and saves nothing (409 `LISTING_REMOVED`).
- A draft of 15-06 (`ListingDraft`) on a copy that gets removed is kept but cannot be published.
- Withdrawing a whole book's title or cover is epic 15's « Retirer ce titre / cette couverture », not this screen.

## Acceptance Criteria

- [ ] Given Feuillets' published copy of « Ville cruelle », when the owner removes it with « photos d'un autre exemplaire », then its status is `REMOVED`, one `LISTING_REMOVED` line holds the reason and the previous status, and search, the book page and Feuillets' storefront no longer show it. Feuillets' other copies still show.
- [ ] Given that removed copy, when its seller edits, publishes, corrects its stock or adds a photo, then 409 `LISTING_REMOVED` and nothing changes. « Mes livres » shows « Retiré par Binah Shelf » with the reason.
- [ ] Given a removed copy that was `PUBLISHED`, when the owner restores it, then it is `PUBLISHED` again and visible if in stock. One that was `WITHDRAWN` by its seller goes back to `WITHDRAWN`.
- [ ] Given a copy with an active 15-min hold, when it is removed, then the hold stays active and its quantity and held count are unchanged.
- [ ] Given remove sent twice, then one change and one line. Given a reader or a seller, when they call the admin listing routes, then 403.
- [ ] Given « Catalogue » at 390 px and 1440 px, when the owner searches « ville » and removes a copy, then rows, the reason drawer (phone) or dialog (desktop) and the toast match the guichet.
- [ ] Given a removed copy with an open draft in the studio (15-06), when its seller saves or publishes the draft, then 409 `LISTING_REMOVED` and the copy stays removed.

## Edge Cases

- A copy in an order already paid (epic 07-06): removal does not touch the order. The seller still prepares it.
- A shop suspended (10-03) and a copy removed: restoring the copy does not make it public while the shop is suspended.
- A search by an empty `q` lists the newest published copies, 20 per page.

## UX

Board: Admin-guichet (bar « Catalogue », rows, thumbnails as on the board's « Litige » row). « Mes livres » row state as in board Vendeur-stock. AlertOverlay, Input, chips, Toast from `packages/ui`. No card.

## Out of Scope

Readers' reports (10-05), editing a copy on the seller's behalf, removing a whole book sheet, notifying the seller outside the app.
