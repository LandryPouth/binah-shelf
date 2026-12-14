# Story 16-01 — « N boutiques · min – max » sur la page livre

## User Value

A reader opening a book sees at once how many shops have it and what it costs, from the cheapest copy to the dearest: « 3 boutiques · 3 800 – 7 500 F ». They know the spread before scrolling to the offers, instead of only « dès 3 800 F ».

Owner, 13/12: « ici on doit avoir n boutiques et une range de prix (prix a qui est le minimum, prix b qui est le max, avec un séparateur) ».

## Requirements

### Today *(repo-observed)*

- `offerSummary` (`apps/api/src/catalog/book-page.ts:12`) returns `shopsCount` and `minPriceXaf`.
- `OffersCount` (`apps/web/app/[locale]/(reader)/books/[slug]/page.tsx:195`) shows « N boutiques · dès min » with several offers, « 1 boutique · price » with one; the phone's glass bar (`:305`) repeats it.
- The page's metadata description uses `minPriceXaf` (`:59`).

### The range

- `offerSummary` adds `maxPriceXaf` (highest offer price, null with no offer); `BookPageDto.maxPriceXaf`, nullable number, OpenAPI regenerated.
- `formatPriceRange(locale, minXaf, maxXaf)` in `packages/shared/src/format.ts`, beside `formatPrice`:
  - min = max: exactly `formatPrice(locale, min)`;
  - else the two amounts in the language's digits (`priceDigits`), an en dash between narrow no-break spaces, the currency mark once at the end: fr « 3 800 – 7 500 F », en « 3,800 – 7,500 FCFA ».
- The header and the phone's glass bar show `t("shops", { count })` · `formatPriceRange(min, max)`; « dès » goes from these two places. With no offer, both stay as today (nothing priced is drawn).
- The metadata description keeps one figure, the lowest (« dès »): a search snippet is not the place for a range.
- Book cards in search and the home keep « dès » (one book card = one book; out of scope).

## Acceptance Criteria

- [x] Given offers at 3 800, 5 000 and 7 500 F in 3 shops, when `GET /v1/books/:slug` answers, then `shopsCount` 3, `minPriceXaf` 3800, `maxPriceXaf` 7500; given no offer, both prices null.
- [x] Given `formatPriceRange`, then fr (3800, 7500) is « 3 800 – 7 500 F », en is « 3,800 – 7,500 FCFA », and (6500, 6500) equals `formatPrice` in both languages (unit tests, with the exact spaces).
- [x] Given that book in `/fr`, when the page renders, then the header reads « 3 boutiques · 3 800 – 7 500 F » with no « dès », and the phone's glass bar shows the same; given one offer at 6 500 F, « 1 boutique · 6 500 F »; given two shops at the same price, « 2 boutiques · 6 500 F » (web tests, fr and en).
- [x] Browser check at 390 px and 1440 px on the dev database: a book with one offer and a book with several, in `/fr` and `/en`; the range never wraps between its two amounts.

## Edge Cases

- Two copies of one shop at different prices: `shopsCount` counts the shop once, the range spans both copies.
- A long range on a phone: the amounts and dash stay together (no-break spaces); the shops label may wrap above.

## UX

- Board `Livre` / `Livre-mobile` header; same type as today (mono price).

## Out of Scope

- Ranges on book cards, the home, or the cart.
- Prices per condition in the header.
