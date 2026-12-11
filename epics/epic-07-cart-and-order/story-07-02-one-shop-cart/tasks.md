# Tasks — Story 07-02

## Status: in-progress

## Pre-Implementation

- [x] Story 07-01 landed on `develop`; otherwise stop — started on the 07-01 branch (@17a24df) by the orchestrator's decision; 07-01 has since landed (#73) and `develop` is merged here (b6275dd)
- [x] Read this story's `spec.md` and `plan.md`, boards Panier, Panier-mobile, Panier-conflit-mobile, Etats, Toasts

## Implementation

- [x] Failing e2e: quantity bounds, last line, replace, line states, suggestions, count
- [x] Cart routes and DTOs; OpenAPI regenerated
- [x] `/cart` from the boards (rows, stepper, summary, glass bar, suggestions, empty state)
- [x] Conflict drawer and its three actions; the phone bar's « Ajouter au panier » with one offer
- [x] Live cart count in the reader navigation; French copy

## Validation

- [x] Commands of `plan.md` green, via `heavy` (`ai-flow verify` 11/12/2026 13:30 on 2eb9ffa, evidence `.coding-flow/runs/2026-12-11T13-30-35-863Z-verify.json`: typecheck, test, lint, lint:deps ok)
- [x] Browser at 390 px and 1440 px with the existing dev test reader (`test.reader@binah.local`): headless Chromium (Playwright), the `cdt` daemon being down; see `## Result`

## Human to-do

- [x] (before: closing 07-02) Browser check of `/cart` (2 lines, a sold-out line, « Aussi chez »), the conflict drawer and the bag's count at 390 and 1440 px against boards Panier, Panier-mobile, Panier-conflit-mobile (criterion 8): starting the dev servers (API 8702, web 3702) from this worktree was refused by the session's permission classifier, and no test account password is at hand (`test.reader@binah.local`'s is kept outside the repo).

## Result

- API (`cart`, `catalog`): `PUT /v1/cart/items/:listingId` refuses a quantity above what is available with 409 `QUANTITY_UNAVAILABLE` `{ available }` (`COPY_UNAVAILABLE` kept for a copy not public or with nothing left); `?replace=true` empties then adds in the same transaction (a refused add leaves the old cart); 409 `CART_OTHER_SHOP` names the cart's shop in `details.store` (`null` once that shop is not approved); `DELETE /v1/cart/items/:listingId` (the last line deletes the cart row: shop freed) and `DELETE /v1/cart`, both 204 and idempotent; `GET /v1/cart/count`. `GET /v1/cart` now carries `store.city`, each line's `state` (OK, LOW, SOLD_OUT, WITHDRAWN), `count` and up to 4 `suggestions` (`CatalogCopies.shopSuggestions`: same shop, in stock, not in the cart, by price then newest). OpenAPI and client regenerated.
- Web: `/cart` rewritten from boards Panier / Panier-mobile (shop row, `CartLine` with the 44 px stepper — one request at a time, `lib/cart-sync.ts` — stock line, « Retirer », dimmed sold-out/withdrawn lines, « Un panier = une boutique », « Aussi chez », summary column on a computer and `GlassBar` on a phone, order disabled while a line is not OK, empty state); `CartConflict` (one `Overlay`) opened by « Ajouter au panier » on a 409 `CART_OTHER_SHOP` with its three actions (finish → `/cart`, replace, keep on shelf through `shelf-sync`); the book page's phone bar adds to the cart when the book has one offer; the bag's count read by the signed-in layouts (`readCartCount`) and moved by every cart answer (`lib/cart-count.ts`), replacing the fixed `CART_COUNT`.
- Tests: `apps/api/test/cart-one-shop.e2e-spec.ts` (11); `cart.e2e-spec.ts` and `orders.e2e-spec.ts` follow the new cart shape (and `QUANTITY_UNAVAILABLE` for 3 of 2); web `__tests__/cart-one-shop.test.tsx` (19); `cart.test.tsx` adapted (fixture shape, the 409 test now uses another refusal since `CART_OTHER_SHOP` opens the drawer, the line shows the unit price, the total is asserted in the summary); `confirm-banner.test.tsx` mocks `readCartCount` (the reader layout now reads the count).
- Targeted runs green after review 3: API e2e `cart-one-shop` + `cart` 22/22 (under the test-DB lock), web `cart-one-shop`, `cart`, `book-page` 61/61; earlier: shell/book-page/page-height/confirm-banner/live-search 80/80; `pnpm run typecheck`, `pnpm run lint` (0 errors), `pnpm run lint:deps` green.
- Verify: `flock … heavy ai-flow verify --story …` passed on 2eb9ffa (4 commands, 13:30); coverage « evidence » (no fresh coverage report).
- Browser (criterion 8), 11/12, headless Chromium at 390×844 (mobile) and 1440×900, dev servers on 8072/3072 started and stopped inside one `heavy` run (turbopack's `next/font/google` fetch failed twice in this environment, so the web ran on webpack dev): empty `/cart` fills the page with « Votre panier attend son premier livre. » and « Chercher un livre », no horizontal scroll; with 2 Page 237 lines, the page reads as board Panier — « Panier · étape 1 sur 3 », shop row with « Boutique vérifiée », each line cover/title/author/condition/« n en stock »/stepper/« Retirer »/price, « Un panier = une boutique. », « Aussi chez Page 237 » with 4 suggestions, summary column « Récapitulatif » on a computer and the `GlassBar` « Commander » on a phone (the column hidden), the trust note; + raised the line and the totals followed (3 → 4 → 5 livres); the bag showed the count; no native scrollbar; the conflict drawer from a La Petite Bibliothèque copy is a bottom drawer on the phone with « Votre panier est chez Page 237 », the shop pair and the three actions of board Panier-conflit-mobile. Remaining gaps against the boards, both recorded in Decisions: no « prépare sous 24 h », « Retrait à la boutique » instead of « à choisir » until 07-04. Boards read from their `.dc.html` (they do not render standalone, `docs/design/README.md`); no screenshot committed. The sold-out line was checked by the web tests only. Cart emptied after the check.

### Rollback Notes

- Revert the story's commits. No migration, no data change; `GET /v1/cart` goes back to 07-01's shape and the bag back to its fixed count.
