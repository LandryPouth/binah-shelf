# Story 05-06 — Résumé de stock par livre pour la recherche sans mots

## User Value

A reader who browses without typing (« Romans », a city sorted by price, « Occasion » in Douala) gets the same one-card-per-book answer as today, as fast as before story 04-10 grouped the copies per book. The owner decided on 06/12/2026 (story 04-10, tasks.md Decisions) that the 150 ms p95 for those searches was temporary, until a per-book stock summary kept by the stock writes replaced the grouping. *(user-stated: Trello card of story 05-06; repo-observed: `apps/api/test/search.e2e-spec.ts` `NO_WORDS_BUDGET_MS = 150`, `epics/epic-04-catalogue/story-04-10-one-card-per-book/tasks.md` « Décidé par le propriétaire le 06/12/2026 »)*

**Must have landed (both have):** story 05-02 (`Listing.reservedQuantity`, available = on hand − held) and story 04-10 (one card per book: `shopsCount`, `minPriceXaf`, the cheapest copy's photo, book-counted facets).

## Requirements

- A per-book stock summary that the database keeps, in the transaction of every write that changes what it holds. It holds, for each book with at least one public copy in stock (published, available stock above 0, approved shop): the number of shops, the lowest and highest price, the newest copy's publication, the conditions and cities present, and the cover copy (the cheapest, then the oldest, then by id, the same choice as 04-10's `cover`). It holds the same per (book, shop, condition), with the shop's city, so city and condition filters and the shop facet are answered from it too.
- The full search (`GET /v1/search`, `SearchService.search`) reads the summary instead of grouping every copy when the search has **no words and no price or shop filter** (rayon, language, city, condition and the four sorts allowed). Every other search (words, an ISBN, a price range, a shop) keeps today's per-copy path. The live search (`suggest`) and a shop's copies (`copies`) are unchanged.
- The answer is the same, field for field, on both paths: items (cards, their order), `total`, `shops`, `next` cursor (format and keys unchanged), and every facet (rayons, conditions, languages, cities, stores, `storesTotal`, price range), each counted in books as 04-10 defined. No API contract change: `apps/api/openapi.json` and the generated client stay byte-identical.
- Writers the summary follows, each in its own transaction: a stock correction (05-01), an opening balance (04-02/05-01), a hold that takes the last available copy, its release, its expiry (by the next touch or the sweep) and a sale (05-02); a copy created, published, withdrawn, deleted, or edited in price, condition, publication date or book (04-02, 04-06, 04-07); a shop approved, refused, sent back for changes, or moved to another city (03-01, 03-04, 06-02). A write that changes nothing the summary holds (a threshold, a description, a photo, a hold that leaves stock available) does not touch it.
- A migration creates the summary, fills it from the current data (backfill) and installs what keeps it current. A rollback file removes all of it; the code revert puts the search back on the grouping.
- The p95 test of story 06-02 has one budget again: 100 ms, with words and without.

## Acceptance Criteria

- [x] Given 20 000 books in CI, when the 06-02 p95 test runs, then every no-word search it measures (a rayon alone, a rayon by newest, a city by price down, and the new « occasion in a city » case) has its p95 under 100 ms, and the searches with words and the live search stay under 100 ms.
- [x] Given a correction, a hold that takes a book's last available copy, its release or expiry, or a sale, when stock changes, then the book's summary equals its recomputation from `Listing` inside that same transaction (read before commit), and a rolled-back write leaves it as it was.
- [x] The 150 ms budget is removed from the test: one budget of 100 ms (`NO_WORDS_BUDGET_MS` gone).
- [x] Given a copy created, published, withdrawn, deleted, repriced, re-conditioned or moved to another book, or its shop approved, refused, sent back or moved to another city, when the write commits, then the summaries of every book concerned equal their recomputation.
- [x] Given the same catalogue, when a no-word search filtered by any of rayon, language, city and condition runs in each of the four sorts, by page number and by cursor, then the summary path answers exactly what the per-copy path answers (items, total, shops, next, facets).
- [x] Given a database with copies in every state, when the migration runs, then the summary equals the recomputation; when the rollback file runs, then the summary and what keeps it are gone and the migration applies again.
- [x] Given 20 parallel holds on a last copy, then one wins and the summary is right after; given two carts holding the last copies of different listings of the same two books in opposite order, in parallel, then no hold fails with a 500 or a deadlock and both books' summaries are right.

## Edge Cases

- **Correctness under concurrency:** two transactions changing copies of the same book in different shops must not leave a summary computed from a snapshot that missed the other's write (lost update). The refresh serialises per book before it recomputes.
- **A shop not approved:** its copies are in no summary row; approving it adds them, refusing or sending it back removes them, in that transaction.
- **A book with no copy in stock:** no summary row (never a card at zero, as 04-10).
- **A copy moved to another book (04-07 edit):** both the book it left and the book it joined are refreshed; a book deleted as an orphan takes its summary rows with it.
- **A full hold of the last copy, then its expiry:** the book leaves the no-word search, then comes back, each in its own transaction.
- **Ties:** the cover copy, the « dès » price and every order keep 04-10's tie-breaks (price, then publication, then id), so both paths agree to the copy.
- **A fresh database (CI's first test file, no statistics):** the summary path must not fall into a nested-loop plan (04-10's CI incident); the same `MATERIALIZED` precautions apply.
- **Restricted `search_path`** (pg_restore, maintenance): the summary's functions name their schema, as `binah_book_search_text` does.
- **Security:** no new input; every value stays a bound parameter; nothing outside the database writes the summary.

## UX Notes

None: no screen changes. The reader sees the same cards and facets, sooner.

## Out of Scope

- Searches with words, an ISBN, a price range or a shop filter (they keep the per-copy path and their budget); the live search; a shop's copies; the home page and the book page.
- Any change of what a card, a facet or a cursor says.
- A per-book summary for the seller's pages (05-04's counts and 05-05's totals read `Listing` per shop).
