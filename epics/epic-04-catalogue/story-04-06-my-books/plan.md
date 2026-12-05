# Plan — Story 04-06

## Implementation Context

Likely files:
- `apps/api/src/listings/{seller-listings.controller,seller-listings.service,seller-listings.dto}.ts` (list, patch, withdraw, republish, delete draft), `listings/listing-status.ts` (derived status);
- `apps/api/src/catalog/public/index.ts` + `catalog/price-range.ts` (the hint, read through the seam);
- `apps/api/src/catalog/catalog-copies.service.ts` (shelf: a withdrawn copy answers not available, with its reason);
- tests: `apps/api/test/my-books.e2e-spec.ts`, `apps/api/test/shelf.e2e-spec.ts` (withdrawn copy), `apps/web/__tests__/my-books.test.tsx`, `apps/web/__tests__/shelf.test.tsx`;
- web: `apps/web/app/(seller)/seller/books/page.tsx`, `apps/web/app/(seller)/seller/books/[id]/page.tsx` (edit), `apps/web/components/seller/{my-books,book-row,price-hint}.tsx`, `apps/web/components/shelf/shelf-view.tsx` (« Plus disponible »), `apps/web/lib/navigation.ts`, `fr.json` (`myBooks`).

Search anchors: `soldOut={!item.inStock}` in `shelf-view.tsx`, `IN_STOCK`, 04-02's `listing-rules.ts`, 04-03's attach; boards `docs/design/maquette/Vendeur-stock.dc.html` (`.srow`, `.chip`, `lay2`).

Execution mode: `STANDARD` (seller-owned rows, rules already written by 04-02 to 04-04; no new trust boundary or migration). Scout pre-step: `no`.

Avoid: `apps/web/app/(seller)/seller/stock/**` (epic 05 redirects it); any write of `Listing.quantity` (epic 05's `inventory` becomes its only writer). Leave the table's « Stock » cell and the `lay2` right column as single, named spots (`StockCell`, an empty aside slot) so epic 05 adds its stepper and panel without reshaping the page.

Validation focus: ownership on every route (404 on another shop's id), publish rules reused not rewritten, the hint's 3-shop floor.

## Decisions

- Décidé par l'humain le 02/12: « Mes livres » at `/seller/books`, `/seller/stock` for epic 05; DRAFT → PUBLISHED ⇄ WITHDRAWN; withdrawn copy « plus disponible » on a shelf; quantity not editable before epic 05; price hint over ≥ 3 other shops, same edition and condition.
- Décidé par l'humain le 05/12: one « Mes livres » page. This story lays `/seller/books` out as boards Vendeur-stock / Vendeur-stock-mobile (head, chips « Tout », « Occasion », « Brouillons » then its own status chips, the `.srow` table); epic 05 adds the stock tools to it and redirects `/seller/stock` here. Statuses, edit, withdraw, delete and the price hint stay this story's scope.
- Another shop's listing answers 404, not 403: its existence is not the caller's business.
- Only never-published drafts are deletable; withdrawal is the seller's « remove ».

## Test Plan

- TDD e2e criteria 2–8; Vitest for statuses and the hint; `cdt` at 390 and 1440 px (seller), then the shelf as a reader.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | list and statuses | `apps/web/__tests__/my-books.test.tsx::every status and the refusal reason`; `apps/api/test/my-books.e2e-spec.ts::lists the shop's listings with their status`; `cdt` |
| 2 | ownership | `apps/api/test/my-books.e2e-spec.ts::another shop's listing is 404` |
| 3 | edit | `apps/api/test/my-books.e2e-spec.ts::a price change is live, quantity refused` |
| 4 | withdraw / republish | `apps/api/test/my-books.e2e-spec.ts::withdrawn copy leaves every reader answer`; `apps/api/test/shelf.e2e-spec.ts::withdrawn copy shows plus disponible`; `apps/web/__tests__/shelf.test.tsx` |
| 5 | republish rules | `apps/api/test/my-books.e2e-spec.ts::republish needs a photo and an approved edition` |
| 6 | delete | `apps/api/test/my-books.e2e-spec.ts::only a never-published draft is deleted` |
| 7 | price hint | `apps/api/test/my-books.e2e-spec.ts::price range needs three other shops` |
| 8 | access | `apps/api/test/my-books.e2e-spec.ts::routes answer 401 and 403`; `roles-coverage.spec.ts` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; listings keep their statuses; sellers lose the list and edits until it returns.
