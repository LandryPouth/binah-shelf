# Plan — Story 15-09

## Implementation Context

- **Execution mode: `STANDARD`.** Read-only route over the public catalogue, scoped to the seller's own shop for `ownShop`; no money, no new role, no personal data. The reviewer checks: nothing about another shop leaks (DTO keys, `ownShop` computed for the caller's shop only), every value a bound parameter, the index is used (EXPLAIN in a test or a note), the typo candidates, the stale-answer drop in the web.
- TDD for: prefix matching and ISBN-10 handling, the order, the « too vague » rule, the typo candidates, access and limit.
- **Branch:** born from `story-15-07-isbn-first` (stacked: it needs 15-07's ISBN field and lookup). Independent of 15-08: it may run beside it. When 15-07 lands, merge `develop` first.
- **Targets:**
  - `apps/api/src/catalog/isbn-prefix.ts` (pure): clean the digits, ISBN-10 → ISBN-13, check digit, the typo candidates (one digit changed, neighbours swapped, valid only).
  - `apps/api/src/catalog/isbn-suggestions.service.ts`: the query (prefix `LIKE $1 || '%'` on `isbn`, the `978` alternative, the count for « too vague », the order with the shop's copies and the published-copy count), statement timeout as `SellerEditionsService`.
  - Route in `listings/seller-editions.controller.ts` (`GET seller/editions/isbn-prefix`), DTOs, OpenAPI and the generated client.
  - Migration `isbn_prefix_index`: `CREATE INDEX "BookEdition_isbn_prefix_idx" ON "BookEdition" ("isbn" text_pattern_ops)`, with rollback.
  - `common/throttler/per-user-limits.ts`: 120 a minute.
  - Web: the ISBN field of 15-07's step 1 gets the suggestion list (`components/seller/studio/…`, a hook `useIsbnSuggestions` with the 200 ms wait and the latest-prefix guard); messages fr/en.
- **Commands:** `pnpm --filter api test`, `pnpm --filter api test:e2e` (private `TEST_DATABASE_URL`), `pnpm --filter web test`, typecheck; `heavy ai-flow verify --story` at close only.
- **Browser check:** `binah-heavy binah-serve`, a DB copy with the catalogue of the dev DB, an existing seller account; type a prefix of a known ISBN, a typo, an old ISBN-10.

## Decisions

- Catalogue only, never `IsbnFacts` (owner rule 12, 15-08).
- 3 suggestions, from 4 digits, nothing when more than 50 match and none is the shop's own (owner 14/12).
- The barcode scan is 15-10.
- Branch born from `develop` at a0800f7a (15-07 had landed), not stacked.
- The cover URL is added by the listings controller (`EditionCovers.foundUrls`): the catalogue module never reads the listings-owned `EditionCover` table (module boundary).
- « Most copies » = the count of the edition's PUBLISHED listings, every shop; `ownShop` = any listing of the caller's shop, whatever its status (« sold included »). Nothing else about another shop is returned (DTO keys checked by the e2e).
- « Too vague » (more than 50 matches, counted with `LIMIT 51`) keeps only the shop's own editions; the typo mode skips it (at most a few dozen exact ISBNs).
- 10 digits starting with 978/979 are an ISBN-13 being typed, and also, when they are a valid ISBN-10 (group 978 Nigeria, 979 Indonesia), that ISBN-10's edition exactly, ranked first (review 15-09); 10 other characters are an ISBN-10 (valid: its ISBN-13 exactly; invalid: typo candidates). Up to 9 digits always also try `978` + the digits, whatever their first digits. 13 digits outside Bookland (« 987… ») are a typo in the first digits: typo mode and « Vouliez-vous dire… » (review 15-09).
- « Most copies » follows the spec's words literally (« the most copies on Binah (published, any shop) »): it only orders the 3 suggestions, never filters them, so a sold-out copy or a suspended shop's copy still says « this edition is sold on Binah » to a seller listing it; no stock or shop status is read by the suggestions (review 15-09, P3 decided).
- More than 50 matches with some of the shop's own: only the shop's own come back, never filled up to 3 with others (spec rule 4: « nothing when too vague; the shop's own are always given »): the others are as random as when none is the shop's (review 15-09, P3 decided).
- A statement timeout gives 503 `SEARCH_TOO_SLOW`, as `SellerEditionsService`; the web shows nothing for it (criterion 11).
- Assumption (owner absent): a pick over a sheet that already holds another book's title asks first with its own overlay (« Remplacer la fiche par ce livre ? »), then erases the facts; the same title (accents, apostrophes, case ignored) is not asked about. Recommendation taken over reusing 15-07's « Changer d'ISBN » text, which speaks of facts « trouvés pour cet ISBN ».
- Assumption (owner absent): while the seller types an unfinished ISBN (fewer than 10 digits, or 978/979 and fewer than 13) the « Cet ISBN n'est pas valide » sentence and the red border wait for the last digit or the field's blur — found at the browser check, where the sentence showed under every 4-digit prefix beside the suggestions.
- The list is the title combobox's pattern (listbox, `aria-activedescendant`, `onMouseDown` preventDefault, glass panel), in `BookFields` behind a new `onPickIsbn` prop: the old forms that do not pass it suggest nothing.
- `ISBN_PREFIX_ACCOUNT_LIMIT` overrides the 120 a minute in dev and test only (as the other per-account limits); the e2e config sets 1000, and the 429 test removes the override to count the real 120 (the limit is read per request).

## Review findings


### Round 1 — PASS (security, rules, tests) — 0 P1, 0 P2

- [x] P3 apps/api/src/catalog/isbn-prefix.ts:36-44 — ISBN-10 whose group is 978/979 (Nigeria, Indonesia) is read only as an ISBN-13: the `978`+digits alternative is never searched and a complete one is never matched exactly, while the web's `isbn13Of` accepts it — fix: ≤ 9 digits always also try `978${digits}`; 10 Bookland characters → also try `isbn13Of` exactly; one test.
- [x] P3 apps/api/src/catalog/isbn-prefix.ts:36 — typo in the first 3 digits (« 987… ») gets no typo mode nor « Vouliez-vous dire » — fix: a 13-character non-Bookland input uses `typoCandidates` (already Bookland-filtered), or record the decision.
- [x] P3 apps/api/src/catalog/isbn-suggestions.service.ts:76 — « most copies » counts PUBLISHED listing rows incl. quantity 0 and suspended shops — fix: `sum(quantity)` of in-stock listings of active shops, or record that copies = listings in Decisions.
- [x] P3 apps/api/src/catalog/isbn-suggestions.service.ts:73 — > 50 matches with some own: only own come back, never filled up to 3 — fix: record the decision (spec: own always given).
- [x] P3 apps/api/test/isbn-suggestions.e2e-spec.ts (criterion 7 finally) — restores `ISBN_PREFIX_ACCOUNT_LIMIT` as the string "undefined" — fix: delete when it was unset.
- [x] P3 apps/web (typo heading) — `<p role="presentation">` inside the listbox — fix: `role="group"` with `aria-label`.

Round 1 fixes: 978/979 ISBN-10s searched (prefix + exact, unit tests); « 987… » typo mode (unit test); copies and > 50 decided in Decisions (spec words kept); e2e env restored with `delete` when unset; the typo heading is `aria-hidden` (the listbox is already named by it, a `group` would read it twice; studio test).

