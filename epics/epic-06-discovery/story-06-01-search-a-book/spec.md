# Story 06-01 — Chercher un livre

## User Value

A visitor types a title, an author or an ISBN and sees the copies in stock that match, each one naming its shop, its condition and its price. They open the one they want. This is the epic's walking skeleton: the search field of the bar → the API → Postgres → `/search` → the book page of that copy.

## Requirements

- `GET /v1/search?q=&page=` (catalog module), public, throttled like every route:
  - matches the book reference's title, author and ISBN, **accent- and case-free** (« negre » finds « Le Vieux Nègre et la médaille », « AMAL » finds « Djaïli Amadou Amal »), and tolerates one typo in a word of 5 letters or more (« oyonno » finds « Oyono »);
  - an ISBN matches with or without hyphens and spaces, ISBN-13 only;
  - returns **copies, not books**: one item per listing in stock (`quantity > 0`), with the book (slug, title, author), the shop (slug, name, district), the condition and the price. Rule P5: a card names one shop, never « N boutiques · dès X F »;
  - ranked by relevance (exact title first, then title, author, then fuzzy), ties broken by price then listing id so the order is stable;
  - `total` (copies) and `shops` (distinct shops) for the line « 20 livres · 38 exemplaires dans 9 boutiques »;
  - pages of 24; `q` is trimmed, 1 to 100 characters, refused with `400 INVALID_QUERY` otherwise; an unknown field is refused (global pipe).
- `/search?q=` (server-rendered, shareable address):
  - desktop: the result grid of board Recherche (cover, title, author, price, shop) under « Résultats pour « q » »; mobile: the list of board Recherche-resultats-mobile (cover, title, author · shop, condition, price) with « ← Chercher »;
  - each card links to the copy's book page, `/books/[slug]?listing=<id>` (story 06-03 reads the parameter; until then the page ignores it and still shows a copy of that book);
  - copies without photos show the generated cover of `BookCover` (title, colour derived from the slug), never an image from elsewhere;
  - a copy with the seller's photo (`Listing.photoUrl`, a book on a table with its surroundings) shows that photo with the « Photo de l'exemplaire » tag of the board, so results mix photos and covers (user-stated, 2026-11-29; ISBN scan and online cover lookup come in later versions);
  - « Seuls les livres en stock sont affichés » under the count;
  - the results continue as the reader scrolls (user-stated, 2026-11-29): the first 24 come rendered by the server, each next 24 load before the reader reaches the end; the footer waits until nothing is left to load; a list that needed more than one page ends on a thin rule and « Vous avez vu les N exemplaires »; a page that fails keeps what is shown and offers « Réessayer »; `?page=N` still opens that page (no-JS links);
  - no result: the `EmptyState` of board Etats with the query and a way back, filling the results' place;
  - API down: the `ErrorState` of board Etats, not a crash;
  - `/search` without `q`: the existing « à venir » placeholder stays until story 06-05 builds the idle search page.
- The bar's search field (desktop) and the mobile search icon already submit `q` to `/search` (epic 01): nothing changes in the bars here.
- A development seed with the boards' catalogue: about 20 books (the Oyono, Mongo Beti, Amadou Amal titles of the boards), 8 shops (Page 237, Les Bouquins d'Essos, Kiosque Mokolo, Feuillets, La Petite Bibliothèque, Le Comptoir d'Akwa, Rive du Wouri, L'Escale), new and used copies, some sold out. Idempotent, like today's seed.

## Acceptance Criteria

- [ ] Given the seed, when `GET /v1/search?q=negre` is called, then « Le Vieux Nègre et la médaille » is among the items, and every item has `quantity > 0`.
- [ ] Given a book whose only listing has `quantity = 0`, when its exact title is searched, then it is not in the items.
- [ ] Given two shops with a copy of the same book, when its title is searched, then two items come back, each naming its own shop and price.
- [ ] Given `q=oyonno`, when searched, then the Oyono titles come back; given `q=978-2-490155-00-0` and `q=9782490155000` for a seeded ISBN, then both return that book's copies.
- [ ] Given `q` empty, only spaces, or 101 characters, when searched, then the API answers 400 `INVALID_QUERY` with a French message.
- [ ] Given `/search?q=oyono` at 1440 px and 390 px, when rendered, then the cards match boards Recherche and Recherche-resultats-mobile, and each card opens `/books/<slug>?listing=<id>` of that copy.
- [ ] Given a query with no result, when `/search` renders, then the empty state of board Etats fills the results' place; given the API down, then the error state.
- [ ] Given 1 000 seeded copies on the test database, when a search runs, then the API answers in under 100 ms (p95 of 20 runs in the e2e test).

## Edge Cases

- `q` with SQL or regex characters (`%`, `_`, `'`, `\`) → matched literally, never injected (parameterised query).
- A book with several copies in the same shop (new and used) → two items, same shop, different conditions.
- `page` beyond the last → empty `items`, same `total`.
- Very short `q` (1–2 characters) → prefix match only, no fuzzy match (too many false hits).

## UX

Boards: Recherche (results part: header, count line, grid), Recherche-resultats-mobile, Etats, Etats-mobile. The filters column and chips of board Recherche come in story 06-02; the live dropdown in 06-05.

## Out of Scope

- Filters, sort and the mobile filter drawer (06-02).
- Live results while typing (06-05).
- The idle mobile search page with chips and recent searches (06-05).
- « Demander ce livre » (epic 11).
- Search by publisher or keywords: the reference has no publisher yet (06-02 adds it; it joins the searched fields there).
