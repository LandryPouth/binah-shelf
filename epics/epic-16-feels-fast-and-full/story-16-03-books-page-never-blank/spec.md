# Story 16-03 — « Livres » jamais vide : des rayons et des badges

## User Value

A reader taps « Livres » and lands on books, not on a blank page: shelves that follow what they searched last (« Pour « Mongo Beti » »), then the books readers ask for most, then one shelf per rayon. Each book can carry a small badge, « Très demandé », « Nouveau » or « Dans 3 boutiques », so the reader sees why it is there.

Owner, 13/12: « quand on arrive dans livres, on doit avoir un algo qui en fonction de tes dernières recherches t'affiche déjà des rayons de livres et des livres. Ou en fonction des plus populaires, pas juste une page blanche, et avec des badges. »

## Requirements

### Today *(repo-observed)*

- `/search` with no query renders `SearchIdle` (`apps/web/app/[locale]/(reader)/search/idle.tsx`): « Chercher », the hint, the suggestion chips and « Récentes » (`RecentSearches`, browser storage via `lib/recent-searches.ts`), then nothing.
- The idle page's comment says the board's « Ce qu'on cherche à Yaoundé » was left out because there were no statistics (no invented data).
- The home already builds a cached public shelf (`catalog/home.service.ts`, `pickShelf`, `HOME_MAX_AGE_S` 60 s, statement timeout).

### What the idle page shows, top to bottom

1. « Chercher », the hint, the chips: unchanged.
2. **Your searches** (browser only): for each of the last 3 recent searches that has results, a shelf « Pour « <recherche> » » with its first 6 books (the ordinary `GET /v1/search?q=` request, page 1, size 6) and « Tout voir → » to that search. A search without results gives no shelf. `RecentSearches` (the list with « Effacer ») stays below the chips; « Effacer » also removes these shelves.
3. **« Les plus demandés »**: up to 12 in-stock books, from `GET /v1/discover` (below).
4. **One shelf per rayon** that has in-stock books (`Rayon` order of the chips), up to 6 books each, « Tout voir → » to `/search?rayon=…`.

### `GET /v1/discover` (public, no session)

- Answer: `popular: DiscoverBook[]` (≤ 12) and `rayons: { rayon, books: DiscoverBook[] }[]` (≤ 6 each, only rayons with books), `DiscoverBook` = the existing book card fields plus `badge: 'MUCH_ASKED' | 'NEW' | 'MANY_SHOPS' | null` and `shopsCount`.
- **Popular order**, only books in stock in approved shops:
  1. distinct buyers of orders paid in the last 30 days (`Order` at or past `PAID`, via `OrderItem` → listing → book), descending;
  2. then the number of shops with it in stock (`BookStockSummary`), descending;
  3. then the most recent first public copy;
  4. stable tie-break by slug.
- **Rayon shelves**: books of that rayon in stock, ordered by shops in stock, then most recent arrival, then slug.
- **Badges**, one at most, in this precedence:
  - `MUCH_ASKED`: ≥ 2 distinct buyers in 30 days;
  - `NEW`: first public copy listed within 14 days;
  - `MANY_SHOPS`: in stock at ≥ 2 shops (the label carries the count);
  - else none.
- Cached like the home: `Cache-Control: public, max-age=60`, reused in process for 60 s; one transaction with the home's statement timeout; no personal data in the answer (counts only, never who bought).

### The page's states (ui-never-empty)

- Loading: the shelves' skeleton rows (same heights as the real rows), the chips already usable.
- Failure of `/v1/discover`: the chips and your searches stay; in the shelves' place, the existing `search-error` block with « Réessayer ».
- Few books: a shelf with 1 to 3 books ends with a « Tout voir » tile in the row's rhythm, never empty slots; a rayon with no book has no shelf; « Les plus demandés » with no paid order still fills from shops in stock and arrivals.
- No book in stock at all: an honest empty state (« Aucun livre en vente pour l'instant ») with « Vendre un livre » for sellers; never a fake book.

### Layout

- Phone (390 px): each shelf a horizontal `ScrollArea` (bar at the edge), cards ~140 px wide, the floating search bar unchanged.
- Computer (1440 px): each shelf a row of 6 (popular: two rows of 6), heading left, « Tout voir → » right.
- The book card is the existing `BookCard` (cover first after 15-01) with a `Badge` (shadcn, `packages/ui`) slot over the image's top-left; no new card style (RULES.md: no cards beyond the bento, the book card is the existing component).
- Copy fr/en: « Pour « {query} » » / « For “{query}” », « Les plus demandés » / « Most asked for », rayon names from the existing `rayon` messages, « Tout voir » / « See all », « Très demandé » / « Much asked for », « Nouveau » / « New », « Dans {count} boutiques » / « In {count} shops ».

## Acceptance Criteria

- [ ] Given books A (3 buyers in 30 days), B (1 buyer, 4 shops), C (no buyer, listed 3 days ago, 1 shop) and D (no buyer, 1 shop, listed 40 days ago), all in stock, when `GET /v1/discover` answers, then `popular` is A, B, C, D with badges `MUCH_ASKED`, `MANY_SHOPS`, `NEW`, null; a book sold out or in an unapproved shop is absent; an order not paid does not count.
- [ ] Given those books in rayons ROMANS (A, B) and SCOLAIRE (C), then `rayons` lists ROMANS then SCOLAIRE with those books in the stated order, and no shelf for an empty rayon.
- [ ] Given the answer, then it carries `Cache-Control: public, max-age=60` and no buyer id, name or order id appears anywhere in it (e2e reads the raw body).
- [ ] Given recent searches « mongo beti » (5 results), « xyz » (0) and « poésie » (2), when the idle page renders in the browser, then shelves « Pour « mongo beti » » (5 books) and « Pour « poésie » » (2 books and a « Tout voir » tile) appear before « Les plus demandés », none for « xyz »; « Effacer » removes them (web test, fake API).
- [ ] Given `/v1/discover` pending, then skeleton rows show; given it fails, then the chips stay and « Réessayer » refetches; given no book in stock, then the honest empty state with « Vendre un livre » (web tests).
- [ ] Given a book card with each badge, then the badge text is the fr / en copy above and at most one badge shows (web test).
- [ ] Browser check at 390 px and 1440 px on the dev database, `/fr` and `/en`: the idle page with and without recent searches, the badges, « Tout voir », horizontal scroll on the phone, no horizontal page overflow.

## Edge Cases

- Recent searches blocked (storage disabled): only the server's shelves.
- The same book in « Pour … » and in « Les plus demandés »: allowed (different reasons); within one shelf, never twice.
- A recent search with a rayon filter only: its shelf links back to the same filters.

## UX

- Board `Recherche` / `Recherche-mobile` idle part; the board's « Ce qu'on cherche à Yaoundé » becomes « Les plus demandés », fed by real counts.

## Out of Scope

- Signed-in personal picks, tastes and views (story 11-07).
- Search statistics (« what Yaoundé searches »), which would need storing queries server-side.
