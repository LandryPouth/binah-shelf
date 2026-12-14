# Plan — Story 16-03

## Implementation Context

- Execution mode: `STANDARD`: a new public read route over orders (counts only), a cached answer, and a page of states. TDD for the order and the badges (pure function over rows, like `pickShelf`), and for the privacy of the answer.
- Targets:
  - API `catalog`: `discover.controller.ts`, `discover.service.ts`, `discover.dto.ts`, a pure `rankDiscover(rows)` with its spec; reads `BookStockSummary`, `BookOfferSummary`, `Order`/`OrderItem` (through `orders/public` if a count seam is needed, never its internal tables from `catalog` — RULES.md bounded contexts), `book-cards.ts` for card fields; registered in `catalog.module.ts`; OpenAPI regenerated.
  - Web: `lib/discover.ts` (fetch, server side for first paint), `components/search/shelves.tsx` (a shelf row: heading, « Tout voir », `ScrollArea` on phone, grid on desktop, end tile), `components/search/recent-shelves.tsx` (client, reads `recent-searches` and calls the search API), `idle.tsx` composition, `components/catalog/book-card.tsx` badge slot, messages fr/en.
- `rg -n "PAID|ACCEPTED|READY_FOR_HANDOVER" apps/api/src/orders/public` to find the paid statuses' seam.

## Decisions

