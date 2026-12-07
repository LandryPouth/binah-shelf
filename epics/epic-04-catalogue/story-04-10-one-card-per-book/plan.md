# Plan — Story 04-10

## Implementation Context

Likely files:
- API: `apps/api/src/catalog/{search.service,search.dto,search-query,search.controller,home.service,home.dto,book-page,in-stock-copies}.ts` (grouping by work over the matching copies; the cursor encodes the book's sort key and id), `catalog/search-query.spec.ts`, `catalog/search-filters.spec.ts`;
- web: `apps/web/components/catalog/{listing-card,search-listings,edition-label}.tsx` (a new `book-card.tsx`; `ListingCard` kept for the store page and the shelf), `apps/web/components/search/{search-suggestions,use-live-search,search-dock}.tsx`, `apps/web/components/home/arrivals.tsx`, `apps/web/app/(reader)/search/page.tsx`, `apps/web/app/(reader)/books/[slug]/page.tsx` (the « Du même rayon » rail), `apps/web/lib/{search,home}.ts`, `messages/fr.json`;
- tests: `apps/api/test/search.e2e-spec.ts` (grouping, filters, cursor, ISBN, p95), `apps/api/test/home.e2e-spec.ts`, `apps/web/__tests__/{search-listings,search-page,live-search,home}.test.tsx`;
- generated: `apps/api/openapi.json`, `packages/openapi-client/src/schema.ts`;
- boards: `docs/design/maquette/Recherche*.dc.html`, `Main.dc.html`, `Accueil-mobile.dc.html` (and the online canvas).

Search anchors: `SearchItemDto`, `pageItems`, `pageOrder`, `editionRank`, `byEdition`, `encodeCursor`, `facetCtes`, `count(*) FILTER`, `one per book`, `rule P5: a result names one shop`.

Execution mode: `STANDARD`. A read-side query and its cards are reshaped, with no migration, auth or money, but the query sits on the search's p95 budget and cursor correctness. Both are named in validation. Scout pre-step: `no`.

Avoid: the book page's offers (04-09); the public-copy rule in `in-stock-copies.ts` (04-08, 05-02); the store page and shelf cards.

Validation focus: each book once across pages and cursors in every sort; counts and « dès » follow the filters; facets count books; p95 on the CI fixture (search and suggest); `allowedPhotoUrl` on the chosen photo.

## Decisions

- **Décidé par le propriétaire le 05/12/2026:** search shows one card per book, « 3 boutiques · dès 2 500 F ».
- Counts and « dès » follow the active filters. Reason: a reader who filtered « Neuf » must see the new copies' price, not a used one's.
- The card's photo is the cheapest matching copy's main photo. Reason: the picture and the price shown are the same copy's.
- **A4, décidé par le propriétaire le 05/12/2026:** one card per book in search, live search, home and the book page's « Du même rayon »; an ISBN search shows the book once; the shop page and the shelf stay one card per copy (they are about one shop's copies).
- The ISBN search's « Autres éditions » split leaves the results; the book page labels each offer's edition (04-09).

## Test Plan

- TDD e2e criteria 1–4 and 9 on the API (including a cursor walk in every sort); Vitest for the card and the live search; `cdt` at 390 and 1440 px (results, live search on desktop, drawer on mobile, home).

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | one item per book, counts | `apps/api/test/search.e2e-spec.ts::one item per book with its shops and lowest price` |
| 2 | filters drive counts, facets count books | `apps/api/test/search.e2e-spec.ts::filters narrow the offers a card counts` |
| 3 | pages and cursors | `apps/api/test/search.e2e-spec.ts::every book once across pages and cursors in every sort` |
| 4 | ISBN | `apps/api/test/search.e2e-spec.ts::an ISBN search shows the work once` |
| 5 | live search | `apps/web/__tests__/live-search.test.tsx::one row per book`; `cdt` |
| 6 | home | `apps/api/test/home.e2e-spec.ts::arrivals are books`; `apps/web/__tests__/home.test.tsx` |
| 7 | card opens the book | `apps/web/__tests__/search-listings.test.tsx::a card links to the book without listing`; `cdt` |
| 8 | store page and shelf unchanged | `apps/api/test/stores.e2e-spec.ts`, `apps/api/test/shelf.e2e-spec.ts` (green) |
| 9 | p95 | `apps/api/test/search.e2e-spec.ts::p95 on 20 000 books: under 100 ms with words and for suggest, under 150 ms with no words` (CI) |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge. Search, live search and home go back to one card per copy, and no data changes.
