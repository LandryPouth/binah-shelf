# Story 18-03 — Remonter sans monopoliser

## User Value

The owner wants reliable shops to come up in search, without hiding the others and without one shop taking all the readers. Reliability becomes a small, bounded weight inside the same relevance tier — never a filter, never above relevance — and the result list guarantees variety: no long run of one shop, and a place for new shops, which start neutral.

**Must land first:** 18-01; epic 06 search (`search.service.ts` tiers), 16-01 (price range), 16-03 (« Livres » shelves).

## Requirements

- Search ranking (`apps/api/src/catalog/search.service.ts`, default sort « Pertinence » only; « Prix » and « Nouveautés » sorts are never touched): within a relevance tier (the existing `tier` / `weak` keys), the order uses `boost(lead shop)`: **Très fiable +1, Fiable 0, Nouveau 0, À surveiller −1** as a secondary key, then the existing keys. A tier is never crossed: a less relevant book never passes a more relevant one.
- Diversity (re-rank of each page of 20, deterministic): at most 2 consecutive cards whose cheapest offer is from the same shop; at most 30 % of a first page led by one shop when others are relevant.
- New shops' chance: when a shop approved < 90 days has a relevant result on the page's tier, one of the first 10 places goes to it (« Nouvelle boutique » badge), rotating among eligible new shops by a daily seed.
- Book page (P5): offers stay ordered by price; between offers at the **same price**, the more reliable shop first (tie-break only).
- « Libraires » list and « Livres » shelves (16-03): same bounded boost and diversity.
- All weights are named constants in `discover-rank.ts`, changed only by a story (no admin knob at first).

## Acceptance Criteria

- [ ] Given two books in the same relevance tier, one led by a « Très fiable » shop, When a reader searches, Then that book comes first; Given a more relevant book led by a « Nouveau » shop, Then it stays above both.
- [ ] Given 6 relevant books all led by the same shop, When the page renders, Then no more than 2 of them follow each other while other shops have relevant books.
- [ ] Given a shop approved 20 days ago with a relevant book in the tier, When the first page renders, Then it appears among the first 10 places.
- [ ] Given the sort « Prix croissant », When results render, Then the order is by price only, unchanged by reliability.
- [ ] Given two offers at the same price on a book page, When it renders, Then the more reliable shop's offer comes first; at different prices, price order holds.

## Edge Cases

- Every relevant result from one shop: diversity cannot apply, the list shows them.
- A level change mid-pagination: the cursor carries the boost value read at the first page.

## Out of Scope

Paid promotion (out of the MVP, P-rules); personalised ranking.
