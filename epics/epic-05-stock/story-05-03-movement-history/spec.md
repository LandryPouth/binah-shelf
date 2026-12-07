# Story 05-03 — L'historique des mouvements

## User Value

A bookseller who finds a quantity they did not expect sees what happened, when and by whom: the last movements of the whole shop beside the list, and the full history of one book. This is the trace rule S1 promises, and the one the platform needs to follow a shop's reliability (brief §6.5).

**Must land first:** story 05-01.

## Requirements

- `GET /v1/seller/stock-movements?cursor=` for the caller's approved shop: newest first, 20 per page, an opaque cursor over `(createdAt, id)`.
- `GET /v1/seller/listings/{id}/stock-movements?cursor=` for one book of the shop. Same paging; another shop's id → 404.
- Each line contains:
  - `createdAt`, `listingId` (the web shows the title it already has from « Mes livres »), `type`, `reason?`, `note?`, `delta`, `heldDelta`, `quantityAfter`;
  - `author`: the account's name, « compte supprimé » when the user has `deletedAt` (*décidé par l'humain le 05/12*), or none for the backfill.
- Labels in the web, from `type` and `reason`:
  - corrections: the reason's label, then « : » and the note when there is one (« Abîmé : couverture déchirée »);
  - « Solde d'ouverture » for `OPENING_BALANCE`;
  - `RESERVATION` « réservé · Paiement en cours · libéré après 15 min »;
  - `RESERVATION_RELEASE` « libéré »;
  - `SALE` « vendu ».
  - Hold lines show « réservé » / « libéré » instead of a signed number and do not change the quantity shown (*décidé par l'humain le 05/12*).
- Time format: « 10:42 » for today, « hier », then « 3 déc. ». Shown in Africa/Douala.
- Web, boards Vendeur-stock and Vendeur-stock-mobile:
  - « Derniers mouvements » under « Corriger un stock » in the side panel (desktop), its 5 latest lines and « Voir tout », which opens the full list in the overlay;
  - on mobile, a « Derniers mouvements » link above the list opens it in a Drawer;
  - a book's history opens from its row's title (Dialog on desktop, Drawer on mobile), paged with « Afficher plus ».
- Movements are kept forever: no deletion route, no purge job (*décidé par l'humain le 05/12*).

## Acceptance Criteria

- [x] Given a shop with 25 movements across 3 books, when its owner reads `/v1/seller/stock-movements`, then 20 lines come newest first with a cursor, and the next page holds the 5 others.
- [x] Given one book's id, when its owner reads its movements, then only that book's lines come; given another shop's book id, then 404; given a reader or a pending shop's seller, then 403; signed out, 401.
- [x] Given a movement whose author then deleted their account, when the history is read, then its author reads « compte supprimé » and no name or email of that account appears in the answer.
- [~] Given a −1 « Abîmé » with the note « couverture déchirée », a +4 « Réassort reçu » and a hold of 1 then its release, when « Derniers mouvements » shows, then the lines read « −1 Abîmé : couverture déchirée », « +4 Réassort reçu · <author> », « réservé · Paiement en cours · libéré après 15 min » and « libéré », each with the quantity after, and the hold lines do not change it.
- [x] Given « Mes livres » at 1440 px, when the seller saves a correction, then it appears at the top of « Derniers mouvements » without a reload; at 390 px, the « Derniers mouvements » link opens the list in a drawer.
- [x] Given a book's row, when its title is tapped, then its full history opens (dialog on desktop, drawer on mobile) and « Afficher plus » loads older lines.

## Deferred Criteria

- Criterion 4, hold lines only: « réservé · Paiement en cours · libéré après 15 min » and « libéré » are worded by story 05-02, which lands after this one (coordinator, 07/12/2026: whichever lands second adds the labels it lacks). Here the corrections' lines (« −1 Abîmé : couverture déchirée », « +4 Réassort reçu · <author> ») and their quantity after are proven, and a hold line (delta 0) already shows no number and leaves the quantity after unchanged (`stock-history.test.tsx::reason, note, author and hold lines`). 05-02 adds `stockHistory.types.RESERVATION|RESERVATION_RELEASE|SALE` (`change`, `cause`) to fr.json, no code change.
- `heldDelta` per line (Requirements): not in `StockHistoryLineDto` here, since the column arrives with story 05-02's migration. 05-02 owns adding `heldDelta` to the line (API DTO, OpenAPI, the web line if it shows it) together with the hold labels above.

## Edge Cases

- A book renamed after a movement (since 05/12/2026 there is no admin correction: the shop edits its copy's book fields, which may move the copy to another book, story 04-07): the line shows the current title. The movement stores the listing, not a copy of the title.
- A deleted never-published draft: its lines are gone (05-01's cascade). A shop history never points at a missing book.
- Two movements in the same millisecond: the cursor orders by `(createdAt, id)`, so no line is skipped or repeated.
- Hold lines exist only once 05-02 has landed. This story renders every type of the enum, and its tests insert hold lines directly.

## UX

Board `Vendeur-stock`: the `.mv` lines (time, book and change, cause, quantity after), copy word for word. The book's own history has no board: it reuses the same line in the overlay. Tokens only; both widths.

## Out of Scope

Export, filters on the history, admin view of a shop's movements (epic 10), reliability metrics (later).
