# Tasks — Story 10-02

## Status: in-progress

## Pre-Implementation

- [x] Story 10-01 landed on `develop`; otherwise stop
- [x] Read this story's `spec.md` and `plan.md`, board Admin-guichet

## Implementation

- [x] Failing e2e: order, actors, pagination, kind filter, roles, masked phone
- [x] `AuditService.page`; `AUDIT_KINDS`; journal route, DTO, presenter; OpenAPI regenerated
- [x] `/admin/journal`: tab, chips, rows, overlay, « Plus ancien », empty state
- [x] French and English copy (`journal`, `adminNav.journal`)

## Validation

- [ ] Commands of `plan.md` green, via `heavy`
- [ ] `cdt` at 390 px and 1440 px with the existing admin test account

## Human to-do

## Acceptance Traceability

1. `apps/api/test/journal.e2e-spec.ts::lists lines newest first with actor labels`
2. `apps/api/test/journal.e2e-spec.ts::keyset pages never repeat a line`
3. `apps/api/test/journal.e2e-spec.ts::filters by kind and refuses an unknown kind`
4. `apps/web/__tests__/admin-journal.test.tsx::row opens the change overlay`
5. `apps/api/test/journal.e2e-spec.ts::reader and seller get 403, signed out 401`
6. `apps/web/__tests__/admin-journal.test.tsx::the overlay is a drawer on a phone`, plus the browser check (`cdt`, 390 px and 1440 px)
7. `apps/web/__tests__/audit-actions.test.ts::every code apps/api/src writes to the audit log is in AUDIT_ACTIONS` (and `::every code of AUDIT_ACTIONS has journal.actions.<CODE> in fr.json and en.json`)
8. `apps/web/__tests__/admin-journal.test.tsx::labels, chips and the overlay's field names read in English`

## Result

### Rollback Notes
