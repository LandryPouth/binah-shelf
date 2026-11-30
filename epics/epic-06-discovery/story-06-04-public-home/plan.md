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

- **The shelf and « Les libraires » are a varied mix that turns each day** (30/11/2026, choisi par l'humain, among « les plus récents », « les plus gros stocks » and « un mélange varié avec rotation quotidienne »): hero shelf — at most 2 books per bookshop, titles offered by several bookshops first (a demand signal), then copies with a real photo (one `allowedPhotoUrl` keeps), then a rotation that changes each Douala calendar day; « Les libraires » — a daily rotation among the shops with stock, not always the biggest; « Arrivés cette semaine / Derniers arrivés » stays sorted by date (its title says so).
- **The rotation is a hash of (Douala day, id)** (implementation): `md5(day || id)` orders the books and the shops within their priority, `day` the Douala calendar date (`doualaDay`, `home-week.ts`) bound as a parameter. Stable all day (cache-friendly), another order the next day, testable with a fixed clock, no state stored. The SQL reads copies and shops only through `inStockCopyDetails()` / `shopsInStock()` of `in-stock-copies.ts`: the in-stock rule and the shop's columns stay written once. Each shop's books are ranked by a window (`ROW_NUMBER() OVER (PARTITION BY shop)`) so the cap is enforced in the database; 24 candidates come back and `pickShelf` (TypeScript) takes 6, demoting a photo `allowedPhotoUrl` would drop. Every statement bounded (6 / 12 / 5 / 24 / 6 rows) and inside the 2 s transaction; the e2e times the home on 20 000 copies in 50 shops.
- **The cap of 2 per shop gives way only when other shops cannot fill the shelf** (implementation): with one or two bookshops a strict cap would leave a shelf of 2–4 books and a hole (vault rule *ui-never-empty*); the rows past a shop's 2 first are read after every capped row, so with 3 shops or more the cap holds, and with fewer the shelf is topped up with their other books. E2e: « one bookshop with 5 books: its 5 books fill the shelf ».
- **The 60 s memo is keyed by the Douala day** (implementation): `HomeService.cached` reuses its read only for the same `doualaDay`, so the new day's mix is read at the first call after midnight, never up to 60 s later from this process. Shared caches (`s-maxage=60`) and Next's `revalidate: 60` may still serve the old day for up to 60 s: accepted, the human's rule is a daily rotation, not a midnight deadline.
- **Every data section is drawn at every level** (human's request of 30/11/2026, vault rule *ui-never-empty*): loading — the page streams, each data section behind a `Suspense` reading the one home promise with `use`, its fallback the section's placeholders (`bg-mist`, pulsing only without reduced motion, « Chargement… » in an `<output>`); failure — the error state (round 1); 0 / few data — the shelf keeps six places (books, a spine inviting bookshops, the free places outlined), the rail ends with a bookshops' tile stretched to the row's end when it has fewer than 6 copies, the shops' grid ends its last row with a « Votre boutique ici. » tile sized to the free columns (2 to a row on a phone, 4 on desktop). Every tile and spine is an action (`/seller`), never a made-up book or shop. The shelf's « fewer than 3 books → not drawn » is replaced: an empty room was the hole the human asked to remove. « Les libraires » stays left out with no shop at all: the arrivals and the seller block already invite bookshops twice.

- **The hero moves as board Main does** (30/11/2026, demandé par l'humain: « le hero n'est pas statique »; the earlier « static lamp » deviation is withdrawn): the board's `.lamp.idle` drift and pointer follow, `.rise` / `.d1` / `.d2`, `.draw` with `.w1`–`.w5`, `.drop` with `.s1`–`.s6`, `.ribbon` and `.lift`, same keyframes, durations, easings and delays, as `--animate-bs-*` tokens in `packages/ui/src/styles/tokens.css` (so the global reduced-motion rule stops them too) and `motion-safe:` classes; no library. Two changes of technique, same motion: the lamp moves by `translate` of a box the hero's size (the board animates `left`/`top`, which lays out every frame), and its pointer follow is a small client component writing two CSS variables (no React render per move; mouse only, a finger scrolls). The board's sixth drop is its glasses drawing; here the sixth book takes that delay.
- **The outlined word is drawn with a non-scaling 2 px stroke** (30/11/2026, demandé par l'humain: « le nom sur la landing est flou »): the svg shrinks to the shelf's height (scale ≈ 0.79), which made the board's 1.7 stroke a ≈ 1.3 px grey hairline; `vector-effect: non-scaling-stroke` keeps 2 CSS px at every size (≥ the board's ≈ 1.5 px on screen), drawn over the fill as on the board.
- **On a phone the hero fills the first screen and its books stand tall, behind the chips** (30/11/2026, demandé par l'humain: « les livres en mobile sont trop bas », « le dock cache le bas du hero », « rends les livres un peu plus longs… ils peuvent passer derrière les pilules… tu n'es pas obligé de respecter la maquette », « le hero doit remplir tout l'écran »; libre interprétation demandée par l'humain, écart à la maquette assumé). Critique (impeccable `critique`, single context since this run is delegated; detector: one advisory, the lift's spring `cubic-bezier(.2,1.5,.4,1)`, kept: it is board Main's spring): (1) the 128 px spines read as stubs, not books, and the titles were cut to 3–6 letters, so the shelf — the hero's proof that real bookshops stock real books — looked like a bar chart; (2) the first screen ended in a band of empty space between the shelf and the dock while the books were squeezed; (3) the chips and the shelf were two flat bands with no relation; (4) the next section's eyebrow peeked under the dock, so the hero did not read as one screen. Chosen: the hero is `min-h-[calc(100svh-84px)]` on a phone (84 = the sticky top bar 60 + the page frame's top padding 24; `svh` because `vh` is the tall viewport, under the URL bar, and `dvh` resizes while scrolling), a flex column whose shelf takes the height left down to the dock's clearance (`pb` 92 px + safe area); the spines are 48 px wide and 260–340 px tall (the room grows from 260 to 340 with the screen, flex-basis 0 so a long title cannot stretch it) and rise 120 px behind the search and the chips — layering, not overlap: the hero's words are `relative z-10` on their glass, the books behind; a spine hovered or focused comes in front (`z-20`) and lifts with its title and « Voir le livre → ». Kept from the board: the shelf's line that grounds them, the varied heights, the drop and ribbon motion, the crisp outlined word on desktop. Not taken: a lean on some spines and the outlined « Binah » behind the books on a phone (both add noise behind readable chips; the word stays a desktop piece). Measured with `cdt`: at 390 × 844 the hero is 84 → 844 px, the next section starts at 844, the spines' tops are 497–564, « Faites défiler » ends at 752 above the dock's 760; at 430 × 932 the hero ends at 932 with 340 px spines; at 375 × 667 it grows to 838 px (no squeeze). Desktop unchanged (it already fits one 1440 × 900 screen); the critique found nothing there worth changing.
- **Next.js's dev badge moved to the top right** (30/11/2026, demandé par l'humain): its default bottom-left place covered the dock's first tab in development (« Accueil » read « cueil »); `devIndicators: { position: "top-right" }` in `apps/web/next.config.ts`, dev only.
- **Hero title « Les livres de vos libraires, *sur une seule étagère.* »** (30/11/2026, titre choisi par l'humain, replacing « Tous les livres du pays, … »: generic, names no country in case the service grows); `text-balance` keeps it in three even lines at 390. The site's metadata does not repeat it. Left as they are (not the home hero): board `Main` and `Identite` still show the old line, board `Vendre` says « ouvert à tout le pays. » (epic 03's page).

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
| 8 | mix: 2 per shop, several shops first, photo | `home.e2e-spec.ts::the shelf has at most 2 books of one bookshop…`, `…titles offered by several bookshops come first, then copies with a photo`, `…a photo the reader would not see is not preferred`, `…one bookshop with 5 books…` |
| 9 | daily rotation, memo per day | `home.e2e-spec.ts::the same selection all day, another the next day; the shops turn too`, `…the memo does not outlive the Douala day…`; `home-week.spec.ts::doualaDay` |
| 10 | 20 000 copies, 50 shops | `home.e2e-spec.ts::20 000 copies in 50 shops…` |
| 11 | loading placeholders | `apps/web/__tests__/home.test.tsx::while the data loads…` |
| 12 | 0 / 1 / 2 / few per section | `home.test.tsx::every data level is drawn` (shelf 0/1/2/5/6, arrivals 1/2/3/5/6/12, shops 1/2/3/4/5/6, one copy one shop) |
| 13 | each level seen at 390 / 1440 | `cdt` on `binah_e06e_test` seeded per level |
| 14 | hero motion, reduced motion | `home.test.tsx::the hero moves as on board Main…` (each motion behind `motion-safe:`, delays, lamp follows the mouse only, still with reduced motion); `packages/ui/src/styles/reduced-motion.test.ts` (hero keyframes are `animate-bs-*`); `cdt` computed `animation-name` with and without `prefersReducedMotion` |
| 15 | crisp word | `home.test.tsx::the outlined « Binah » keeps a 2 px stroke…`; `cdt` crops at dpr 1 and 2 |
| 16 | phone first screen, title | `cdt` at 390 × 844 (spine tops 680–718 px); `home.test.tsx::sections in the boards' order` (title) |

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
