# Story 04-06 — Mes livres

## User Value

A seller sees every copy they put online and where each stands — draft, waiting for the team, online, withdrawn, refused and why — and keeps them right: fixes a price or a photo, withdraws a copy sold in the shop, puts it back. The price hint tells them what other shops ask for the same edition.

**Must land first:** stories 04-03 (photos) and 04-05 (refused references and their reason), and through them 04-01, 04-02, 04-04, on the epic branch.

## Requirements

- `/seller/books` (*décidé par l'humain le 02/12*: « Mes livres » lives here), linked from `/seller` and from the form's breadcrumb « Mes livres · nouveau livre ». **Its layout follows boards Vendeur-stock and Vendeur-stock-mobile** (*décidé par l'humain le 05/12*: one « Mes livres » page; epic 05 adds its stock tools to this page and `/seller/stock` will redirect here). This story builds the page head « Mes livres » with « Ajouter un livre », the chip row, the table `.srow` (spine or main photo, title in serif with its note line, « État », « Prix », « Stock » as a plain number) and the layout `lay2` with its right column left empty for epic 05. Every listing of the caller's shop, unpaged, newest first: main photo or generated cover, title, edition label, condition, price, quantity, and a status:
  - « Brouillon » (`DRAFT`);
  - « En attente de vérification » (`PUBLISHED`, edition pending);
  - « En ligne » (`PUBLISHED`, public);
  - « Épuisé » (`PUBLISHED`, quantity 0 — reached in epic 05);
  - « Retiré » (`WITHDRAWN`);
  - « Fiche refusée » with the admin's reason (`DRAFT` on a refused edition).
  Filter chips: « Tout · N », « Occasion · N », « Brouillons · N » from the board, then « En attente · N », « Retirés · N », « Fiches refusées · N » (shown only when N > 0); the filter is in the URL (`?filtre=`). Epic 05 (story 05-04) inserts « Stock bas », « Épuisés », « Réservés » after « Tout ». Empty state with « Ajouter un livre ».
- Edit (`PATCH /v1/seller/listings/{id}`, own shop only): condition, price, defects, `sellerRef`, photos (04-03's uploads), and for a draft the edition (pick another existing one; proposing one from here is out of scope, *décidé par l'humain le 05/12*). Same rules as at creation; **quantity is not editable** (epic 05, *décidé par l'humain le 02/12*). A change to a published copy is live at once.
- **Withdraw / republish** (*décidé par l'humain le 02/12*: DRAFT → PUBLISHED ⇄ WITHDRAWN): « Retirer » makes it `WITHDRAWN` (out of every reader answer); « Remettre en ligne » makes it `PUBLISHED` again under the publish rules (photo for a used copy; waits if its edition is pending; refused edition → 409).
- Delete a draft that was never published; a published or withdrawn listing cannot be deleted (shelf items and, later, orders refer to it). Exception (*décidé par l'humain le 05/12*): a draft or withdrawn copy of a **refused** reference can be deleted even if it was published once (readers never saw it); the seller then proposes the book again through « Ajouter un livre », and the refused row and the edit view say so and offer « Supprimer ».
- A withdrawn copy on a reader's shelf stays there, greyed, with « Plus disponible » and no link to buy (*décidé par l'humain le 02/12*).
- **Price hint** (*décidé par l'humain le 02/12*): on the form (04-02) and in the edit view, « Autres "<condition>" : <min> – <max> F », the range of published, in-stock copies of **the same edition and condition** in **3 or more other approved shops**; hidden below 3 shops. `GET /v1/seller/editions/{id}/price-range?condition=`.

## Acceptance Criteria

- [x] Given a seller with one listing in each status, when they open `/seller/books` at 390 px and 1440 px, then the page follows boards Vendeur-stock and Vendeur-stock-mobile (head, chips, table), each row shows its status as listed, the refused one with the admin's reason, and the chips filter them.
- [x] Given another shop's listing id, when the seller patches, withdraws, republishes or deletes it, then 404 and nothing changes.
- [x] Given a published copy at 2 500 F, when the seller sets 3 000 F, then the reader search shows 3 000 F; given 99 F or a quantity in the body, then 400.
- [x] Given a published copy, when the seller withdraws it, then it is in no reader search, home, book page or shop count, and on a reader's shelf it shows « Plus disponible » without a buy link; when republished, then it is back.
- [x] Given a withdrawn used copy whose photos were all removed, when republished, then 400 `PHOTO_REQUIRED`; given a draft on a refused edition, when published, then 409 until the seller picks another edition.
- [x] Given a draft never published, when deleted, then it is gone; given a withdrawn listing, when deleted, then 409 `LISTING_NOT_DELETABLE`.
- [x] Given copies of the same edition in « Bon état » at 2 000, 2 800 and 3 500 F in three other approved shops, when the seller picks that edition and « Bon état », then « Autres "bon état" : 2 000 – 3 500 F » shows; given only two such shops, or copies in the seller's own shop, then no hint counts them.
- [x] Given a reader or a seller of an unapproved shop, when they call these routes, then 403; signed out, 401.

## Edge Cases

- A listing whose shop's approval is withdrawn later (epic 10): the page still lists it for the owner; readers see nothing.
- The price hint never reveals a single competitor's price (3 shops minimum, distinct shops, not copies).
- Editing photos of a published copy: the main photo changes the reader's card at once; removed assets are destroyed (04-03).
- From 04-02 review: a `WITHDRAWN` copy passes the shelf's `status <> 'DRAFT'` (`catalog/in-stock-copies.ts` `copiesWithStock`, `catalog-copies.service.ts` `isReachable`), so a reader can still newly keep it (`PUT /v1/shelf/<id>`) and its shop, district and price stay readable there. Q15 only covers a copy already kept (« plus disponible »). 04-06 brings the first `WITHDRAWN` writer: decide whether a new keep of a withdrawn copy is refused (404 like a draft) or intended, with the human if unsure, and test it.

## UX

Boards `Vendeur-stock` and `Vendeur-stock-mobile` for the page (*décidé par l'humain le 05/12*): head, chips, table columns and their hiding under 1100 px and 700 px, copy word for word. Not rendered here, they are epic 05's: the eyebrow totals and shelf view (05-05), the stepper and « Corriger un stock » panel (05-01), « Derniers mouvements » (05-03), the « Réservé » column (05-02), the stock chips and row notes « Stock bas » / « Épuisé » (05-04). « Scanner » is Phase 2 (not rendered). A row opens its edit view (the form of 04-02 in edit mode); status words from this spec; « Retirer » confirmed with an AlertOverlay; both widths. Board Vendeur-ajout for the hint's place under the price.

## Out of Scope

Stock changes and the stepper, movements, holds and « Réservé », thresholds, the stock chips and notes, the shelf view and totals, the `/seller/stock` redirect (epic 05, on this same page); bulk actions; suspension by an admin (epic 10); proposing a new reference (04-04) from a draft's edit view (*décidé par l'humain le 05/12*: the seller deletes the refused copy and proposes the book through « Ajouter un livre »).
