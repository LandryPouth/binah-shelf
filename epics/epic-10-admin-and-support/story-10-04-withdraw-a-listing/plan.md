# Plan — Story 10-04

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` + a migration (`ListingStatus.REMOVED`) and its rollback file;
- `apps/api/src/listings/{listing-status,listing-moderation.service,seller-listings.service,my-listings.service,photo-uploads.service}.ts` + specs, `apps/api/src/listings/public/index.ts`;
- `apps/api/src/inventory/stock-movements.service.ts` (the refusal on a removed copy goes through `listings`' rule, not a new inventory read: check with the scout of 10-03's list);
- `apps/api/src/moderation/{admin-listings.controller,admin-listings.dto}.ts`, `moderation.module.ts`;
- `packages/shared/src/listings.ts` (`REMOVED` word), `packages/shared/src/audit.ts`;
- `apps/api/test/listing-removal.e2e-spec.ts`;
- `apps/web/app/(admin)/admin/catalogue/page.tsx`, `apps/web/components/admin/catalogue/*`, `apps/web/components/admin/admin-nav-links.tsx` (one tab), `apps/web/components/seller/{my-books,book-row}.tsx`, `apps/web/lib/admin-listings.ts`, `apps/web/messages/fr.json` (`moderation.listings`, `adminDesk.catalogue`);
- `apps/web/__tests__/admin-catalogue.test.tsx`, `apps/web/__tests__/my-books-removed.test.tsx`;
- regenerated OpenAPI files.

Search anchors: `SHOWN_STATUSES`, `shownStatus`, `WITHDRAWN`, `in-stock-copies.ts`, `book-stock-summary.ts`, `listing-writes.spec.ts`, `admin-no-catalog-listings`.

Execution mode: `STRICT` (authorization over other users' copies, a migration on a status read by catalog, listings and inventory). Scout pre-step: `no` (10-03's scout lists the shared predicates; this story lists the `ListingStatus` readers in its first task).

Avoid:
- `apps/web/app/(reader)/books/**` and `apps/web/components/catalog/*` (epic 07);
- `apps/api/src/{cart,orders}/**`;
- `StockHolds` (no change to its contract).

Validation focus:
- a removed copy is absent from every public read;
- its seller cannot bring it back;
- holds and stock unchanged;
- only an admin acts.

## Technical Notes

- The previous status is read back from the last `LISTING_REMOVED` line (`before.status`) inside the restore's transaction, through `audit/public` `history`. `listings` may depend on `audit/public` (allowed, like `shops`).
- Catalog search for moderation goes through `catalog/public` (title, author). The rule `admin-no-catalog-listings` stays: the routes live in `moderation`, not `admin`.

## Decisions

- Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 10): decision 6 confirmed: a withdrawn copy can be neither republished nor edited by its seller; only the owner restores it.

- **`REMOVED` is a status, not a flag**: every reader of `ListingStatus` already branches on it, and the seller's « Mes livres » vocabulary gains one word.
- **Stock is never touched by moderation**: holds and orders in flight finish as they are. A removed copy simply stops being offered.
- **Intended OpenAPI change (implementation, 14/12)**: `ListingStatus` gains `REMOVED` in every seller listing answer; the web app is updated in the same change (« Mes livres » reads `state`, which gains `REMOVED`).
- **Rollback rebuilds the enum (implementation, 14/12)**: PostgreSQL cannot drop a value; the rollback turns REMOVED copies into WITHDRAWN, rebuilds the type and the one CHECK naming it (`Listing_published_dated`); the stock summary's plpgsql functions find the new type at their next call (proved by `test/migrations/listing-removed.e2e-spec.ts`).

## Security Questions (for the STRICT review)

- Who may act: `ADMIN` only. The seller can never write a `REMOVED` copy.
- Hostile input: reason, `q` (≤ 80, parameterised), ids.
- Private data: the admin list shows public copy facts only. The reason is shown only to the copy's seller.
- Proof: criteria 1–5 as e2e on the real test database, two shops, a hold in progress.

## Test Plan

- Unit: `shownStatus`, the transitions of `removeListing` / `restoreListing`, the seller write refusals.
- e2e `listing-removal.e2e-spec.ts`: public reads, seller writes, restore to the previous status, hold kept, idempotence, roles.
- Web: catalogue rows and overlay; « Mes livres » removed row.
- Browser (`cdt`): 390 px and 1440 px.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | removed copy hidden | `apps/api/test/listing-removal.e2e-spec.ts::removed copy leaves search, book page and storefront` |
| 2 | seller blocked, sees why | `apps/api/test/listing-removal.e2e-spec.ts::seller writes refused`; `apps/web/__tests__/my-books-removed.test.tsx::removed row shows reason` |
| 3 | restore to previous | `apps/api/test/listing-removal.e2e-spec.ts::restore returns the previous status` |
| 4 | hold kept | `apps/api/test/listing-removal.e2e-spec.ts::active hold survives removal` |
| 5 | idempotent, roles | `apps/api/test/listing-removal.e2e-spec.ts::double remove one line, non-admin 403` |
| 6 | both widths | `apps/web/__tests__/admin-catalogue.test.tsx::search and remove`; browser check with `cdt` at 390 px and 1440 px (outside verify) |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then the rollback file in one transaction (`psql -1`): every `REMOVED` copy goes back to `WITHDRAWN` (say so before running it), the enum value is removed, and the migration's `_prisma_migrations` row is deleted. The journal lines stay.