- `Assumption (owner absent 13/12)`: recent searches stay in the browser; the server never stores queries. The signed-in personalisation is 11-07's. Privacy first, and no new personal data.
- `Assumption (owner absent 13/12)`: « populaire » = distinct buyers of paid orders over 30 days, then shops in stock, then arrivals; badges only from those signals with fixed thresholds (2 buyers, 14 days, 2 shops). No invented number, no view counter.
- `Assumption (owner absent 13/12)`: one badge per card, precedence MUCH_ASKED > NEW > MANY_SHOPS, so a card stays calm.
- ~~The order count goes through an `orders/public` function~~ — impossible: `catalog` may not depend on `orders` (`.dependency-cruiser.cjs` rule `domain-no-cart-orders`). Done instead as a registry in `catalog`, `RecentSales` (`catalog/recent-sales.ts`, exported by `catalog/public`), where `OrdersModule.onModuleInit` registers `orders/recent-sales.ts`'s SQL fragment (rows `listingId`, `buyer` of paid orders) — the `AccountDeletionHooks` pattern. The catalog embeds it as its `sold` CTE in its one time-limited read, so the buyers never leave the database and only a count per book does (review round 1). Without a registered source (a test module without orders), nothing has sold.
- `Assumption (owner absent 13/12)`: « paid » = status in `SOLD_STATUSES` (`orders/sold-statuses.ts`: `PAID`, `ACCEPTED`, `READY_FOR_HANDOVER`, shared with `markPaid`), dated by `paidAt` (by `createdAt` when an order was set paid without it). Epic 09's index tells s1 to add `HANDED_OVER` there. Index `Order_status_paidAt_idx` (additive migration) serves the read.
- Review round 1: fewer than 2 distinct buyers count as none (SQL `HAVING` and `rankDiscover`'s order), so a single sale never moves a book up and the shelf never reveals it.
- `Assumption (owner absent 13/12)`: « first public copy » = the earliest `publishedAt` of the book's copies ever published in an approved shop (`EVER_PUBLISHED_IN_APPROVED_SHOP`); the rayon shelf's « most recent arrival » is the same date.
- The SQL keeps only the candidates (12 first by the popular order, 6 first per rayon, by window functions), then the pure `rankDiscover` re-sorts and decides; the cards come from the existing `bookCards()` + `toCard` (cover, price, shops), so the card is the search's. A book sold out between the two reads leaves the shelf rather than leaving a hole.
- New error code `DISCOVER_TOO_SLOW` (503) at the home's statement timeout; the web answers `{ ok: false }` and shows the search's error block (`SearchError level={2}`), whose « Réessayer » refreshes.
- `Assumption (owner absent 13/12)`: the search API has no page-size parameter; « size 6 » is page 1 cut to 6 in the browser. Recent searches are stored as words only (`lib/recent-searches`), so the spec's « recent search with a rayon filter only » edge case cannot arise: its shelf links to `searchHref(q)`.
- `Assumption (owner absent 13/12)`: the end tile closes any row that is not full on a computer (`n % 6`, spanning the rest), which covers the spec's 1–3 books and leaves no hole at 4–5. « Les plus demandés » has nothing behind it to « see all »: it has no header link, and a short row ends with the invitation to sell (`/sell`) — a short popular shelf means a small catalogue.
- The badge is the shadcn `Badge` in its `glass` variant (a floating element), drawn `aria-hidden` over the cover and read as text after the author, so a card link's name still starts with the title.
- First paint: the server renders `/v1/discover` shelves (cached 60 s); the recent-search shelves fill in on the client, since only the browser knows them.

## Test Plan

- API unit: `rankDiscover` (order, ties, badges and precedence, thresholds).
- API e2e: `/v1/discover` with seeded orders (paid, unpaid), sold-out and unapproved shops, rayons, cache header, raw body without personal fields.
- Web Vitest: idle page with recent searches (fake API), loading, failure + retry, empty catalogue, badges fr/en, end tile with 1–3 books.
- Browser check (cdt, 390 and 1440 px, fr and en).

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | popular order and badges | `apps/api/test/discover.e2e-spec.ts` « criteria 1-2 » (A, B, C, D with MUCH_ASKED, MANY_SHOPS, NEW, null; sold-out, unapproved shop, unpaid/cancelled/31-day orders excluded); `apps/api/src/catalog/discover-rank.spec.ts` (order, ties, thresholds, precedence) |
| 2 | rayon shelves | `discover.e2e-spec.ts` « criteria 1-2 » (ROMANS b, a then SCOLAIRE c, d; no empty rayon); `discover-rank.spec.ts` « lists rayons in the chips order » |
| 3 | cache and no personal data | `discover.e2e-spec.ts` « criterion 3 » (`public, max-age=60, s-maxage=60`, no cookie, raw body without buyer id, order id, ref, name); « stopped at its time limit » (503) |
| 4 | recent-search shelves | `apps/web/__tests__/search-shelves.test.tsx` « criterion 4 » |
| 5 | loading, failure, empty | `search-shelves.test.tsx` « criterion 5 » ×3 |
| 6 | badge copy, one at most | `search-shelves.test.tsx` « criterion 6 » |
| 7 | browser check | `tasks.md` Result, browser check |

## Review findings

### Round 1 — PASS (full story diff; 0 P1) — all fixed, closed by the convergence rule
- [x] P2 apps/web/components/search/recent-shelves.tsx:189-227 — a recent search named `constructor` (prototype key) crashes /search for good — fix: Map (or Object.create(null) + Object.hasOwn); web test with « constructor ».
- [x] P2 apps/api/src/catalog/discover.service.ts:118 + orders/recent-sales.ts:11-17 — sales read outside the time-limited transaction, unbounded, raw buyer UUIDs shipped into catalog — fix: orders registers a SQL fragment (bookId + distinct buyers) embedded as the `sold` CTE in the one time-limited query.
- [x] P2 discover-rank.ts:48-49 + discover.service.ts:188 — one buyer lifts a book publicly, revealing single sales — fix: k ≥ 2 floor (buyers counted only from MUCH_ASKED_BUYERS) in SQL and popularOrder.
- [x] P2 orders/recent-sales.ts:16 — paid statuses duplicated, follow-up in prose — fix: one exported SOLD_STATUSES; line in epic 09's index; e2e for READY_FOR_HANDOVER and paidAt null → createdAt.
- [x] P3 test/discover.e2e-spec.ts:148-163 — privacy test can pass vacuously — fix: assert the paid book is present.
- [x] P3 discover.service.ts:102-111 — 60 s reuse untested — fix: fake-clock unit test.
- [x] P3 recent-shelves.tsx:202 — first 3 searches, not first 3 with results — fix: take the first 3 with results from the 5 stored.
- [x] P3 epic index line 47 — message keys differ (`search.discover.*`) — fix: update the index.
- [x] P3 no index for the sales filter — fix: index with the P2-2 rework.
