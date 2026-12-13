# Plan — Story 10-02

## Implementation Context

Likely files:
- `apps/api/src/audit/audit.service.ts` (`page`) + spec, `apps/api/src/audit/public/index.ts`;
- `apps/api/src/admin/{journal.controller,journal.dto,journal.presenter}.ts`, `apps/api/src/admin/admin.module.ts`;
- `packages/shared/src/audit.ts` (`AUDIT_KINDS`, field labels);
- `apps/api/test/journal.e2e-spec.ts`;
- `apps/web/app/(admin)/admin/journal/page.tsx`, `apps/web/components/admin/journal/*`, `apps/web/components/admin/admin-nav-links.tsx` (one tab), `apps/web/lib/journal.ts`, `apps/web/messages/fr.json` and `en.json` (`journal`, `adminNav.journal`);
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
- **The API keeps a copy of the table** (`apps/api/src/admin/journal-kinds.ts`): the API never loads `@binah/shared` at runtime; `journal-kinds.spec.ts` fails when the copy and `packages/shared/src/audit.ts` differ (the pattern of `idea-rules.spec.ts`).
- **Every written code has words**: `apps/web/__tests__/audit-actions.test.ts` reads the API's `audit.record(` writers (literal `action:` codes and the constants they name) and fails naming any code missing from `AUDIT_ACTIONS` or from `journal.actions.<CODE>` in either catalogue. Story 15-03's title removal is not on `develop` yet: when it lands, its code goes into `AUDIT_KINDS` (moderation) and both catalogues, and this test says so if it does not.
- **« links to its guichet detail »**: `subject.openable` is true only for a shop still `PENDING`, the one case where 03-04's detail exists in the queue. The link is `/admin?kind=shops&shop=<id>`; the desk opens that shop's detail from `?shop=` and drops it from the address on close. *Assumption (owner absent)*: a decided shop has no detail to open, so its name stays plain text.
- **Internal fields hidden**: `requestId`, `sourceId` and `publicId` in `before`/`after` are plumbing, never shown as changes; any E.164 number inside a value is masked server-side (`maskPhone` through `phone-verification/public`), not by the screen.
- **`firstNameAndInitial` moved to `apps/api/src/common`**: ideas (10-01) and the journal name authors the same way; `ideas.service.ts` re-exports it. Epic 07's seller-orders copy is left alone (another bounded context).
- **The chip style moved next to the row style** (`desk-row.tsx`) so the queue and the journal share one chip.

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
| 5 | non-admin refused | `apps/api/test/journal.e2e-spec.ts::reader and seller get 403, signed out 401` |
| 6 | both widths | `apps/web/__tests__/admin-journal.test.tsx::the overlay is a drawer on a phone`, and the browser check with `cdt` at 390 px and 1440 px (outside verify) |
| 7 | a code without words fails | `apps/web/__tests__/audit-actions.test.ts::every code apps/api/src writes to the audit log is in AUDIT_ACTIONS` |
| 8 | /en | `apps/web/__tests__/admin-journal.test.tsx::labels, chips and the overlay's field names read in English` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge. No data change.
