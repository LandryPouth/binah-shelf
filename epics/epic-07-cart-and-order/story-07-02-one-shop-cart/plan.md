# Plan — Story 07-02

## Implementation Context

Likely files:
- `apps/api/src/cart/{cart.controller,cart.service,cart.dto}.ts`, a suggestions read through `catalog/public` (the shop's in-stock copies, as the storefront reads them);
- `apps/api/test/cart.e2e-spec.ts` (extended);
- `apps/web/app/(reader)/cart/page.tsx`, `apps/web/components/cart/{cart-view,cart-line,cart-summary,cart-suggestions,cart-conflict}.tsx`, `apps/web/lib/cart.ts`, `apps/web/lib/cart-sync.ts` (one request at a time per line, 06-06's `shelf-sync.ts` pattern);
- `apps/web/components/cart/add-to-cart.tsx` (the conflict), `apps/web/app/(reader)/books/[slug]/page.tsx` (`OffersBar` only);
- `apps/web/components/shell/reader-navigation.tsx` (`CART_COUNT` removed);
- `apps/web/__tests__/cart.test.tsx`, `apps/web/messages/fr.json` (`cart`, `cartConflict`);
- regenerated OpenAPI files.

Search anchors: `CART_COUNT`, `OffersBar`, `KeepHeart` / `lib/shelf-sync.ts`, `EmptyState` in `packages/ui`, the shelf's `PUT /v1/shelf/{listingId}` client in `apps/web/lib/shelf.ts`, the storefront's copy list in `shops/storefront.service.ts` / `catalog`.

Execution mode: `STANDARD` (no migration, no new permission: the routes of 07-01's module). Scout pre-step: `no`.

Avoid: `apps/web/app/(reader)/books/[slug]/offer-row.tsx` beyond the add button's conflict handling (story 07-03 adds the « Recevoir » row on the same page); `orders`.

Validation focus: quantity never above available (server-side); the replace is atomic; the count stays right after each change; both widths match the boards.

## Technical Notes

- `state` is computed by the API from available stock (`IN_STOCK` seam), never by the browser.
- The count is server-read in the reader shell's layout for the first paint and then updated from each cart answer (the API returns `count` with every write). No polling.

## Decisions

- **The conflict is a 409 the browser turns into a drawer**, not a pre-check: the API is the one place that knows the cart's shop. The `replace` flag is a query parameter of the same put, so « Vider et ajouter » is one atomic request.
- **« Garder ce livre dans mon étagère » reuses 06-06's shelf API**: no new route.
- **Suggestions = 4 in-stock copies of the same shop, not in the cart**, by price then newest. Simple rules, no recommendation engine (rules S5, Hors MVP « recommandations IA »).
- **« Passer la commande » is disabled on a sold-out or over-available line** rather than silently fixed: the reader decides.

- **Owner's decision of 07/12/2026** (question 5): the conflict drawer's three actions as specified (« Terminer » → `/cart`, nothing added; « Vider et ajouter » → one atomic replace; « Garder dans mon étagère » → the shelf); an unpaid order does not block a new cart.

## Test Plan

- e2e: quantity bounds, removal of the last line, replace, `state` values, suggestions, count.
- Web Vitest: stepper (bounds, one request at a time), the conflict drawer's three actions, empty state, the count after a removal.
- Browser: `cdt` at 390 and 1440 px against boards Panier, Panier-mobile, Panier-conflit-mobile.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | quantity within available | `apps/api/test/cart.e2e-spec.ts::quantity above available is refused` |
| 2 | last line removed | `apps/api/test/cart.e2e-spec.ts::removing the last line frees the shop` |
| 3 | conflict drawer | `apps/web/__tests__/cart.test.tsx::conflict: finish, replace, keep on shelf`; `apps/api/test/cart.e2e-spec.ts::replace empties then adds` |
| 4 | sold-out line | `apps/web/__tests__/cart.test.tsx::sold-out line dimmed, order disabled`; `apps/api/test/cart.e2e-spec.ts::line states` |
| 5 | suggestions | `apps/api/test/cart.e2e-spec.ts::suggestions: same shop, in stock, not in cart, at most 4` |
| 6 | live count | `apps/web/__tests__/cart.test.tsx::bag count follows a removal` |
| 7 | empty cart | `apps/web/__tests__/cart.test.tsx::empty cart fills the page` |
| 8 | boards | `cdt` at 390 and 1440 px |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge. No migration, no data change.
