# Story 06-03 — L'exemplaire d'une boutique

## User Value

The reader opens a card and sees that shop's copy, and only it: its price, its condition and what the condition means, its stock, the book's details. No comparator pushes them elsewhere. Other shops appear only when this one is about to run out or has run out (rule P5).

## Requirements

- `GET /v1/books/{slug}?listing=<id>` (catalog module, public). The server decides what the page may show, never the web:
  - `listing`: the requested copy when it belongs to this book; without `listing`, or with an id that is unknown or belongs to another book, the default copy (in stock, lowest price, then oldest; else the most recently sold-out one). The response says which (`listing.id`);
  - the book reference: title, author, ISBN, rayon, language, publisher, year, format, pages, summary (fields of 06-02);
  - quantities are the shop's, its copies of the book added up (see Decisions);
  - `lastCopy: true` when the copy's quantity is 1 and its shop has no other copy in stock, with `otherShopsCount`: the number of **other** shops that have this book in stock;
  - when the copy is sold out and its shop has another copy in stock: `sameShopCopy` (that copy) and no other shop;
  - when the shop has none left: `otherCopies`, the in-stock copies of this book in other shops (shop, district, city, condition, price, listing id), cheapest first, at most 5;
  - otherwise (quantity ≥ 2): **no** other shop, count or copy in the response at all;
  - `sameRayon`: up to 8 in-stock copies of other books of the same rayon, one per book, each naming its shop (rule P5: a card is one shop's copy, never « dès X F »).
- `/books/[slug]?listing=<id>` from boards Livre (desktop) and Livre-mobile:
  - breadcrumb « shop / rayon / title » (desktop); the copy's cover: the generated `BookCover` until shops publish photos (epics 03–04), with the board's line « Photos publiées par … » shown only when photos exist;
  - title (serif), author, the rayon and language tags; price, condition, stock line (« 3 en stock », « Dernier exemplaire »); « Vendu par <shop> · <district>, <city> »;
  - « Ce que veut dire « <condition> » », with one explanation per condition, from the board for « Neuf » and « Très bon état », the others written in the same voice from the brief §5.4;
  - the details list (Éditeur, Année, Format, Pages, Langue, ISBN): a row appears only when its value exists;
  - last copy: the discreet block « Si celui-ci part, N autres boutiques l'ont » under the price (only when N ≥ 1);
  - sold out: « <shop> n'en a plus. », the purchase disabled, then « D'autres boutiques l'ont » with the other copies as rows that open their own page; none left anywhere → the empty state « Plus aucune boutique ne l'a pour l'instant. »;
  - « Du même rayon » rail of `sameRayon`, hidden when empty;
  - mobile: the `TapRow`s « L'exemplaire » (drawer of board Livre-exemplaire-mobile: condition, explanation, details), « La boutique » (drawer: name, district, city, « Voir la vitrine » → `/stores/[slug]`), « Résumé » (drawer) — the « Recevoir » row and its drawer come with delivery modes in epic 07;
  - the sentence « Payé sur Binah Shelf, versé à la boutique seulement quand vous donnez le code de remise. » stays (it describes rules A4 and R2).
- The address is canonical: the page always renders with the `listing` the API chose (`router.replace` or a server redirect when it differs).
- Not shown, for lack of data (vault rule *ui-no-fake-data*): « Boutique vérifiée », the shop's rating and opening hours (epic 03), the delivery delay and modes (epic 07), « 94 % pour vous » (epic 11), the defects note and photo count (epic 04).

Decision (confirmed by the human on 01/12/2026): before the cart exists (epic 07), the bottom `GlassBar` shows the price and the shop, and **no** « Ajouter au panier » button (no button that does nothing); epic 07 adds it.

Decision (confirmed by the human on 01/12/2026): « Me prévenir s'il revient » (sold out) and « Demander ce livre » (none left) are hidden until epic 11, which builds alerts and requests; a sold-out copy shows only other shops' copies.

## Decisions

- **Rule P5 is read per shop, not per copy** (review round 1, 01/12/2026; RULES.md and business-rules.md P5: « autres boutiques seulement si c'est le dernier exemplaire ou s'il n'y en a plus », the brief's « dernier exemplaire chez cette boutique », « si cette boutique n'en a plus »). The shop's copies of the book are added up: `lastCopy` only when they total 1; other shops' copies only when they total 0. A copy sold out while its shop has another in stock names no other shop: the page says « Cet exemplaire est épuisé. » and links to that shop's copy in stock (its cheapest, `sameShopCopy`). Without `listing`, the default copy is already one in stock.

## Acceptance Criteria

- [x] Given a copy with quantity 3 and two other shops with the same book in stock, when `GET /v1/books/{slug}?listing=<id>` is called, then the response has that copy and no other shop, count or copy.
- [x] Given a copy with quantity 1 and two other shops with the book in stock, when requested, then `lastCopy` is true, `otherShopsCount` is 2, and no other copy is listed.
- [x] Given a sold-out copy and three in-stock copies elsewhere, when requested, then `otherCopies` lists the three, cheapest first, each with its own listing id, and none from the same shop.
- [x] Given no `listing`, or a listing id of another book, when requested, then the default copy (in stock, cheapest) comes back and the web page's address names it.
- [x] Given the page of a last copy at 390 px and 1440 px, when rendered, then « Si celui-ci part, 2 autres boutiques l'ont » appears under the price; given a copy with stock 3, it does not.
- [x] Given a sold-out copy, when the page renders, then the purchase is disabled and « D'autres boutiques l'ont » lists the other copies, each opening its own page; with none left anywhere, the empty state shows.
- [x] Given the page at 390 px, when « L'exemplaire », « La boutique » or « Résumé » is tapped, then its content opens in a bottom drawer; at 1440 px the same content is on the page.
- [x] Given a book without publisher or pages, when rendered, then those rows are absent and no « [nombre] »-like placeholder appears.

## Edge Cases

- The copy goes out of stock between the search and the page → the sold-out state, not an error.
- A shop with two copies of the same book (new and used) → the other copy of the same shop is not an « other shop » in `otherShopsCount` or `otherCopies`.
- `listing` not a UUID → treated as absent (default copy), no 400 on a public page.
- Unknown book slug → the existing 404 page.

## UX

Boards: Livre, Livre-mobile, Livre-exemplaire-mobile, Etats (empty state). The drawers use the shared `Overlay`; the rows `TapRow`; the bar `GlassBar`; the rail `Rail`.

## Out of Scope

- The heart and the shelf (06-06).
- Cart, delivery modes, « Recevoir » (epic 07).
- Photos, defects, « Boutique vérifiée » (epics 03–04).
- Alerts and requests (epic 11).
