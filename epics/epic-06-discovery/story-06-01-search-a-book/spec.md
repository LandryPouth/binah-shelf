# Story 06-01 — Chercher un livre

## User Value

A visitor types a title, an author or an ISBN and sees the copies in stock that match, each one naming its shop, its condition and its price. They open the one they want. This is the epic's walking skeleton: the search field of the bar → the API → Postgres → `/search` → the book page of that copy.

## Requirements

- `GET /v1/search?q=&page=` (catalog module), public, throttled like every route:
  - matches the book reference's title, author and ISBN, **accent- and case-free** (« negre » finds « Le Vieux Nègre et la médaille », « AMAL » finds « Djaïli Amadou Amal »), and tolerates one typo in a word of 5 letters or more, counted as typed (« oyonno » finds « Oyono »; « oyno », 4 letters, does not);
  - an ISBN matches with or without hyphens and spaces, ISBN-13 only;
  - returns **copies, not books**: one item per listing in stock (`quantity > 0`), with the book (slug, title, author), the shop (slug, name, district), the condition and the price. Rule P5: a card names one shop, never « N boutiques · dès X F »;
  - ranked by relevance (exact title first, then title, author, then fuzzy), ties broken by price then listing id so the order is stable;
  - `total` (copies) and `shops` (distinct shops) for the line « 20 livres · 38 exemplaires dans 9 boutiques »;
  - pages of 24; `q` is trimmed, 1 to 100 characters, refused with `400 INVALID_QUERY` otherwise; an unknown field is refused (global pipe); `page` goes up to 1000;
  - each page gives `next`, a cursor: `after=<next>` returns the copies right after the last one of that page (review round 3), so a copy sold out meanwhile leaves no gap; an `after` that is not one, or with `page`, is `400 INVALID_CURSOR`;
  - a search the database stops at its time limit (2 s) answers `503 SEARCH_TOO_SLOW`, never holds a connection longer.
- `/search?q=` (server-rendered, shareable address):
  - desktop: the result grid of board Recherche (cover, title, author, price, shop) under « Résultats pour « q » »; mobile: the list of board Recherche-resultats-mobile (cover, title, author · shop, condition, price) with « ← Chercher »;
  - each card links to the copy's book page, `/books/[slug]?listing=<id>` (story 06-03 reads the parameter; until then the page ignores it and still shows a copy of that book);
  - copies without photos show the generated cover of `BookCover` (title, colour derived from the slug), never an image from elsewhere;
  - a copy with the seller's photo (`Listing.photoUrl`, a book on a table with its surroundings) shows that photo with the « Photo de l'exemplaire » tag of the board (desktop; a « Photo » chip on the mobile row), so results mix photos and covers (user-stated, 2026-11-29; ISBN scan and online cover lookup come in later versions). « Neuf » marks new copies only, beside the price, never over the cover;
  - `photoUrl` only ever is an uploaded image of the image host (`https://res.cloudinary.com/<cloud>/image/upload/…`, strict characters, no `..`, 512 characters at most) or a dev-seed file (`/seed/listings/<name>.webp`): the database refuses anything else (CHECK), the API shows only the platform's own cloud (`CLOUDINARY_CLOUD_NAME`) and the seed's files only in development, and the picture is loaded without a referrer. Epic 04, which lets sellers set it, validates on write too;
  - « Seuls les livres en stock sont affichés » under the count;
  - the results continue as the reader scrolls (user-stated, 2026-11-29): the first 24 come rendered by the server, each next 24 load before the reader reaches the end, right after the last copy shown; a line « Chargement de la suite… » shows while they load; the footer waits until nothing is left to load, and the last row keeps room above the tab bar meanwhile; each page is announced with the running count (« 24 exemplaires de plus, 72 affichés »); opening a copy and coming back finds the pages already loaded, at the same place; a list that needed more than one page ends on a thin rule and « Vous avez vu les N exemplaires »; a page that fails keeps what is shown and offers « Réessayer », which stays in place (and keeps the focus) while it loads; `?page=N` still opens that page (no-JS « Page suivante » link, never past the API's last page), and a reader without JavaScript keeps the footer;
  - no result: the `EmptyState` of board Etats with the query and a way back, filling the results' place;
  - API down: the `ErrorState` of board Etats, not a crash;
  - `/search` without `q`: the existing « à venir » placeholder stays until story 06-05 builds the idle search page.
- The bar's search field (desktop) and the mobile search icon already submit `q` to `/search` (epic 01). On `/search?q=`, the desktop field keeps the searched words (trimmed, within the same 100 characters), editable; it is empty on every other page (user-stated, 2026-11-29). The mobile bar has no field yet: it arrives with the live search (06-05).
- A development seed with the boards' catalogue: about 20 books (the Oyono, Mongo Beti, Amadou Amal titles of the boards), 8 shops (Page 237, Les Bouquins d'Essos, Kiosque Mokolo, Feuillets, La Petite Bibliothèque, Le Comptoir d'Akwa, Rive du Wouri, L'Escale), new and used copies, some sold out. Idempotent, like today's seed.

