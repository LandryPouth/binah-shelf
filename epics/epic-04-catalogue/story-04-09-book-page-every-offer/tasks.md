# Tasks — Story 04-09

## Status

in-progress

## Pre-Implementation

- [x] Boards Livre, Livre-mobile, Livre-exemplaire-mobile rewritten (repo and online canvas), shown to the owner in Chrome

## Implementation

- [x] Failing e2e: criteria 1–4
- [x] `GET /v1/books/{slug}` with `offers`, `shopsCount`, `minPriceXaf`; P5 fields removed; OpenAPI regenerated
- [x] Web: « Où l'acheter » rows, drawer, `GlassBar` line, anchor, empty state; `other-copies.tsx` removed
- [x] P5 rewritten in `docs/product/business-rules.md` and `RULES.md`; roadmap row 06 wording

## Validation

- [x] Commands of `plan.md` green, via `heavy`
- [x] `cdt` at 390 px and 1440 px

## Human to-do

## Result

- **API** (`apps/api/src/catalog`): `GET /v1/books/{slug}` returns `offers` (every published copy in stock at an approved shop, cheapest then oldest: `bookOffers` in `in-stock-copies.ts`), `shopsCount`, `minPriceXaf`; photos read in one query (`offerPhotos`), filtered by `allowedPhotoUrl`; edition details flat, null when the offers span several editions (`editionOfThePage` in `book-page.ts`). `listing`, `lastCopy`, `otherShopsCount`, `otherCopies`, `sameShopCopy` and the `?listing=` query are gone. OpenAPI and client types regenerated (`BookOffer` alias).
- **Web** (`apps/web/app/(reader)/books/[slug]`): `page.tsx` rewritten to boards Livre / Livre-mobile; new `offer-row.tsx` (row, « L'exemplaire » overlay, condition overlay, « Lire la suite »); `other-copies.tsx` deleted; `lib/books.ts` `markedOffer`, `lib/shelf.ts` `readKeptIds`; `fr.json` book keys.
- **Docs**: P5 rewritten in `docs/product/business-rules.md` and `RULES.md`; roadmap row 06; superseded note on decision 11 in `dossier-technique.md`.
- **Tests**: `books.e2e-spec.ts` (17), `book-page.spec.ts` (5), `book-page.test.tsx` (22), `books-client.test.ts` (10); e2e of shops, my-books, listing-photos, seller-listings moved to `offers`. Affected API e2e: 7 files, 118 passed.
- **Red → green**: new API e2e before implementation 13 failed / 4 passed, after 17 passed. Seam broken (`PUBLISHED` instead of `IN_STOCK`, `ORDER BY createdAt DESC`): 5 failed (criteria 1–3 + empty), restored: 17 passed. Web anchor broken (`markedOffer` returning any id): « a sold-out, withdrawn or another book's copy… nothing marked » failed, restored: 32 passed.
- **Browser** (`cdt`, dev servers 3199/4199 started and stopped inside one `heavy`): `une-vie-de-boy?listing=<2nd offer>` at 1440 px: two columns (340px + content), 3 rows cheapest first, « 3 boutiques · dès 2 000 F », marked row in view with « Celui que vous avez ouvert », header photo = cheapest offer's photo, no bar, no horizontal overflow; at 390 px same rows, bar shown, drawer mode `drawer` with condition, explanation and « Le mot de la boutique ». `perpetue` (no offer) at both widths: empty state, no row, no bar. No console error. Found and fixed during the check: `offer-row.tsx` (client) imported `@/lib/stores`, which pulls the server API client (`next/headers`) — the shop link is now built on the server and passed as `shopHref`. The seeded edition has no publisher/year/format/pages/ISBN, so no details list shows for it (rows only for values that exist).
- **Verify** (`heavy ai-flow verify`, 06/12/2026): passed with warnings, 4 commands ok (typecheck, test, lint, lint:deps), `Coverage: evidence` (5 test files alongside 17 behaviour files, no coverage report). Its « tests weakened » warning names `book-page.spec.ts`, `books.e2e-spec.ts` and `book-page.test.tsx`: the removed assertions guarded behaviour this story deletes by the owner's decision (rule P5: `lastCopy`, `otherShopsCount`, `otherCopies`, `sameShopCopy`, the one-copy page, the canonical redirect). Every new behaviour has its own test (counts above); no surviving behaviour lost its test.
- **Review round 1** (PASS, P0 0 / P1 0 / P2 3 / P3 5, `.coding-flow/runs/2026-12-06T17-00-49-328Z-review.json`), every point fixed in `fix(catalog): review round 1`:
  - [x] P2-1 the two quick-tap tests restored on one offer's heart (`book-page.test.tsx`). Red: `want()` made to start a run on every tap (no serialisation) → both failed; restored → green.
  - [x] P2-3 each heart is named « Garder l’exemplaire de <boutique>, <état>, <prix> » (`KeepHeart` `label`), the photo and « L’exemplaire » buttons add condition and price; tested with two offers of one shop.
  - [x] P2-4 description clamped to 3 lines; « Lire la suite » only when `scrollHeight > clientHeight` (re-measured on resize): in place on a computer (« Réduire »), the copy's drawer on a phone. jsdom test with measured heights; browser: 1440 px fits → no button, longer text → opens, « Réduire », whole text; 390 px → button opens the drawer with the whole text.
  - [x] P3-5 `markedOffer` lower-cases the id; tests with an upper-case UUID (client and page). Red with the lower-casing removed → green.
  - [x] P3-6 `GET /v1/shelf/{listingId}` had no caller left (grep of apps, packages, docs): route, `KeptDto`, `isKept`, its e2e assertions and the OpenAPI entry removed, client regenerated (`heavy pnpm run generate:api`); an e2e asserts it now answers 404; `api:check` green.
  - [x] P3-7 thumbnail keys `${index}-${photo}`.
  - [x] P3-8 « Dernier exemplaire » only when quantity 1 and no other offer of that shop on the page; red with the shop rule removed → green.
  - [x] P3-9 the marked row is `aria-current="true"`; tested (one row, none when nothing is marked).
  - Browser (`cdt`, 3199/4199 inside one `heavy`, upper-case `?listing=`): one row marked and `aria-current`, three distinct heart names, « Dernier exemplaire » only on Feuillets' lone copy, no overflow, no console error at both widths.
- **Verify after round 1** (`heavy ai-flow verify`, 06/12/2026): passed with warnings, 4 commands ok, `Coverage: evidence` (6 test files alongside 21 behaviour files). `book-page.test.tsx` is off the « tests weakened » list. Left on it: `book-page.spec.ts` and `books.e2e-spec.ts` (old P5 behaviour removed, see above) and `shelf.e2e-spec.ts` (2 assertions on the removed `GET /v1/shelf/{listingId}`, replaced by one asserting the route is gone).

### Rollback Notes

`git revert` of the story's commit: the API and page return to one copy per page (06-03), the old P5 text comes back. No migration, no data change, no config or flag.
