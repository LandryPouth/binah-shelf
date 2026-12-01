# Plan — Story 03-07

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` + one migration (`Store.about`, `Store.hours`);
- `apps/api/src/seller/store.controller.ts` (`@Roles('SELLER', 'ADMIN')`), `apps/api/src/shops/{seller-store.service}.ts`, `shops/public/index.ts`;
- `apps/api/src/shops/public-stores.{service,dto}.ts` (add `about`, `hours` to the public allowlist);
- `apps/api/test/seller-store.e2e-spec.ts`;
- `apps/web/app/(seller)/seller/page.tsx`, `apps/web/components/storefront/*`, reusing `apps/web/components/stores/*` (03-05), `apps/web/lib/seller-store.ts`, `apps/web/__tests__/storefront.test.tsx`, `apps/web/messages/fr.json` (`storefront`);
- regenerated OpenAPI files.

Search anchors: `packages/shared/src/shops.ts` (03-03's rules), 03-05's shop header components, `RoleSection` and the seller layout, `roles-coverage.spec.ts`.

Execution mode: `STRICT` (seller writes over an owned resource, a migration, audit). Scout pre-step: `no`.

**Before starting:** 03-03 and 03-05 both landed on the epic branch; merge it first.

Avoid: the admin desk (03-04), the onboarding pages.

Validation focus: ownership by session (criterion 4), locked fields, public allowlist grows by exactly `about` and `hours`.

## Security Questions (for the STRICT review)

- Who may act: the shop's owner (SELLER, or ADMIN owner); found by `ownerId = session user`, never by id.
- Hostile input: free text (lengths, rendered as text); unknown or locked fields refused.
- Proof: criteria 3–4 as e2e.

## Decisions

- **Edits publish without review** (pending the human's answer); the audit keeps every change for epic 10's suspension path.

## Test Plan

- TDD e2e for criteria 2–5; Web Vitest for the edit-in-place, the counter and the leave guard.
- Browser: `cdt` at 390 and 1440 px with an existing approved test seller.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | storefront from the boards | `apps/web/__tests__/storefront.test.tsx::shows the shop without data-less blocks`; `cdt` |
| 2 | publish, audit | `apps/api/test/seller-store.e2e-spec.ts::publish changes and journal them` |
| 3 | locked and long fields | `apps/api/test/seller-store.e2e-spec.ts::name and city locked, length rules` |
| 4 | own shop only | `apps/api/test/seller-store.e2e-spec.ts::a seller reads and edits only their shop` |
| 5 | no shop | `apps/web/__tests__/storefront.test.tsx::seller without a shop` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then the migration's down step drops `about` and `hours` (sellers' texts are lost: say so first).
