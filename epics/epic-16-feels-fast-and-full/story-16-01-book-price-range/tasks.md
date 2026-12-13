# Tasks — Story 16-01

## Status: done

## Pre-Implementation

- [x] Read `spec.md`, `plan.md`, the epic index

## Implementation

- [x] `formatPriceRange` with red tests first (fr, en, equal bounds)
- [x] `offerSummary.maxPriceXaf`, DTO, OpenAPI regenerated
- [x] Header and glass bar show the range; « dès » kept only in metadata
- [x] Web tests fr/en

## Validation

- [x] Commands of `plan.md` green, through `binah-heavy ai-flow verify --story` — `.coding-flow/runs/2026-12-13T02-33-32-928Z-verify.json`, closing run after review round 1: `.coding-flow/runs/2026-12-13T02-57-40-327Z-verify.json`
- [x] Browser at 390 px and 1440 px via `binah-heavy binah-serve` and `cdt` (see `## Result`)

## Human to-do

## Result

- API: `offerSummary` returns `maxPriceXaf` beside `minPriceXaf` (both null with no offer); `BookPageDto.maxPriceXaf` nullable, OpenAPI and the client schema regenerated.
- Shared: `formatPriceRange(locale, min, max)` in `packages/shared/src/format.ts`: fr « 3 800 – 7 500 F », en « 3,800 – 7,500 FCFA », equal bounds = `formatPrice`; exported from `@binah/shared`, bound in the web's `useFormat().priceRange`.
- Web: the book header (`OffersCount`) and the phone's glass bar (`OffersBar`) show « N boutiques · min – max » with no « dès »; `book.offers.from` removed from fr/en (no other reader). Metadata description and book cards keep « dès », as the spec says.
- Tests: shared `format.test.ts` 19/19; API `book-page.spec.ts` 7/7 (red seen first on the 4 changed cases); web `book-page`, `books-client`, `json-ld`, `seo-metadata`, `messages-icu`, `no-hardcoded-text` green; `check-messages` clean. API e2e `books.e2e-spec.ts` assertions extended with `maxPriceXaf`, run by verify.
- Browser check (outside verify), dev database, `binah-heavy binah-serve` + cdt, 390 px (mobile, touch) and 1440 px:
  - `une-vie-de-boy` (3 shops, 2 000 – 4 500): /fr « 3 boutiques · 2 000 – 4 500 F », /en « 3 shops · 2,000 – 4,500 FCFA »; the phone's bar shows the same; the price stays on one line.
  - `coeur-du-sahel` (2 shops, 8 500 – 9 000): « 2 boutiques · 8 500 – 9 000 F ».
  - `le-pauvre-christ-de-bomba` (1 offer): /fr « 1 boutique · 6 500 F », /en « 1 shop · 6,500 FCFA ».
  - At 1440 px the glass bar is hidden (as before) and the header shows the same text; no horizontal overflow, no console error, at either width.
  - Screenshots only in the scratchpad, not committed.
- Not seen in a browser: two shops at the same price (no such book on the dev database); covered by the web test.
- Remaining risk: none known.
- Review round 1: PASS (0 P1); 2 P2 (paperwork) and 4 P3 (fixtures, same-price API test, older-API fallback test, exact header assertion) fixed.
- Rollback: revert the story commits; `maxPriceXaf` is an added, nullable field, so older web builds ignore it and the page falls back to the lowest price.
