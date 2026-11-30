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
- **`GET /v1/home` is unthrottled, memoised 60 s in process, and time-limited** (review round 1): the web server asks it for every visitor from one address, so the global per-client throttle would 429 a cold home under load; instead `HomeService.cached` reads the database at most once a minute per process (failures not kept), the three reads run in one transaction with `statement_timeout` 2 s (503 `HOME_TOO_SLOW`), and `s-maxage=60` lets a shared cache hold it. A partial index `Listing(createdAt DESC) WHERE quantity > 0` was considered and not added: `DISTINCT ON (bookId)` still reads every in-stock copy, the memo bounds that to one read a minute, and a migration is out of this story's scope; revisit if the catalogue grows past the search's p95 scale.
- **The home reads copies and shops only through in-stock-copies.ts** (review round 1): `inStockCopyDetails` and `shopsInStock` join `inStockCopies` / `copyDetails` there; the in-stock rule (`quantity > 0`) and the shop's columns are written once in that file.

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

## Review findings

### Round 1

Security/API (no P1):

- **P2-1** unbounded public reads, no timeout → the three reads in one batched `$transaction` with `set_config('statement_timeout', 2000, true)`; a timeout answers 503 `HOME_TOO_SLOW` (OpenAPI documented, client regenerated); `Cache-Control: public, max-age=60, s-maxage=60`; 60 s in-process memo (`HomeService.cached`). Index: considered, not added (Decisions). Tests: `home.e2e-spec.ts` « stopped at its time limit », « the route reuses one read for 60 s »; red without `set_config` and without the memo, green with them.
- **P2-2** home bypassed the seam → `inStockCopyDetails()` and `shopsInStock()` added to `in-stock-copies.ts`, with `IN_STOCK` and `STORE_COLUMNS` shared by every fragment; `home.service.ts` has no `quantity` nor store column left; module comment back to one seam. Red: `quantity >= 0` in `IN_STOCK` turns « public, in stock, one copy per book » red.
- **P3-1** shared rate-limit bucket → `@SkipThrottle()` on `GET /v1/home`, made safe by the memo and the timeout; `rate-limits.e2e-spec.ts` « the public home is not throttled » (6 calls past a limit of 4; red with the guard back).
- **P3-2** no fetch timeout → `signal: AbortSignal.timeout(3000)` (`HOME_FETCH_TIMEOUT_MS`); `home-client.test.ts`. Seen in the browser: API stopped, the page gave up at 3 s and showed the error states.
- **P3-3** silent `catch {}` → `console.error("home: GET /v1/home failed", error)` (the web has no logger; the server log); asserted in « the API down ».
- **P3-4** example could carry a refused photo → 5 used candidates, the first whose photo `allowedPhotoUrl` keeps wins, else the newest; e2e « the example is a used copy whose photo the reader may see… » (red without the pick).
- **P3-5** OpenAPI documented only 200 → 503 `HOME_TOO_SLOW` with `ApiErrorDto`; no 429 since the route is no longer throttled (said in the 200's description); client regenerated, `api:check` green.

Tests/spec/UI (no P1):

- **P2-1** shops linked to `/stores/<slug>` (404 until epic 03) → no link per shop; « Toutes les boutiques → » (`/stores`, a placeholder page) stays; the test asserts it is the section's only link (red with the per-shop link back).
- **P2-2** « `next.revalidate` is dropped by openapi-fetch » → settled by `apps/web/__tests__/home-client.test.ts`: openapi-fetch 0.17 copies an option the `Request` does not know onto the Request (`request.next`), and Next 16.4's patched fetch reads `init.next ?? input.next` (`patch-fetch.js`, `getNextField`). The test reads the stub fetch's arguments the same way: `revalidate` 60 reaches fetch. The security reviewer was right; no code change was needed beyond the test (red with the option removed).
- **P3-1** keyboard test only re-read classes → it now Tabs from the last chip to the first spine, then the next; the lift and focus are guarded by computed style in the browser (`cdt`: `translate: 0px -40px`, outline solid accent), noted in tasks.md.
- **P3-2** fewer than 3 books lost the shelf line and « Faites défiler » → the room keeps its height and the line and row stay; the hint text is kept invisible (its place kept) since there are no books to pass over.
- **P3-3** `aria-labelledby="arrivages"` pointed at nothing when the API is down → `HomeError` takes a `titleId`; the test checks every `aria-labelledby` resolves.
- **P3-4** API down left a blank shelf and silently dropped « Les libraires » → the error state stands in the shelf's room and in the shops' section too (three data sections, three error states), as the spec's edge case says.
- **P3-5** storefront radius and desktop columns → `rounded-none` (board `.k .storefront`), 4 columns on desktop (board), checked by computed style.
- **P3-6** « Livraison · 1 500 F » had no rule behind it → « Livraison »; test asserts no amount.
- **P3-7** spine focus ring hidden under the inset ring → outline focus (`outline-solid outline-2 outline-offset-2 outline-accent`); seen in `cdt` (Tailwind 4 needs `outline-solid` after `outline-none`, caught there).
- **P3-8** criterion 4 said « titled » → spec criterion 4 now says the eyebrow switches, the title stays.

## Rollback

Revert the merge; the placeholder home comes back. No schema change.
