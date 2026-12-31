# Tasks — Story 16-03

## Status: done

## Pre-Implementation

- [x] Stories 15-01 and 15-03 merged into this branch (not yet on `develop`: PRs #111, #114), start SHA d1ba40b
- [x] Read `spec.md`, `plan.md`, the epic index, story 11-07's spec (no overlap)

## Implementation

- [x] `rankDiscover` with red tests first (order, badges, thresholds)
- [x] Paid-buyers count (`RecentSales` registry, plan Decisions); `GET /v1/discover` cached, e2e incl. privacy
- [x] OpenAPI regenerated
- [x] Shelf row component, recent-search shelves, idle page composition, states
- [x] Badge slot on `BookCard`; messages fr/en

## Validation

- [x] Commands of `plan.md` green, through `binah-heavy ai-flow verify --story`
- [x] Browser at 390 px and 1440 px via `binah-heavy binah-serve` and `cdt`

## Human to-do

- [ ] (later) `DROP DATABASE binah14_browser` (copy of the dev database for this story's browser check).
- [ ] (later) `DROP DATABASE binah14_test` (this worktree's private test database) once the story has landed.

## Result

- Start SHA d1ba40b (16-01 + merges of 15-03 and 15-01). API: `GET /v1/discover` (`discover.service.ts`, `discover.controller.ts`, `discover.dto.ts`), pure `discover-rank.ts`, `RecentSales` registry in catalog fed by `orders/recent-sales.ts`, error `DISCOVER_TOO_SLOW`, OpenAPI regenerated. Web: `lib/discover.ts`, `components/search/shelves.tsx`, `recent-shelves.tsx`, `discover-shelves.tsx`, the idle page composition, the `BookCard` badge slot, messages fr/en.
- Tests: `discover-rank.spec.ts` (9), `discover.service.spec.ts` (3, the 60 s reuse), `test/discover.e2e-spec.ts` (3), `__tests__/search-shelves.test.tsx` (6); `lint:deps` clean (catalog never imports orders).
- Review round 1 fixes: the sales are an `orders` SQL fragment in the catalog's one time-limited read (no buyer id leaves the database), a 2-buyer floor, one `SOLD_STATUSES` (with `markPaid`), index `Order_status_paidAt_idx` (migration `20261214130000_order_status_paid_at_index`), e2e for `READY_FOR_HANDOVER` and the `paidAt`-less fallback, a non-vacuous privacy check, the recent shelves in a `Map` (« constructor ») taking the first 3 searches with results of the 5 kept; epic 16 and 09 indexes updated.
- Merge follow-up: `test/search.e2e-spec.ts`'s ISBN card (15-01) now carries 15-03's `matchedAlias: null` — the first verify failed only on it.
- Browser check (binah14_browser = dev copy migrated by this branch, existing data, no account used: the page is public), `/fr/search` and `/en/search` at 390 and 1440 px: recent-search shelves « Pour « Mongo Beti » », « Pour « Oyono » », none for a search without results, then « Les plus demandés » (12, two rows of 6 on desktop) and the 7 rayon shelves; « Tout voir → » to `?q=` and `?rayon=`; short rows close with the « Tout voir » tile at one cover's size; sideways scroll on the phone; « Effacer » removes the recent shelves; no horizontal page overflow and no console error after the fixes. Found and fixed during the check: the badge covered the generated cover's title (now lifted on the cover's top edge); a card's `sr-only` badge text escaped the scrolled row and widened the page by 174 px (items are now `relative`); the recent shelves' copy was missing on the client (they now get the search's client messages).
- The dev data only shows « Nouveau » (every copy is under 14 days old, and no book has 2 paid buyers yet): « Très demandé » and « Dans N boutiques » are proven by the tests, not seen in the browser.
- Rollback: revert the merge; the index migration has its reverse, `apps/api/prisma/rollbacks/20261214130000_order_status_paid_at_index.down.sql` (lossless, an index only). The rest is code and messages, no data.
