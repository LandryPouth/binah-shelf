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
- The order count goes through an `orders/public` function (e.g. `paidBuyersByBook(since)`), so `catalog` does not read `orders` tables directly.
- First paint: the server renders `/v1/discover` shelves (cached 60 s); the recent-search shelves fill in on the client, since only the browser knows them.

## Test Plan

- API unit: `rankDiscover` (order, ties, badges and precedence, thresholds).
- API e2e: `/v1/discover` with seeded orders (paid, unpaid), sold-out and unapproved shops, rayons, cache header, raw body without personal fields.
- Web Vitest: idle page with recent searches (fake API), loading, failure + retry, empty catalogue, badges fr/en, end tile with 1–3 books.
- Browser check (cdt, 390 and 1440 px, fr and en).

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | popular order and badges | |
| 2 | rayon shelves | |
| 3 | cache and no personal data | |
| 4 | recent-search shelves | |
| 5 | loading, failure, empty | |
| 6 | badge copy, one at most | |
| 7 | browser check | |
