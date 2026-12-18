# Tasks — Story 15-09

## Status: done

## Pre-Implementation

- [x] Branch from `develop` (15-07 had landed: a0800f7a)
- [x] Read `spec.md`, `plan.md`, the epic index (decisions 11, 12, 13) and 15-07's studio ISBN field and `by-isbn`

## Implementation

- [x] `isbn-prefix.ts` pure helpers (red tests first)
- [x] Migration `isbn_prefix_index` with rollback
- [x] `IsbnSuggestionsService` and the route, DTO, OpenAPI, client (red e2e first: order, too vague, typo, access, limit, no other shop's data)
- [x] Web: suggestion list under the ISBN field, `useIsbnSuggestions`, keyboard and touch, typo heading, messages fr/en
- [x] `docs/product/business-rules.md`

## Validation

- [ ] Commands of `plan.md` green, through `heavy ai-flow verify --story` (at close, not run by the implementer)

## Acceptance Traceability

1. apps/api/test/isbn-suggestions.e2e-spec.ts::criterion 1: from 4 digits, at most 3 catalogue editions whose ISBN starts with them; fewer, or not digits, is 400 ; apps/api/src/catalog/isbn-prefix.spec.ts::drops spaces and hyphens, keeps 4 to 13 digits
2. apps/api/test/isbn-suggestions.e2e-spec.ts::criterion 2: digits not starting with 978/979 also match 978 + digits; a complete valid ISBN-10 matches its ISBN-13 ; apps/api/src/catalog/isbn-prefix.spec.ts::digits not starting with 978/979, up to 9 of them: also 978 + the digits (an old ISBN-10)
3. apps/api/test/isbn-suggestions.e2e-spec.ts::criterion 3: the shop's own (sold included) first, then the most copies on Binah, then the newest, then the ISBN
4. apps/api/test/isbn-suggestions.e2e-spec.ts::criterion 4: more than 50 matches and none the shop's own is empty; the shop's own are always given
5. apps/api/test/isbn-suggestions.e2e-spec.ts::criterion 5: a complete ISBN with a wrong check digit gives the catalogue ISBNs one typo away, typoOf set ; apps/api/src/catalog/isbn-prefix.spec.ts::ISBN-13: every candidate is valid, differs by one digit or one neighbour swap, and the original is not one
6. apps/api/test/isbn-suggestions.e2e-spec.ts::criterion 6: never IsbnFacts nor Open Library, nothing about another shop (the DTO keys)
7. apps/api/test/isbn-suggestions.e2e-spec.ts::criterion 7: signed out 401, a reader 403, a shop not approved 403, and the 121st in a minute is 429
8. apps/web/__tests__/listing-studio.test.tsx::criterion 8: from 4 digits, 200 ms after the last keystroke, the editions show: the typed part in bold, the shop's own marked ; apps/web/__tests__/listing-studio.test.tsx::criterion 8: an answer to older digits arriving after the newer one's is dropped ; apps/web/__tests__/listing-studio.test.tsx::criterion 8: keyboard: arrows choose, Enter takes, Escape closes; the pick runs 15-07's lookup, which fills and locks the sheet ; apps/web/__tests__/listing-studio.test.tsx::criterion 8: a tap (touch or mouse) takes a suggestion
9. apps/web/__tests__/listing-studio.test.tsx::criterion 9: a sheet already holding another book's title asks first; « Annuler » keeps it, « Remplacer » erases it and the lookup fills it
10. apps/web/__tests__/listing-studio.test.tsx::criterion 10: a wrong check digit shows « Vouliez-vous dire… » with the near ISBNs and the invalid sentence
11. apps/web/__tests__/listing-studio.test.tsx::criterion 11: a refusal, a 429 or a network failure shows nothing and never blocks: the complete ISBN still runs the lookup ; apps/web/__tests__/isbn-suggestions.test.ts::a failure is no answer, never an error
12. Browser check (cdt), outside the suite: recorded in `## Result`.

## Result

- Commits: cb264a00 (pure helpers), 3d857be8 (API: route, service, index + rollback, limit, OpenAPI, client), 7d5212cb (web: list, hook, pick, messages), 5fcfcf85 (browser-check fixes, business rule P8).
- API: `GET /v1/seller/editions/isbn-prefix?digits=` (`IsbnSuggestionsService` in catalog, route in `seller-editions.controller.ts`, covers through `EditionCovers.foundUrls`), `perUserIsbnPrefix` 120/min, `ISBN_PREFIX_INVALID` (API, shared list, messages), migration `20261218010000_isbn_prefix_index` with `prisma/rollbacks/…down.sql`.
- Web: `lib/isbn-suggestions.ts` (`useIsbnSuggestions`: 200 ms, abort, answer kept with its digits), list in `book-fields.tsx` behind `onPickIsbn`, `listing-studio.tsx` pick + « Remplacer la fiche par ce livre ? » overlay, messages `isbnFirst.suggest.*` fr/en.
- Tests run (targeted, the full suite and verify left to the close):
  - API unit: `isbn-prefix.spec.ts` 16 ✓, `user-throttler.guard.spec.ts` 10 ✓, `error-codes` 16 ✓ (one file group each).
  - API e2e on the private base `binah_s1509_test` via `binah-heavy`: `test/isbn-suggestions.e2e-spec.ts` 8/8 ✓ (incl. EXPLAIN: `BookEdition_isbn_prefix_idx` used).
  - Web: `listing-studio.test.tsx` + `listing-form.test.tsx` + `isbn-suggestions.test.ts` 74/74 ✓ (9 new studio tests, 3 lib tests).
  - Typecheck api and web clean; oxlint clean on the touched files (2 warnings left in `book-fields.tsx` are the lock icons' `role="img"`, there before); dependency-cruiser: no violation.
- Browser check (cdt, demo seller « Le Comptoir de l'Entrepreneur », `binah-heavy binah-serve`, dev catalogue read-only, servers stopped after):
  - 390 px fr: « 9781 » → 3 editions with covers, « 9781 » in bold, « Déjà dans votre boutique »; a tap filled and locked the sheet (« D'après le catalogue Binah »). « 9781804090115 » → « Vouliez-vous dire… » with 9781804090114 and the invalid sentence.
  - 1440 px fr: « 2070 » (old ISBN-10) → « Les Décisions absurdes » 978**2070**763023; ArrowDown + Enter filled and locked it.
  - 390 px en: « 9780 » → « Books in Binah's catalogue for this ISBN », « Already in your shop »; over a typed title « Something else » the pick opened the bottom drawer « Replace the sheet with this book? », « Replace » filled « Company of One ».
  - 1440 px en: « 9780241470467 » → « Did you mean… »; no console error.
  - Found and fixed there: the « pas valide » sentence under every 4-digit prefix (now waits), rows too tall (one meta line), the generated cover's title read twice (aria-hidden).
- Remaining risks / follow-ups:
  - The dev base `binah` has no `BookEdition_isbn_prefix_idx` until the migration is applied at land (the route works without it, by a scan).
  - The browser check left one studio draft of the demo seller in the dev base (typo ISBN, nothing published).
  - The suggestion list overlays the fields under the ISBN; a tap there takes a suggestion, as the title list does.
  - Environment: Docker Desktop was down after a reboot (Postgres 5433 unreachable); started by hand before the e2e.

### Closure (18/12)

- Review round 1: PASS (0 P0/P1/P2, 6 P3), all P3 fixed or decided in `plan.md` (c24baefc).
- Verify 1 failed on a real gap: `test/migrations/no-reference-moderation.e2e-spec.ts` lists BookEdition's indexes exactly and lacked `BookEdition_isbn_prefix_idx`; added (878e4e0e).
- Verify 2 to 4 failed on tests unrelated to this story (identity `session-store` contract, `search` « newest » page vs cursor, `title-aliases` P1-2, `stock-alerts` 403/404): they ran under `heavy` alone on the shared database `binah_test` at the same time as other suites. Each failing file passed alone.
- Verify 5, run alone: green (typecheck, test, lint, lint:deps). Evidence `.coding-flow/runs/2026-12-18T12-02-18-091Z-verify.json`.
- No `## Human to-do`: the prefix index migration is applied by the land like any other.
