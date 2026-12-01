# Plan — Story 03-01

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` + one migration (`Store` application fields and enums, `AuditEntry`); `apps/api/prisma/seed.ts` (seed shops `APPROVED`);
- `apps/api/src/shops/{shops.module,shop-application.controller,shop-application.service,shop-application.dto,slug}.ts`, `apps/api/src/shops/public/index.ts` (the approved-shop SQL predicate, the review service the admin calls);
- `apps/api/src/shops/public-stores.controller.ts` (`GET /v1/stores/{slug}`, minimal; story 03-05 grows it);
- `apps/api/src/audit/{audit.module,audit.service}.ts`, `apps/api/src/audit/public/index.ts`;
- `apps/api/src/identity/public/{index,role-grants}.ts` (new `RoleGrants.promoteToSeller(userId, tx)`, reusing the no-downgrade rank of `identity/scripts/grant-role.ts`);
- `apps/api/src/admin/shop-applications.controller.ts` (`@Roles('ADMIN')`), `admin.module.ts`;
- `apps/api/src/catalog/in-stock-copies.ts` (the approved-shop filter only);
- `apps/api/test/shops.e2e-spec.ts`;
- `.dependency-cruiser.*` (the epic's boundaries, once approved);
- `apps/web/app/(onboarding)/layout.tsx`, `apps/web/app/(onboarding)/sell/onboarding/page.tsx`, `apps/web/app/(admin)/admin/page.tsx`, `apps/web/app/(reader)/stores/[slug]/page.tsx`, `apps/web/lib/{shops,navigation}.ts`, `apps/web/messages/fr.json`;
- `docs/project-context.md` (shops exist), regenerated `apps/api/openapi.json`, `packages/openapi-client/src/schema.ts`.

Search anchors: `RolesGuard`, `@CurrentUser`, `SessionUser` in `identity/public`; `RANK` in `grant-role.ts`; `STORE_COLUMNS`, `shopsInStock` in `in-stock-copies.ts`; `RoleSection` and `requireRole` in `apps/web`; `roles-coverage.spec.ts`.

Execution mode: `STRICT` (a migration, role promotion, a new admin action, the public visibility rule). Scout pre-step: `no`.

**Before starting:** epic 06 landed on `develop`; `git fetch && git merge origin/develop`. The epic's `## Boundaries` approved.

Avoid: identity internals beyond adding `RoleGrants` to `identity/public`; the epic 06 queries other than the approved filter in `in-stock-copies.ts`.

Validation focus:
- the visibility rule: a pending shop's copies absent from search, home and book page (e2e);
- the promotion in the same transaction as the approval and the audit entry; no downgrade;
- 401/403/409 on the admin routes; the pipe refuses `ownerId`, `status`, `slug`;
- dependency-cruiser fails on a forbidden import (tried once, reverted).

## Security Questions (for the STRICT review)

- Who may act: any signed-in account on its own application (session user id only); admins on the queue (`@Roles('ADMIN')`, re-read from the database on every request, story 02-03).
- Hostile input: name, city, district (trimmed, lengths, city from the fixed list); route ids (UUID).
- Private data: the owner's name is shown to admins only; nothing of a pending shop reaches a public response.
- Proof: criteria 1–6 as e2e on the real test database.

## Decisions

- **The application is the `Store` row** with a status, not a separate table: the admin approves the very row that becomes public, and story 03-07 edits the same row. Alternative (a `SellerApplication` copied into `Store` on approval) rejected: two copies of the same fields.
- **The whole application schema lands here**, nullable, so stories 03-03 and 03-05 add no migration and can run beside 03-02.
- **Onboarding at `/sell/onboarding`**, in its own route group: `/seller/*` is gated to SELLER/ADMIN.
- **Promotion goes through `identity/public`**: `shops` never writes `User.role`.
- **Seed shops have no owner**: dev data, approved; a real shop always has one.

## Test Plan

- TDD: e2e first for criteria 1–6 (two users and an admin, the real test database).
- Unit: slug generation (accents, clash suffix, empty).
- Web Vitest: the onboarding page's three states; the admin list.
- Browser: `cdt` at 390 and 1440 px with existing test accounts (reader, admin), apply → approve → `/seller`.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | apply, one per account | `apps/api/test/shops.e2e-spec.ts::a reader applies once; a second application is 409` |
| 2 | pending is invisible | `apps/api/test/shops.e2e-spec.ts::a pending shop and its copies are invisible to visitors` |
| 3 | approve → seller, audit, public | `apps/api/test/shops.e2e-spec.ts::approval promotes the owner, journals it and publishes the shop` |
| 4 | admin routes closed | `apps/api/test/shops.e2e-spec.ts::admin routes answer 401, 403, 409` |
| 5 | no downgrade | `apps/api/test/shops.e2e-spec.ts::an admin owner stays admin` |
| 6 | seed approved, epic 06 green | `apps/api/test/search.e2e-spec.ts`, `apps/api/test/home.e2e-spec.ts` unchanged |
| 7 | unconfirmed email refused | `apps/api/test/shops.e2e-spec.ts::an unconfirmed email cannot apply` |
| 8 | browser path | `apps/web/__tests__/onboarding.test.tsx::three states`; `cdt` at 390 and 1440 px |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then the migration's down step drops the application columns and `AuditEntry` (applications and the audit trail are lost; promoted sellers keep their role: demote them with `role:grant reader` if needed).

## Decisions (implementation, 01/12/2026)

- **`Store.status` defaults to `APPROVED`, guarded by a CHECK.** The ownerless seed and test shops stay public with no change (criterion 6: the epic 06 suites unchanged, they create shops without a status). The risk of a default that publishes is closed in the database: CHECK `Store_owned_approved_reviewed` refuses an owned shop APPROVED without `reviewedAt` and `reviewedById`, and the application service always writes PENDING. Alternative (default PENDING, backfill APPROVED) rejected: every existing test and the seed would need a status.
- **`ShopReviewModule` without controllers, exported by `shops/public`, imported by `AdminModule`.** `roles-coverage.spec.ts` treats every module reachable from `AdminModule` as admin space: importing `ShopsModule` (with its public and applicant routes) would put them under the admin rule.
- **Owner FK `ON DELETE RESTRICT`, reviewer `SET NULL`, audit without FK.** Accounts are soft-deleted (02-06); a hard delete of an owner must be deliberate. The journal outlives what it names.
- **Approval re-checks the owner inside the transaction** (`RoleGrants.promoteToSeller` answers null for a deleted account → 409 `OWNER_GONE`, rolled back): no public shop without a live owner.
- **Specialities from board Vendeur-inscription** (Littérature africaine, Jeunesse, Neuf, Occasion, Scolaire, BD & mangas, Universitaire, Anglais), not the rayons: the board's own list. 03-03 may revisit before any data exists.
- **City labels shared with the search** (`search.filters.cities`, through `cityNames()` in `lib/shops.ts`); the form receives them as props, so the client bundle carries only `onboarding`.
