# Plan — Story 06-04

## Implementation Context

Likely files:
- `apps/api/src/catalog/{home.controller,home.service,home.dto}.ts`; `apps/api/test/home.e2e-spec.ts`;
- `apps/web/app/(reader)/page.tsx`, `apps/web/components/home/{hero,hero-shelf,arrivals,principle,how-it-works,bookshops,phase-two,seller-call}.tsx`, `apps/web/lib/home.ts`;
- `apps/web/__tests__/home.test.tsx`;
- `apps/web/messages/fr.json` (the board's copy, word for word);
- regenerated `apps/api/openapi.json`, `packages/openapi-client/src/schema.ts`.

Search anchors: `useHeroSearchPassed` / `HERO_SEARCH_ATTRIBUTE` (`packages/ui/src/hooks/use-hero-search.ts`), `isHome` in `reader-navigation.tsx` (read only, not changed), the footer's shelf drawing (`packages/ui/src/components/site-footer.tsx`), `Rail`, `BookCover`, the listing card of 06-01.

Execution mode: `STANDARD`. Scout pre-step: `no`.

Avoid: `reader-navigation.tsx` and `top-nav.tsx` (epic 02 and story 06-05 change them); the connected home; identity.

Validation focus:
- no data written in components (seed only);
- the fallback of every data section (0, few, many);
- keyboard and reduced motion on the shelf.

## Technical Notes

- « This week » is the last 7 days in Africa/Douala time, computed by the API, so the web does not guess a time zone.
- The 60 s cache is a `Cache-Control` header for the rewrite and Next's `revalidate`, not an in-process store.
- If 06-02 has not landed when this story starts, the chips use plain `q` values; a line in `## Result` says which, and 06-02 or 06-05 switches them to filters.

## Decisions

- **One endpoint for the home** instead of four calls: one round trip on 3G, one cache entry.
- **Arrivals and the example reuse `SearchItemDto`** (implementation): the web reuses the search's `ListingCard` (with a `tile` layout for the rail) instead of a second card for the same copy.
- **The web asks `/v1/home` with its own client, not the visitor's** (implementation): the answer is the same for everyone and cached 60 s, so per-visitor throttling buys nothing; no cookie is forwarded.
- **The week boundary is computed in TypeScript** (`weekStart`, Douala is UTC+1 without DST) and compared in memory on the ≤ 12 newest copies: testable at a chosen « now » without touching the database clock.
- **Every data section has a drawn fallback** (vault rule *ui-never-empty*): the sections shrink to a real alternative, never a hole or zeros.

## Test Plan

- API e2e for criterion 7 and the « this week » boundary.
- Web: Vitest for criteria 4–6 with fixtures (0, 2, 5, 12 copies; no used copy; no shop).
- Browser: `cdt` at 390 and 1440 px for criteria 1–3; keyboard and reduced motion with `cdt emulate`.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | sections from the boards, real data | `apps/web/__tests__/home.test.tsx::sections in the boards' order from the API`; `cdt` at 390 and 1440 px |
| 2 | hero search and chips | `apps/web/__tests__/home.test.tsx::hero search and chips link to search` |
| 3 | bar search after the hero | `cdt` scroll check (epic 01 behaviour, `packages/ui` test kept green) |
| 4 | arrivals title and fallback | `apps/web/__tests__/home.test.tsx::arrivals this week or latest` |
| 5 | empty catalogue | `apps/web/__tests__/home.test.tsx::no copy in stock leaves no empty box` |
| 6 | shelf keyboard, reduced motion | `apps/web/__tests__/home.test.tsx::shelf spine by keyboard`; `cdt emulate` reduced motion |
| 7 | home endpoint | `apps/api/test/home.e2e-spec.ts::public, in stock, one copy per book` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; the placeholder home comes back. No schema change.
