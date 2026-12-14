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

## Review findings

