# Plan — Story 03-05

## Implementation Context

Likely files:
- `apps/api/src/shops/public-stores.{controller,service,dto}.ts` (this story owns them; 03-01 created the controller with one route), one registration line in `shops.module.ts`;
- the per-shop copy counts: through `apps/api/src/catalog`'s exported service (`catalog` → `shops/public` is allowed, `shops` → `catalog` is forbidden), so the public list is assembled where both are reachable — record the choice (e.g. `catalog` exposes `GET /v1/stores` counts, or `shops` returns shops and the web asks counts from catalog);
- `apps/api/test/stores.e2e-spec.ts`;
- `apps/web/app/(reader)/stores/page.tsx`, `apps/web/app/(reader)/stores/[slug]/page.tsx`, `apps/web/components/stores/*`, `apps/web/lib/stores.ts`, `apps/web/__tests__/stores.test.tsx`, `apps/web/messages/fr.json` (`stores`);
- `apps/web/app/(reader)/sell/page.tsx`, `apps/web/components/sell/*`, the two home links, `apps/web/__tests__/sell.test.tsx`, `fr.json` (`sell`);
- regenerated OpenAPI files.

Search anchors: `ListingCard` (`apps/web/components/catalog/listing-card.tsx`), 06-02's shop filter in `apps/api/src/catalog/search.*`, `HomeStoreDto` and `storesOfTheDay` in `home.service.ts`, the bookshop rows of `apps/web/components/home/bookshops.tsx` (reuse their spines).

Execution mode: `STANDARD` (public reads, no migration; the approved-only rule is 03-01's and is re-proved here). Scout pre-step: `no`.

Avoid: `apps/web/app/(onboarding)/**`, `apps/api/src/shops/shop-application.*` and `apps/api/src/admin/**` (chain 03-02 → 03-04 runs beside this story).

Validation focus: no private field in a public response (criterion 4, an allowlisted DTO); pending and refused shops invisible; both widths.

## Decisions

- **The shop's copies come from `/v1/search` with the shop filter** (06-02), not a new endpoint: one place decides what a reader sees of a copy.
- **Public DTO is an allowlist** of fields; a test fails if a private field appears.

## Test Plan

- e2e for criteria 1, 2, 4, 5 (API side); Web Vitest for the rows, chips and the shop page states.
- Browser: `cdt` at 390 and 1440 px on the seed shops.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | approved only, city counts | `apps/api/test/stores.e2e-spec.ts::lists approved shops with city counts`; `apps/web/__tests__/stores.test.tsx`; `cdt` |
| 2 | used filter | `apps/api/test/stores.e2e-spec.ts::condition filter`; `apps/web/__tests__/stores.test.tsx::filter kept in the URL` |
| 3 | shop page from the boards | `apps/web/__tests__/stores.test.tsx::shop page, more and in-shop search`; `cdt` |
| 4 | no private field | `apps/api/test/stores.e2e-spec.ts::public responses hold no private field` |
| 5 | empty shop | `apps/api/test/stores.e2e-spec.ts::approved shop with no copies answers 200` |
| 6 | `/sell` from the boards, rate from the constant | `apps/web/__tests__/sell.test.tsx::10 % and the example follow the constant`; `cdt` |
| 7 | « Ouvrir ma boutique » and home links | `apps/web/__tests__/sell.test.tsx::links to onboarding and from the home` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; no migration. `/stores` goes back to 03-01's bare shop page and the placeholder list; `/sell` disappears and the home links go back to `/seller`.
