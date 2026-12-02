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
- **Per-shop stock through an interface `shops` owns no part of** (01/12/2026): `common/shop-stock/shop-stock.ts` declares `ShopStockReader` (copies in stock and used copies per shop id); the catalogue implements it on its seam (`catalog/shop-stock.service.ts` → `stockPerShop()` in `in-stock-copies.ts`, approved shops only, by `Listing_storeId_idx`) and provides it app-wide (`ShopStockModule`, `@Global`, imported by `CatalogModule`). `shops` injects the abstract class and never imports `catalog` (lint:deps green); `catalog` reads shops only in `in-stock-copies.ts`. `shops.module.ts` is untouched. Rejected: `shops` reading `Listing` itself (a second in-stock rule, epic 04's table), and `catalog` serving `/v1/stores` (the story puts the route in `shops`).
- **The list holds every approved shop, unpaged.** Shops are few (one per bookseller, each reviewed by hand); the stock is read only for them. To revisit with pagination when they number in the hundreds (epic 10).
- **City chips count with the other filters applied** (« Yaoundé · 1 » under « Occasion »), the selected city stays a chip even at 0; a city or a condition is one at a time, tapping the current chip clears it, « Toutes » clears all. Chips are links: the filter is in the URL and works without JavaScript.
- **« Afficher N livres de plus » says the true N** (vault rule *ui-no-fake-data*): 20 while 20 or more remain, otherwise what remains (25 copies: 20, then « Afficher 5 livres de plus »). The search answers 24 a page: the shelf shows 20 at a time and reads the next page (its `next` cursor) only when the loaded ones run out. Proposé à l'humain le 02/12 (carte Trello), en attente; criterion 3 stays `[~]` until then.
- **« En stock » counts copies, the shelf counts listings** (review round 1): both follow rule P3 (quantity above zero) and the home. The figure is the sum of the quantities (« 25 livres », the home's wording for the same `inStock`, under the « En stock » eyebrow as on board Boutique); the shelf shows one card per listing (a listing of 19 new copies is one card). Kept as « livres » to match the home rather than coin a new word.
- **The list's eyebrow says what it counts** (review round 1): with no filter, every approved shop (« 9 boutiques vérifiées »); with filters, the shops they keep, named: « 1 boutique vérifiée à Douala · Occasion ».
- **`/sell`'s table states only what exists** (review round 1): no low-stock alert, no dispute delay or photo arbitration (epic 09 sets them): « Réserve l'exemplaire 15 min pendant le paiement », « Examine chaque litige avec vous et le lecteur » / « Donnez votre version ».
- **`since` is the approval month in Cameroon** (`reviewedAt`, Africa/Douala); an ownerless seed shop, never reviewed, uses its creation date.
- **One commission constant**, `COMMISSION_RATE_PERCENT` (and `commissionXaf`) in `packages/shared/src/money.ts`, behind `/sell`, the `/stores` call and the home's « 10 % de commission » (its message now takes `{rate}`). The rate an order pays is still copied onto it at payment (epic 08).
- **Every reader « Vendre » / « Ouvrir ma boutique » link leads to `/sell`** (the two home links of the story, plus the home's shelf spine and empty arrivals, the top bar's « Vendre », the footer and the sign-up line), no longer to the gated `/seller`. The home's shops are now links to their page (06-04 held them back until it existed).
- **« Voir la vitrine »** (06-03 Decisions): the book page's « La boutique » drawer gets the action, and the desktop « Vendu par » name links to `/stores/<slug>` (board Livre); board Livre-mobile's commented-out button is restored.
- **The 03-01 store-page web tests move** from `onboarding.test.tsx` to `stores.test.tsx` (this story owns the page).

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
