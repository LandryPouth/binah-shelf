# Epic 16 — Une app qui paraît rapide et jamais vide

## Intent

Three asks of the owner (13/12/2026), made while the run was unattended: « je te laisse trouver la meilleure façon de faire tout ça, run tout auto ».

1. A thin loading bar at the top of the app on every link click, or action that loads, as in the owner's other app: the reader sees at once that their tap was taken.
2. « Livres » (`/search` with no query) is never a blank page: shelves of books chosen from the visitor's recent searches, or the most asked-for, each book with an honest badge.
3. The book page header says « N boutiques » and the price range « min – max » instead of « dès min ».

Each choice below was made by the run on the best option, recorded as `Assumption (owner absent 13/12)`, and listed in the run's « Au retour » for the owner to confirm or change.

## Decisions of the owner

- 13/12: the three asks above, words quoted in each story's spec.
- 13/12: « run tout auto »: the run settles the design and the data choices itself.

## Decisions taken for the owner (`Assumption (owner absent 13/12)`)

- **The bar is `nextjs-toploader`**, the library the other app uses, in the accent colour token, 3 px, no spinner. Programmatic navigations go through one `useNavigate` hook; awaited actions through one `trackLoading(promise)` helper. No hand-rolled progress logic.
- **Recent searches stay in the browser** (the existing `lib/recent-searches.ts` store), never sent to or kept by the server beyond the ordinary search request. The signed-in, server-side tastes and views belong to story 11-07 (« Pour vous »), which this epic does not duplicate.
- **« Les plus demandés » counts what already exists**: distinct buyers of paid orders over 30 days, then the number of shops with the book in stock, then recent arrivals. No view counting, no invented number.
- **Badges are three, one per card at most**: « Très demandé », « Nouveau », « Dans N boutiques », each from a real signal; none when no signal holds.
- **The book page range** reads « 3 800 – 7 500 F »: one currency mark, an en dash between thin spaces; one price when the lowest equals the highest.

## Backbone

```text
s1                     (book page range: alone, small, runs now)
epic 15 ──► s2         (the loading bar: after 15-06 rewrites the seller forms, so the actions it wraps exist)
epic 15 ──► s3         (the shelves: after 15-01 and 15-03 change the book card and the search ranking)

Order: s1 now, in parallel with epic 15; s2 and s3 right after epic 15, before epic 11.
```

- **s1 — « N boutiques · min – max » on the book page** · `QUICK`
  - `offerSummary` gains `maxPriceXaf`; the header and the phone's glass bar show the range.
- **s2 — The loading bar at the top** · `STANDARD`
  - `nextjs-toploader` in the root layout; `useNavigate` for every `router.push`/`replace`; `trackLoading` for awaited actions; a click guard so inert clicks inside links never light it.
- **s3 — « Livres » never blank: shelves and badges** · `STANDARD`
  - `GET /v1/discover` (public, cached 60 s): « Les plus demandés » and one shelf per rayon in stock, with badges.
  - The idle page adds « Pour « <recherche> » » shelves from the browser's last 3 searches, then the server's shelves.

Migrations: s3 adds one index, `Order_status_paidAt_idx` (additive), for its paid-orders read.

Shared files:
- `apps/web/messages/{fr,en}.json`: s1 `book.offers`, s2 none (an accessible label), s3 `search.discover.*` (`forQuery`, `popular`, `seeAll`, `seeAllOf`, `shelf`, `loading`, `badges.*`, `empty`, `sellTile`). Same keys in both, 12-07's checks.
- `apps/web/app/[locale]/(reader)/books/[slug]/page.tsx`: s1 only.
- `apps/web/app/[locale]/(reader)/search/idle.tsx`: s3 only.
- `apps/web/components/catalog/book-card.tsx`: s3 adds the badge slot (after 15-01 and 15-03 have landed their changes).
- `apps/web/app/[locale]/layout.tsx` (or the root layout): s2 only.
- Generated OpenAPI files: s1 and s3; on conflict take either side, then `pnpm run generate:api`.

## Context Strategy

- Default mode `STANDARD`; s1 is `QUICK` (one derived number, display). No money moves, no access rule, no personal data leaves the browser.
- Patterns in binah:
  - the home's cached public answer and statement timeout: `catalog/home.service.ts` (`HOME_MAX_AGE_S`, `HOME_STATEMENT_TIMEOUT_MS`, `pickShelf`);
  - book cards: `catalog/book-cards.ts`, `components/catalog/book-card.tsx`;
  - recent searches: `apps/web/lib/recent-searches.ts`, `components/search/recent-searches.tsx`;
  - rayons: `Rayon` enum, `components/search/rayon-chips.tsx`;
  - prices: `formatPrice` / `priceDigits` in `packages/shared/src/format.ts`;
  - horizontal rows: `ScrollArea` from `packages/ui`, bar at the edge.
- Heavy operations through `binah-heavy`.

## Human prerequisites

None.

## Dependencies on other epics

- s1: none (story 04-06's book page, 12-03's price format).
- s2: after epic 15 (15-06 replaces `ListingForm` / `ListingEditor`, whose submits it wraps).
- s3: after 15-01 (cover first on cards) and 15-03 (aliases in search); 11-07 later reuses its shelf component for the signed-in home if it fits, never the other way round.

## Readiness

ready — every product choice is settled (owner's asks, then the run's assumptions above). Nothing blocks s1.
