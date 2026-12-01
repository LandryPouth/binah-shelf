# Tasks — Story 03-05

## Status

in-progress

## Pre-Implementation

- [x] Check 03-01 has landed on the epic branch; otherwise stop
- [x] Read boards Libraires, Libraires-mobile, Boutique, Boutique-mobile, Vendre, Vendre-mobile; 06-02's shop filter
- [x] Set a worktree-own `TEST_DATABASE_URL` (chain A runs beside)

## Implementation

- [x] Failing e2e: criteria 1, 2, 4, 5
- [x] `GET /v1/stores` and the grown `GET /v1/stores/{slug}`; OpenAPI regenerated
- [x] `/stores` and `/stores/[slug]` from the boards, empty state, metadata
- [x] `/sell` from boards Vendre, Vendre-mobile; home links to `/sell`

## Validation

- [x] Commands of `plan.md` green
- [x] `cdt` at 390 px and 1440 px

## Human to-do

## Result

- API (`shops`, public): `GET /v1/stores?city=&speciality=&condition=` (approved shops by name, `inStock`, `conditions`, per-city counts with the other filters applied); `GET /v1/stores/{slug}` grows `tagline`, `address`, `specialities`, `activityType`, `since`, `inStock`, `usedInStock`. Allowlisted columns; never phone, owner, status or review note.
- Stock per shop through `ShopStockReader` (`common/shop-stock`), implemented by the catalogue on its seam (`stockPerShop()` in `in-stock-copies.ts`), provided by the global `ShopStockModule`; `shops` never imports `catalog` (plan.md Decisions). `shops.module.ts` unchanged.
- Shared: `COMMISSION_RATE_PERCENT` and `commissionXaf` (`packages/shared/src/money.ts`).
- Web: `/stores` (boards Libraires), `/stores/[slug]` (boards Boutique, Etats' empty shelf), `/sell` (boards Vendre), `lib/stores.ts`, `components/stores/*`, `components/sell/*`, `stores` and `sell` messages; the home's storefront drawing moved to `components/stores/storefront.tsx`; reader « Vendre » links → `/sell`; home shops link to their page; book page « Voir la vitrine » (drawer) and « Vendu par » link.
- Tests: `apps/api/test/stores.e2e-spec.ts` (5), `apps/api/src/shops/public-stores.spec.ts`, `apps/api/test/shops.e2e-spec.ts` (03-01's page body grown), `packages/shared/src/money.test.ts`, `apps/web/__tests__/stores.test.tsx` (9, includes the two 03-01 store-page tests moved from `onboarding.test.tsx`), `apps/web/__tests__/sell.test.tsx` (3), `home.test.tsx` and `book-page.test.tsx` updated for the links.
- `cdt` (dev DB `binah_e0305` with seed shops given specialities, a tagline and an address, one pending and one empty approved shop with a long name; web 3130, API 4131 because 4130 was held by the 03-02 worktree's API): `/stores`, `/stores?condition=USED`, `/stores/page-237`, `/sell`, `/books/les-impatientes` at 390 and 1440, the empty long-named shop at 1440: no horizontal overflow, no console error. Round 1 found the shop page's client strings untranslated (the `stores` group was not sent to the browser): fixed with a `stores` client segment (`lib/client-messages.ts`) and a test; « 0 livre » became « Aucun livre ». The empty shop at 390 and the pending shop's 404 were not captured (the shared `cdt` daemon timed out under another session's load); both are covered by `stores.test.tsx` and the e2e.
- Gaps with the boards, by decision or for lack of data: no « Voir sur la carte », « Retrait possible » chip, followers, delivery modes, preparation, clips, « Suivre », hours, returns, rayon tabs on the shop page; « Tarif » instead of « Tarif du pilote »; 10 % instead of 5 %.

- The verify notes `onboarding.test.tsx` lost assertions: its two `/stores/[slug]` tests (03-01) moved, strengthened, to `stores.test.tsx` (« its title and description; any other slug, pending included, is a real 404 » and « shop page, more and in-shop search »); nothing was dropped.

- Review round 1 (2 P2, 6 P3), all fixed, red tests first: the shelf's search is cancelled by any change of the words, a clear included (P2-1), and a clear always ends busy (P2-2); the native search clear and decoration are hidden; a shelf counted in stock whose search comes back empty shows board Etats' empty state; the list's eyebrow names its filters; « Afficher N de plus » kept at the true count, proposed to the human (02/12); « En stock » vs listings recorded; `/sell`'s stock and dispute rows state only what exists.

### Rollback Notes

Revert the story's commits; no migration. `/stores` goes back to the placeholder and `/stores/<slug>` to 03-01's bare page; `/sell` disappears; reader « Vendre » links go back to `/seller`; regenerate the OpenAPI files. Files: `apps/api/src/shops/public-stores.*`, `apps/api/src/catalog/{shop-stock.service,in-stock-copies,catalog.module}.ts`, `apps/api/src/common/shop-stock/`, `packages/shared/src/money.ts`, `apps/web/{app/(reader)/stores,app/(reader)/sell,components/stores,components/sell,lib/stores.ts}`, the home and shell links, the book page link, `fr.json` (`stores`, `sell`, `home.seller.commission`).

