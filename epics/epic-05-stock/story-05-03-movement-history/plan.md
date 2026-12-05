# Plan — Story 05-03

## Implementation Context

Likely files:
- API: `apps/api/src/inventory/{stock-history.controller,stock-history.service,stock-history.dto}.ts`, `inventory.module.ts` (one line); the author's name through `identity/public` (a read of name and `deletedAt` by ids, added there if missing);
- web: `apps/web/components/seller/stock-history*.tsx` (panel list, overlay, line), `apps/web/lib/seller-stock.ts` (client calls), `fr.json` (`stockHistory`);
- tests: `apps/api/test/stock-history.e2e-spec.ts`, `apps/web/__tests__/stock-history.test.tsx`.

Search anchors: `StockMovement`, `TIME_ZONE = "Africa/Douala"` (`/seller/page.tsx`), the cursor pattern if one exists (`rg -n "cursor" apps/api/src`), `Overlay` of `packages/ui`.

Execution mode: `STANDARD` (read-only, seller-owned rows, no migration). Scout pre-step: `no`.

Avoid: 05-02's files (`stock-holds*`, the seam); writing to `StockMovement`.

Validation focus: ownership (404, 403, 401), no personal data of a deleted account, paging without gaps.

## Technical Notes

- The API answers `listingId`, never the title: `Book` belongs to `catalog`, and the epic's boundaries give `inventory` no road to it. The web takes the title from the « Mes livres » data it already holds (04-06 lists every listing of the shop). If 04-06 ever pages that list, the title needs a boundary change approved by the human, not a direct read.
- Authors: collect the `actorId`s of the page, then make one call to `identity/public` for `{ id, name, deleted }`. A deleted account maps to `{ deleted: true }`, and the DTO carries no name for it.
- Cursor: base64url of `createdAt|id`, validated; a bad cursor → 400 `INVALID_CURSOR`.
- Labels are built in the web from `type` and `reason` (the API sends codes, never French).
- After a correction (05-01's mutation), invalidate the shop's history query (TanStack Query).

## Decisions

- Décidé par l'humain le 05/12: hold lines shown as « réservé » / « libéré », not changing on hand; movements kept forever; a deleted author reads « compte supprimé ».
- The title is read at display time, not copied into the movement: one source for the name, and no `inventory` → `catalog` road.
- The author is the account's `name` as stored, as on every other seller screen.

## Test Plan

- TDD e2e for criteria 1–3; Vitest for labels, time format and the hold lines (criterion 4); `cdt` at 390 px and 1440 px for 5 and 6.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | shop history paged | `apps/api/test/stock-history.e2e-spec.ts::twenty lines then the next page` |
| 2 | one book and access | `apps/api/test/stock-history.e2e-spec.ts::a book's lines only, other shops 404, roles 403, signed out 401`; `apps/api/src/roles-coverage.spec.ts` |
| 3 | deleted author | `apps/api/test/stock-history.e2e-spec.ts::a deleted account reads as deleted, no name` |
| 4 | line labels | `apps/web/__tests__/stock-history.test.tsx::reason, note, author and hold lines` |
| 5 | live update and mobile link | `apps/web/__tests__/stock-history.test.tsx::a saved correction tops the list`; `cdt` |
| 6 | one book's history | `apps/web/__tests__/stock-history.test.tsx::the row title opens its history`; `cdt` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge: read-only routes and components go; no data changes.
