# Story 04-09 — La fiche livre montre chaque boutique qui l'a

## User Value

A customer who opens a book sees, on one page with the same layout for every book, every shop that has it in stock. Each offer shows that shop's own photos, condition, description and price. They pick the copy they want without hopping from shop to shop (*décidé par le propriétaire le 05/12/2026*: customers just want to find the book).

**Must land first:** nothing of 04-07 or 04-08 (a root of its own). It reads `rayon` and `language` as nullable when 04-07 has landed; if this story lands first, 04-07 makes its reads null-safe.

## Requirements

- **Rule P5 replaced** (*décidé par le propriétaire le 05/12/2026*). Rewrite the P5 row of `docs/product/business-rules.md` and the matching line of `RULES.md`: « La fiche livre liste toutes les offres en stock du livre, chacune avec sa boutique, ses photos, son état, sa description et son prix ; une carte de livre = un livre ». The comparator ban goes. « One shop per cart and per order » (`RULES.md`) is unchanged.
- **Boards first.** Rewrite `Livre`, `Livre-mobile` and `Livre-exemplaire-mobile` (repo, then the online canvas) to this layout and show them to the owner in Chrome before coding the web. « Si celui-ci part… », « D'autres boutiques l'ont » and « Cet exemplaire est épuisé » go.
- `GET /v1/books/{slug}` answers:
  - the work: title, author, rayon (nullable), language (nullable), summary;
  - the edition's details as flat fields (`isbn`, `publisher`, `publishedYear`, `format`, `pages`): when every offer is of one edition (or there is no offer and the work has one edition), that edition's values; otherwise all null and each offer carries its own label (*décision 05/12/2026, see Decisions*);
  - `offers`: every public copy in stock (published, quantity > 0, approved shop), cheapest first, then oldest. Each has `listingId`, shop (slug, name, district, city), price, condition, quantity, photos (in order, `allowedPhotoUrl`; the first is the main one), the shop's description, and its edition label when the offers are of more than one edition;
  - `shopsCount` and `minPriceXaf` over `offers`;
  - `sameRayon` unchanged (04-10 reshapes its cards);
  - gone: `listing`, `lastCopy`, `otherShopsCount`, `otherCopies`, `sameShopCopy`.
  `?listing=<id>` stays a valid address (shelf, store page, home and old links). When that copy is among `offers`, the page scrolls to it and marks it; otherwise it is ignored. The address is no longer rewritten.
- `/books/[slug]`, same layout for every book (boards approved by the owner on 05/12/2026: two columns on a computer, the cover and the edition's details on the left, sticky; the header photo is the cheapest offer's main photo, the generated cover when it has none, as 04-10's card): header (title in serif, author, genre and language tags when set; « <N> boutiques · dès <prix> F », or « 1 boutique · <prix> F »), the work's details list (rows only for values that exist), « Résumé » when set, then **« Où l'acheter »**: one row per offer (not a card, per `docs/design/ui-rules.md`): main photo, shop and district, condition with « Ce que veut dire « <état> » » on tap, the shop's description (clamped to 3 lines and opened on tap), price, « <n> en stock » / « Dernier exemplaire », its photos opening the 04-03 viewer, and the heart (06-06) for that copy. No offer: « Plus aucune boutique ne l'a pour l'instant. ». Then « Du même rayon ».
- Mobile: the same rows. A row's « L'exemplaire » drawer (board Livre-exemplaire-mobile) holds its photos, condition, explanation, description and edition. « Résumé » and « Le livre » (the edition's details) are rows opening a drawer. The `GlassBar` shows « <N> boutiques · dès <prix> F » and scrolls to « Où l'acheter »; the computer has no bar. The marked row carries « Celui que vous avez ouvert ». As in 06-03, there is still no « Ajouter au panier » before epic 07.
- `?listing=` of a withdrawn or sold-out copy: the page shows the book with its in-stock offers and nothing about that copy.

## Acceptance Criteria

- [x] Given a book with copies in stock at three shops (one shop with two copies), when `GET /v1/books/{slug}` is called, then `offers` lists the four copies cheapest first, each with its shop, photos, condition, description and price, `shopsCount` is 3, `minPriceXaf` is the cheapest, and no `lastCopy`, `otherShopsCount`, `otherCopies` or `sameShopCopy` is in the response.
- [x] Given a draft, a withdrawn copy, a copy at 0 and a copy of a pending shop, when the page is requested, then none of them is in `offers`.
- [x] Given a work with two editions among its offers, when requested, then each offer carries its edition label, and the page's details list holds only the work's fields.
- [x] Given `?listing=<id>` of an offer, when the page renders, then that row is scrolled to and marked. Given the id of a withdrawn copy or of another book, then the page renders the book normally.
- [x] Given a book with no copy in stock, when the page renders at 390 px and 1440 px, then « Plus aucune boutique ne l'a pour l'instant. » shows and no offer row does.
- [x] Given the page at 390 px, when an offer's « L'exemplaire » is tapped, then its drawer shows that copy's photos, condition, explanation and description. At 1440 px the same content is in the row.
- [x] Given a reader who keeps one offer (heart), when they open `/shelf`, then that copy is there (06-06 unchanged).
- [x] Given `docs/product/business-rules.md` and `RULES.md`, when read, then P5 states the new rule and no longer forbids showing other shops.

## Edge Cases

- 30 shops have the book → every offer is listed. No paging is needed at pilot scale. Revisit past 50 (assumption).
- Two offers of the same shop → two rows, each with its own condition and price.
- A description with line breaks or a long word → rendered as text, wrapped, never as HTML.
- An offer without a photo (an older « Neuf » copy, 04-07 not retroactive) → the generated cover.
- Unknown slug → the existing 404 page.

## UX

Boards `Livre`, `Livre-mobile`, `Livre-exemplaire-mobile` (rewritten by this story). Rows use `TapRow`, drawers use the shared `Overlay`, the bar uses `GlassBar`. Copy in `fr.json` under the book page's keys. Both widths.

## Out of Scope

- One card per book in search, live search, home and the « Du même rayon » rail (04-10).
- Cart and « Ajouter au panier » (epic 07); delivery modes (epic 07).
- Alerts « Me prévenir » and « Demander ce livre » (epic 11).
