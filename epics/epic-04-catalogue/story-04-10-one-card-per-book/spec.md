# Story 04-10 — Une carte par livre dans la recherche

## User Value

A customer searching « Ville cruelle » sees the book once — « 3 boutiques · dès 2 500 F » — not three near-identical cards. One tap opens the book page with every shop's offer (04-09). (*Décidé par le propriétaire le 05/12/2026*: search shows one card per book.)

**Must land first:** story 04-09 (the book page lists every offer: a card now opens the book, not one copy).

## Requirements

- **Boards first.** Rewrite the result card of boards `Recherche`, `Recherche-mobile`, `Recherche-resultats-mobile`, `Recherche-live`, `Recherche-live-mobile`, `Recherche-isbn*` and the « Cette semaine » / arrivals tiles of `Main` and `Accueil-mobile` (repo, then the online canvas). Show them to the owner in Chrome before coding the web.
- `GET /v1/search` returns **one item per work**: slug, title, author, a photo, `shopsCount`, `minPriceXaf`. All are computed over the copies that match the words **and every active filter** (condition, price, city, shop, rayon, language).
  - photo: the main photo of the cheapest matching copy (then the oldest), through `allowedPhotoUrl`; none → the web draws the generated cover;
  - `total` counts books. `shops` stays. The facets count **books** per value, each with the other families' filters applied, as in 06-02. The price range stays over copies;
  - sorts: relevance (rank, closeness, then `minPriceXaf`), price up or down by `minPriceXaf`, newest by the newest matching copy's publication. The cursor (`after`) and page numbers work per book, and the order is total (work id last);
  - an ISBN search returns the work's one card. Its counts cover every edition's copies, and the « Autres éditions de ce livre » split of 04-01 goes from the results (the book page labels each offer's edition);
  - the 06-02 p95 budget (100 ms on 20 000 books, CI) holds for search and suggest.
- `GET /v1/search/suggest`: its items are books, the same shape. Authors unchanged.
- Home (`GET /v1/home`): the arrivals and the example item become book cards of the same shape (each book once, its newest copy dating it). The book page's « Du même rayon » rail (04-09) uses the same card (Assumption A4).
- Web: one card component for a book (`BookCard`): cover or photo, title, author, « 3 boutiques · dès 2 500 F » or « 1 boutique · 2 500 F ». It links to `/books/{slug}` with no `listing`. It is used by the results, the live search dropdown and drawer, the home rails and « Du même rayon ». The header line « <N> livres » counts books.
- Unchanged (they are one shop's copies by nature): the store page `/stores/[slug]` and the shelf `/shelf` keep `ListingCard`, one per copy, opening `/books/{slug}?listing=<id>`.

## Acceptance Criteria

- [ ] Given « Ville cruelle » in stock at three shops (2 500, 3 000 and 4 000 F) and another book matching the words, when `GET /v1/search?q=ville cruelle` is called, then « Ville cruelle » is one item with `shopsCount` 3 and `minPriceXaf` 2500, and `total` counts books.
- [ ] Given the filter `condition=NEW`, and only the 4 000 F copy new, when searched, then the item reads `shopsCount` 1, `minPriceXaf` 4000, and the condition facet counts books.
- [ ] Given 45 matching books over 120 copies, when the pages are read by number and by cursor, in every sort, then each book appears exactly once and the order is stable.
- [ ] Given an ISBN search for one edition of a work with two editions in stock, when searched, then the work is one item whose counts include both editions' copies.
- [ ] Given the live search for « ville », when the dropdown opens, then each book shows once with its « N boutiques · dès X F ».
- [ ] Given the home page, when it renders, then each book in the arrivals shows once, as a book card.
- [ ] Given a result card at 390 px and 1440 px, when tapped, then `/books/{slug}` opens with no `listing` in the address and lists every offer (04-09).
- [ ] Given the store page and the shelf, when they render, then they still show one card per copy, each opening its own offer.
- [ ] Given CI, when the 06-02 p95 test runs on 20 000 books, then search and suggest stay under their budgets.

## Edge Cases

- A book whose only matching copy is filtered out by the city → the book is not in the results (no zero-count card).
- One shop with two copies of the book → `shopsCount` 1, `minPriceXaf` its cheaper copy.
- Equal `minPriceXaf` between books → relevance, then the work id. The order stays total.
- A book whose cheapest copy has no photo while another copy has one → the cheapest copy's cover, which keeps the price and the picture consistent (assumption, cheap to change).

## UX

Boards listed above, rewritten by this story. The card is the existing result tile's shape with its price line replaced by « N boutiques · dès X F ». It is not a new visual card, per `ui-rules.md`. Copy in `fr.json` with plural rules (`{count, plural, one {# boutique} other {# boutiques}}`). Both widths.

## Assumptions

- Assumption (unconfirmed): A4 — « one card per book » applies to **every** place a customer browses books (search, live search, home rails, the book page's « Du même rayon »), but not to a shop's own page or to the shelf, which stay one card per copy. An ISBN search also shows the book once. Question: is that the scope the owner wants? Recommended: yes. The same book should never appear twice in a list a customer browses, while a shop page and a kept copy name one shop by nature.

## Out of Scope

- The book page (04-09). The selling form (04-07). The desk (04-08).
- Ranking by shop quality, distance or rating (epic 11 or later).
