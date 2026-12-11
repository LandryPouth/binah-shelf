# Plan — Story 10-05

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` + a migration (`ListingReport`, its enums, the partial unique index on open reports) and its rollback file;
- `apps/api/src/moderation/{reports.controller,admin-reports.controller,reports.service,reports.dto,report-deletion.hook,report-writes.spec}.ts`;
- `packages/shared/src/reports.ts` (`REPORT_REASONS`, limits), `packages/shared/src/audit.ts`;
- `apps/api/test/listing-reports.e2e-spec.ts`;
- `apps/web/components/catalog/report-copy.tsx`, the book page's offer row and mobile bar (`apps/web/app/(reader)/books/[slug]/*`, `apps/web/components/catalog/*`), `apps/web/components/admin/{desk,desk-row}.tsx`, `apps/web/app/(admin)/admin/page.tsx`, `apps/web/lib/reports.ts`, `apps/web/messages/fr.json` (`reports`, `adminDesk.reports`);
- `apps/web/__tests__/report-copy.test.tsx`, `apps/web/__tests__/admin-desk-reports.test.tsx`;
- regenerated OpenAPI files.

Search anchors: `keep-heart.tsx` (sign-in modal from a signed-out action), `Desk`, `DeskRow`, `brief.morning`, `removeListing`, `AccountDeletionHooks`.

Execution mode: `STRICT` (new public write endpoint on user content, admin action over other users' copies, migration). Scout pre-step: `no`.

Avoid: `apps/api/src/{cart,orders}/**`. Edit the book page only after 07-02 and 07-03 have landed, and merge `develop` first.

Validation focus:
- one open report per reader and copy, under concurrency;
- only public copies are reportable;
- « Retirer » removes and closes in one transaction;
- the reporter's identity stays with the admin.

## Technical Notes

- Partial unique index `ON "ListingReport"("listingId", "reporterId") WHERE "closedAt" IS NULL`, written in the migration's SQL. Prisma cannot express it, so it is commented in `schema.prisma`. A conflict answers the existing row.
- The daily limit is counted in Africa/Douala days, under an advisory lock per account (same as 10-01).
- « Retirer » runs `removeListing` and closes the reports in one transaction, the copy's row locked first.

## Decisions

- Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 10): decision 5 confirmed: readers report a copy with the 4 reasons, once per reader per copy, one « Signalement » row per copy on the guichet.

- **Reports live in `moderation`**, next to the removal they end in. The public write route is the module's only non-admin route.
- **One row per copy on the guichet, not per report**: three readers on one bad copy are one decision for the owner (solo owner).
- **No automatic withdrawal**: a competitor could otherwise take down a shop's copy with a few accounts.

## Security Questions (for the STRICT review)

- Who may act: a signed-in account, on a public copy that is not its own. `ADMIN` only for the queue and its actions.
- Hostile input: reason (enum), note (≤ 300, text only), ids. Spam: daily limit, unique open report.
- Private data: the seller never learns who reported. The admin sees first name and initial.
- Proof: criteria 1–6 as e2e on the real test database, two readers, the copy's seller, an admin, a concurrent double report.

## Test Plan

- Unit: `REPORT_REASONS` shared ↔ API; `report-writes.spec.ts`.
- e2e `listing-reports.e2e-spec.ts`: report, duplicate (sequential and concurrent), limits, refusals, queue grouping, remove and dismiss, roles, deletion hook.
- Web: report overlay (signed in and out), desk row.
- Browser (`cdt`): 390 px and 1440 px.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | report once | `apps/api/test/listing-reports.e2e-spec.ts::reader reports a copy once` |
| 2 | refusals | `apps/api/test/listing-reports.e2e-spec.ts::refuses bad reason, limit, non-public and own copy` |
| 3 | signed out | `apps/api/test/listing-reports.e2e-spec.ts::signed out gets 401`; `apps/web/__tests__/report-copy.test.tsx::signed out opens sign-in` |
| 4 | grouped row | `apps/api/test/listing-reports.e2e-spec.ts::queue groups reports by copy`; `apps/web/__tests__/admin-desk-reports.test.tsx::one row per copy` |
| 5 | remove, dismiss | `apps/api/test/listing-reports.e2e-spec.ts::remove closes reports and removes copy; dismiss keeps it` |
| 6 | non-admin refused | `apps/api/test/listing-reports.e2e-spec.ts::reader and seller get 403` |
| 7 | both widths | browser check with `cdt` at 390 px and 1440 px (outside verify) |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then the rollback file in one transaction (`psql -1`): it drops `ListingReport` and its enums and deletes the migration's `_prisma_migrations` row. Open reports are lost. Copies already removed stay removed (10-04).
