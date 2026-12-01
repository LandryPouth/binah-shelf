# Story 06-06 — Mon étagère

## User Value

A signed-in reader keeps a shop's copy aside with the heart on its page, and finds all their kept copies on `/shelf`, each still naming its shop, its price, and whether it is still in stock.

**Must land first:** epic 02's story 02-02 (sessions that renew, sign-out, private pages that redirect to `/login?next=`, including `/shelf`). Stories 06-01 and 06-03 of this epic.

## Requirements

- A kept copy is **one shop's listing**, not the book: the brief §7.1 says a card (home, search, favourites) is one shop's copy. Table `ShelfItem` (`userId`, `listingId`, `createdAt`), unique on (`userId`, `listingId`), the listing deleted → the row goes with it.
- New API module `shelf` (see the epic's `## Boundaries`), every route behind the session guard of `identity/public`, keyed on the session's user, **never on a user id from the request**:
  - `GET /v1/shelf` → the reader's kept copies, newest first: the copy as 06-01's items (book, shop, condition, price) plus `inStock`;
  - `PUT /v1/shelf/{listingId}` → keeps it (idempotent: twice is one row; 201 then 200); an unknown listing → 404 `LISTING_NOT_FOUND`;
  - `DELETE /v1/shelf/{listingId}` → removes it (idempotent: 204 even if absent);
  - at most 500 kept copies per reader → 409 `SHELF_FULL` with a French message;
  - signed out → 401 (the API's existing shape).
- The book page (06-03) gains the heart, a toggle: `aria-pressed` says whether the copy is kept, under one fixed name « Garder sur mon étagère » (WAI-ARIA APG: a toggle's name does not change with its state), desktop beside the title, mobile on the cover as in board Livre-mobile. Its first state comes from the server (no flash). Optimistic toggle, rolled back with an error toast (02-08's toasts) if the API refuses; one request at a time per copy, the last tap sent once the one in flight settles.
- Signed out, the heart opens the sign-in modal of 02-01 with `next` back to the same copy's page; nothing is kept until the reader taps again once signed in.
- `/shelf` (boards Favoris, Favoris-mobile), private (02-02 redirects a signed-out visitor):
  - header « <first name> · N livres gardés », title « Mon étagère », the sentence « Les livres que vous gardez de côté. » The board's second sentence (« On vous prévient quand un prix baisse… ») is **left out** until alerts exist (epic 11);
  - the decorative row of spines of the kept books (colour from each book's generated cover);
  - the grid (desktop) or list (mobile) of kept copies, each opening its page; a sold-out copy is dimmed with « Plus en stock » and still opens its page (06-03's sold-out state shows the other shops);
  - each item can be removed from the shelf;
  - the tabs « Mes demandes » (epic 11) and « Libraires suivis » (Phase 2) are not shown;
  - empty shelf → the empty state of board Etats: « Votre étagère est vide », with « Chercher un livre » → `/search`, filling the page's height.

## Acceptance Criteria

- [x] Given a signed-in reader, when `PUT /v1/shelf/<listing>` is called twice, then one row exists and `GET /v1/shelf` lists that copy once, with its shop, price and `inStock`.
- [x] Given reader A's kept copy, when reader B calls `GET /v1/shelf` or `DELETE /v1/shelf/<that listing>`, then B never sees A's copy and A's row is unchanged.
- [x] Given no session, when any `/v1/shelf` route is called, then it answers 401; given a body or query naming a `userId`, then it is refused by the pipe and never used.
- [x] Given an unknown listing id, when kept, then 404 `LISTING_NOT_FOUND`; given 500 kept copies, when one more is kept, then 409 `SHELF_FULL`.
- [x] Given a signed-out visitor on a copy's page, when the heart is tapped, then the sign-in modal opens and, after sign-in, they are back on the same copy's page with the heart off.
- [x] Given a signed-in reader on a copy's page, when the heart is tapped, then it turns on at once, the copy appears on `/shelf` after a reload, and a refused request turns it back off with an error toast.
- [x] Given `/shelf` with 3 kept copies, one sold out, at 390 px and 1440 px, when rendered, then it matches boards Favoris and Favoris-mobile without the alerts sentence or the other tabs, and the sold-out copy is dimmed with « Plus en stock ».
- [x] Given an empty shelf, when `/shelf` renders, then the empty state fills the page with « Chercher un livre ».

## Edge Cases

- The copy is deleted by its shop (epic 04) → its row disappears with it (cascade).
- Two tabs toggling the same heart → the last write wins; the API stays idempotent.
- The reader deletes their account (02-06 anonymises it, so no cascade fires): their kept copies are removed in the deletion's own transaction, through the hook `shelf` registers in `identity/public`'s `AccountDeletionHooks` (identity never imports `shelf`).

## UX

Boards: Favoris, Favoris-mobile, Livre and Livre-mobile (the heart), Etats (empty state), Toasts (error).

## Out of Scope

- Price-drop and back-in-stock alerts (epic 11).
- Book requests (« Mes demandes », epic 11), followed bookshops (Phase 2).
- A heart on the search and home cards (a later idea; the page is where the reader decides).