## Acceptance Criteria

- [x] Given the seed, when `GET /v1/search?q=negre` is called, then « Le Vieux Nègre et la médaille » is among the items, and every item has `quantity > 0`.
- [x] Given a book whose only listing has `quantity = 0`, when its exact title is searched, then it is not in the items.
- [x] Given two shops with a copy of the same book, when its title is searched, then two items come back, each naming its own shop and price.
- [x] Given `q=oyonno`, when searched, then the Oyono titles come back; given `q=978-2-490155-00-0` and `q=9782490155000` for a seeded ISBN, then both return that book's copies.
- [x] Given `q` empty, only spaces, or 101 characters, when searched, then the API answers 400 `INVALID_QUERY` with a French message.
- [x] Given `/search?q=oyono` at 1440 px and 390 px, when rendered, then the cards match boards Recherche and Recherche-resultats-mobile, and each card opens `/books/<slug>?listing=<id>` of that copy.
- [x] Given a query with no result, when `/search` renders, then the empty state of board Etats fills the results' place; given the API down, then the error state.
- [x] Given 20 000 books with a copy each on the test database, when a search runs (a word of 5+ letters with or without a typo, a 1–2 letter word, a 3–4 letter word), then the search service answers in under 100 ms (p95 of 20 runs per kind of word, timed at the service in the e2e test).
- [x] Given `/search?q=oyono` with copies that have a seller's photo and copies that have none, when rendered, then the photos show with « Photo de l'exemplaire » (desktop) or a « Photo » chip (mobile), the others a generated cover, and « Neuf » appears only on new copies, beside the price, outside the cover.
- [x] Given more than 24 results, when the reader scrolls near the end of the grid, then the next 24 (the copies right after the last one shown) load before the end is reached, « Chargement de la suite… » shows meanwhile, each page is announced with the running count, and the footer stays hidden while more can load; given a copy sold out between two pages, then no other copy is skipped; given a page that fails, then the copies shown stay, « Réessayer » appears, stays in place while it loads, and nothing is asked again until it is pressed; given a copy opened from the list and « Retour », then the pages loaded before and the position come back; given a list read from page 1 that needed more than one page, then it ends on « Vous avez vu les N exemplaires » (N the copies shown), announced politely to screen readers; given no JavaScript, then a `?page=` link leads to the next page and the footer is shown.
- [x] Given `/search?q=oyono`, when the page renders, then the bar's search field shows « oyono »; given any other page, then it is empty.
- [x] Given a listing whose `photoUrl` is not an uploaded image of the image host or a seed file (another host, a `fetch/` URL, a `..`, more than 512 characters), when it is written, then the database refuses it; given another Cloudinary cloud's image, or a seed file outside development, then the API does not show it.
- [x] Given `/search?q=oyono` scrolled to the end of its results, at 1440 px and 390 px, then the footer has no « Haut de page » of its own and fills the whole screen, the floating « Haut de page » pill stays visible over the footer without covering its links or its last line (on a phone it goes down into the tab bar's place only once the footer's last line is on screen, and back up when the tab bar returns), and pressing it goes back to the top with the focus on the heading.
- [x] Given a phone (390 px), then the tab bar is a round floating pill (16 px off the edges, 420 px at most) of near-opaque glass with a clean light edge, the current tab's signet hangs from its top edge above the icon on every tab, first and last included; at 1440 px it is hidden. Every glass surface of the app is near-opaque (85 % or more), blurred, prefixed for iOS Safari, with fallbacks (user-stated, 2026-11-30).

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
