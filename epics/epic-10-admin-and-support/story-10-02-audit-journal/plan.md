# Plan — Story 10-02

## Implementation Context

Likely files:
- `apps/api/src/audit/audit.service.ts` (`page`) + spec, `apps/api/src/audit/public/index.ts`;
- `apps/api/src/admin/{journal.controller,journal.dto,journal.presenter}.ts`, `apps/api/src/admin/admin.module.ts`;
- `packages/shared/src/audit.ts` (`AUDIT_KINDS`, field labels);
- `apps/api/test/journal.e2e-spec.ts`;
- `apps/web/app/(admin)/admin/journal/page.tsx`, `apps/web/components/admin/journal/*`, `apps/web/components/admin/admin-nav-links.tsx` (one tab), `apps/web/lib/journal.ts`, `apps/web/messages/fr.json` (`journal`, `adminDesk.journal`);
- `apps/web/__tests__/admin-journal.test.tsx`;
- regenerated OpenAPI files.

Search anchors: `AuditService.history`, `SYSTEM_ACTOR_ID`, `SHOP_APPROVED`, `PHONE_CALLBACK_DONE`, `CallbackRequestsController`, the masked number of the guichet's callback row.

Execution mode: `STANDARD` (read-only admin route over an existing table; no write, no migration). Scout pre-step: `no`.

Avoid: any change to `AuditService.record` or to the `AuditEntry` model; epic 07's files.

Validation focus: admin only; stable pagination; no unmasked phone number.

## Technical Notes

- The index `@@index([subjectType, subjectId, createdAt])` serves the subject filter. The kind filter uses `action IN (...)` with `@@index([action, subjectType, createdAt])`. If `EXPLAIN` shows a sequential scan on the dev seed, add no index in this story: write it in `## Result`.
- Names of actors and subjects are resolved in one query per page (ids collected, then `identity/public` and `shops/public` lookups), never one query per row.

## Decisions

- **The journal's read lives in `admin`, through `audit/public`**: `audit` stays free of domains (`audit-no-domain`), and `admin` already reads `shops/public` for names.
- **Kinds are a shared table**: a later story adds its codes there, and the journal shows them without a change here.

## Test Plan

- Unit: `AuditService.page` ordering and cursor.
- e2e `journal.e2e-spec.ts`: list, actors, pagination under insert, kind filter, roles, masked phone.
- Web: rows, chips, overlay.
- Browser (`cdt`): 390 px and 1440 px.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | newest first, actors | `apps/api/test/journal.e2e-spec.ts::lists lines newest first with actor labels` |
| 2 | pagination | `apps/api/test/journal.e2e-spec.ts::keyset pages never repeat a line` |
| 3 | kind filter | `apps/api/test/journal.e2e-spec.ts::filters by kind and refuses an unknown kind` |
| 4 | before / after | `apps/web/__tests__/admin-journal.test.tsx::row opens the change overlay` |
| 5 | non-admin refused | `apps/api/test/journal.e2e-spec.ts::reader and seller get 403` |
| 6 | both widths | browser check with `cdt` at 390 px and 1440 px (outside verify) |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge. No data change.
