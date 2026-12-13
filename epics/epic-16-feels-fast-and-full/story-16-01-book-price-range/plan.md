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
- The web reads it through `useFormat().priceRange` (`lib/format.ts`), beside `price`; the page never calls the shared function directly.
- `book.offers.from` (« dès {price} ») had no other reader once the header and the bar show the range: removed from both catalogues. The metadata description keeps « dès » through its own message (`bookDescription`), untouched.
- `maxPriceXaf` is required in the DTO (nullable), so every web fixture names it; the page still falls back to the lowest price if an older API answers without it (`?? minPriceXaf`).
- The price span gets `whitespace-nowrap` on top of the no-break spaces: the range never splits between its amounts.

## Test Plan

- Shared unit: `formatPriceRange` fr/en, equal bounds, exact spaces.
- API: `book-page.spec.ts` `offerSummary` (3 offers, 1 offer, none, two copies of one shop); e2e of `GET /v1/books/:slug` if one already asserts `minPriceXaf`.
- Web Vitest: the header and the glass bar, fr and en, 1 / several / equal prices.
- Browser check (cdt, 390 and 1440 px).

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | API min, max, shops | `apps/api/src/catalog/book-page.spec.ts::offerSummary (« N boutiques · min – max »)` (3 shops, none, one offer, two copies of one shop) ; `apps/api/test/books.e2e-spec.ts::lists every shop's offer cheapest first`, `::drafts, withdrawn, sold-out and pending shops are not offers`, `::no offer: an empty list, no count, no price` |
| 2 | formatPriceRange | `packages/shared/src/format.test.ts::formatPriceRange (story 16-01)` (fr, en, equal bounds, unknown locale; exact spaces) |
| 3 | header and glass bar | `apps/web/__tests__/book-page.test.tsx::the header: title, author, tags, and « 3 boutiques · 3 800 – 7 500 F » (story 16-01)`, `::one offer: « 1 boutique · 7 500 F », no « dès »`, `::two shops at the same price: « 2 boutiques · 6 500 F », one price (story 16-01)`, `::in English: « 3 shops · 3,800 – 7,500 FCFA » in the header and the phone's bar (story 16-01)`, `::in English, one offer: « 1 shop · 7,500 FCFA » (story 16-01)`, `::the phone's bar sums the offers up and leads to them` |
| 4 | browser check | outside verify: cdt on the dev database, see tasks.md `## Result` |
