# Plan — Story 16-01

## Implementation Context

- Execution mode: `QUICK`: one derived field and its display; no write, no access rule.
- Targets:
  - API: `catalog/book-page.ts` `offerSummary`, `book-page.dto.ts` (`maxPriceXaf`), `books.service.ts` passing it; `pnpm run generate:api` via `heavy`.
  - Shared: `packages/shared/src/format.ts` `formatPriceRange`, exported from `index.ts`, tests in `format.test.ts`.
  - Web: `app/[locale]/(reader)/books/[slug]/page.tsx` `OffersCount` and the glass bar; `useFormat` gains `priceRange` if that is where `price` lives.
  - Messages: `book.offers.from` stays (metadata); no new key unless the separator needs one (it does not: the format owns it).

## Decisions

- `Assumption (owner absent 13/12)`: the range format is « min – max F » with one currency mark, en dash, narrow no-break spaces; a single price when min = max. The owner asked for « un séparateur »; the en dash is French typography's range mark.
- `Assumption (owner absent 13/12)`: the metadata description keeps « dès min »; cards keep « dès ». The ask names the book page header.
- One formatter in `@binah/shared`, so the API's emails or later surfaces reuse it.

## Test Plan

- Shared unit: `formatPriceRange` fr/en, equal bounds, exact spaces.
- API: `book-page.spec.ts` `offerSummary` (3 offers, 1 offer, none, two copies of one shop); e2e of `GET /v1/books/:slug` if one already asserts `minPriceXaf`.
- Web Vitest: the header and the glass bar, fr and en, 1 / several / equal prices.
- Browser check (cdt, 390 and 1440 px).

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | API min, max, shops | |
| 2 | formatPriceRange | |
| 3 | header and glass bar | |
| 4 | browser check | |
