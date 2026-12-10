# Plan — Story 10-03

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` + a migration (`StoreStatus.SUSPENDED`, `Store.suspendedAt`) and its rollback file;
- `apps/api/src/shops/{shop-suspension.service,shop-list.service}.ts` + specs, `apps/api/src/shops/public/index.ts`;
- `apps/api/src/moderation/{moderation.module,admin-shops.controller,admin-shops.dto}.ts`, `apps/api/src/moderation/public/index.ts`, `apps/api/src/app.module.ts`;
- `.dependency-cruiser.cjs` (`moderation-boundaries`, `moderation-public-only`);
- `packages/shared/src/audit.ts` (two codes);
- `apps/api/test/shop-suspension.e2e-spec.ts`;
- `apps/web/app/(admin)/admin/shops/page.tsx` (or the `?kind=shops` view), `apps/web/components/admin/shops/*`, `apps/web/components/seller/suspended-state.tsx`, the seller layout's state switch, `apps/web/lib/admin-shops.ts`, `apps/web/messages/fr.json` (`moderation.shops`, `adminDesk.shops`);
- `apps/web/__tests__/admin-shops.test.tsx`, `apps/web/__tests__/seller-suspended.test.tsx`;
- regenerated OpenAPI files.

Search anchors: `approvedShop`, `inApprovedShop`, `ownApprovedShop`, `shopNotApproved`, `StoreStatus`, `ShopReviewService` (status change + journal in one transaction), `refused-state.tsx`, `AdminNavLinks`.

Execution mode: `STRICT` (authorization over other users' shops, a migration on an enum read everywhere, a new module). Scout pre-step: `yes`. List every reader of `Store.status` (API and web, about 16 files) and check each treats `SUSPENDED` as « not approved ». A place that tests `status !== 'REFUSED'` or similar is a bug to fix here.

Avoid: `apps/api/src/{cart,orders}/**`, delivery files of `shops` (story 07-03 runs in parallel; both edit `model Store`, so the second to land merges `develop` first).

Validation focus:
- a suspended shop is invisible on every public read;
- its owner can write nothing;
- only an admin suspends;
- the journal line commits with the change.

## Technical Notes

- `suspendShop` locks the store row (`FOR UPDATE`), checks the status, updates, records the journal line: one transaction.
- The seller layout already branches on the shop's status (onboarding states). `SUSPENDED` adds one branch.
- Prisma enum migration: `ALTER TYPE "StoreStatus" ADD VALUE 'SUSPENDED'`. The rollback file first moves any `SUSPENDED` row back to `APPROVED`, then recreates the enum without the value.

## Decisions

- Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 10): decision 7 confirmed: a shop with paid orders in progress can be suspended (reason required); its orders wait for epic 09's support.

- **Suspension writes stay in `shops`**: `Store` is written only by `shops` (epic 03 rule); `moderation` calls `shops/public`.
- **The reason lives in the journal only**: one place for « why », read by the seller's state through `shops/public` (`lastSuspension(storeId)`), never a free-text column on `Store`.
- **No new visibility filter**: the suspension is proven through the existing predicates, which is the epic's riskiest assumption.

## Security Questions (for the STRICT review)

- Who may act: `ADMIN` only, server-side `@Roles` and the roles-coverage spec.
- Hostile input: the reason (length, text only), the id (`ParseUUIDPipe`), the query (`q` ≤ 80, used as a parameter, never in raw SQL).
- Private data: the admin list shows the owner's first name and initial, never their phone or email. The seller sees only his own shop's reason.
- Proof: criteria 1–6 as e2e on the real test database, two shops, a reader, a seller, an admin.

## Test Plan

- Unit: the status transitions of `suspendShop` / `reinstateShop`.
- e2e `shop-suspension.e2e-spec.ts`: public reads (search, book offers, stores, storefront), seller writes, reinstate, refusals, idempotence, roles.
- Web: admin shop list and reason overlay; seller suspended state.
- Browser (`cdt`): 390 px and 1440 px.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | suspended shop hidden | `apps/api/test/shop-suspension.e2e-spec.ts::suspended shop leaves search, book page, list and storefront` |
| 2 | owner blocked, sees why | `apps/api/test/shop-suspension.e2e-spec.ts::owner writes refused`; `apps/web/__tests__/seller-suspended.test.tsx::shows reason and contact` |
| 3 | reinstate | `apps/api/test/shop-suspension.e2e-spec.ts::reinstated shop shows again` |
| 4 | refusals | `apps/api/test/shop-suspension.e2e-spec.ts::pending shop and short reason refused` |
| 5 | idempotent | `apps/api/test/shop-suspension.e2e-spec.ts::double suspend writes one line` |
| 6 | non-admin refused | `apps/api/test/shop-suspension.e2e-spec.ts::reader and seller get 403` |
| 7 | both widths | `apps/web/__tests__/admin-shops.test.tsx::search and suspend`; browser check with `cdt` at 390 px and 1440 px (outside verify) |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then the rollback file in one transaction (`psql -1`): every `SUSPENDED` shop goes back to `APPROVED` (say so before running it), the enum value and `suspendedAt` are removed, and the migration's `_prisma_migrations` row is deleted. The journal lines stay.
