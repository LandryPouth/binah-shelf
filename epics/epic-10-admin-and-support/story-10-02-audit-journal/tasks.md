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

- [x] Commands of `plan.md` green, via `heavy`
- [x] `cdt` at 390 px and 1440 px with the existing admin test account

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

- API: `GET /v1/admin/journal` (`@Roles('ADMIN')`): keyset pages of 50 on `(createdAt desc, id desc)`, `kind` and `subject` filters, names resolved once per page, numbers masked, internal ids hidden. `AuditService.page` added to `audit/public`; `record` unchanged.
- Web: tab « Journal », `/admin/journal` with chips, rows in the guichet's layout, « Ce qui a changé » overlay (drawer ≤ 700 px, dialog above), « Plus ancien », empty states; fr and en copy. The desk opens a waiting shop's detail from `?shop=`. On a phone the tab strip scrolls the current tab into view (five tabs no longer fit 390 px).
- Tests: `journal.e2e-spec.ts` (5), `journal-kinds.spec.ts`, `journal.presenter.spec.ts`, `admin-journal.test.tsx` (13), `audit-actions.test.ts` (4, red case proven on a fixture), two desk tests for `?shop=`.
- Validation: `heavy ai-flow verify --story …` green (typecheck, test, lint, lint:deps); evidence `2026-12-13T23-49-59-655Z-verify.json`. A later commit (strip scroll, one component and one test) was checked with its targeted tests and oxlint only.
- Browser check (`binah-serve`, `cdt`, existing admin test account, dev DB read only — no migration in this story): `/fr` and `/en/admin/journal` at 390 px and 1440 px; the one dev line (`TRANSLATION_SWITCHED`) reads « Réglage · Traduction automatique changée · Réglage de la plateforme · Raison … · Par Vous »; overlay « Activée : Non → Oui » is `drawer-content` at 390 px and `dialog-content` at 1440 px; « Boutiques » / « Callbacks » show the empty state; no console error.
- EXPLAIN not run on the dev seed (one audit line there); the kind filter is `action IN (…)` on `@@index([action, subjectType, createdAt])`.
- Risks: codes from stories not yet on `develop` (15-03's title removal, any epic 11 notification audit) need `AUDIT_ACTIONS` + `journal.actions.*` entries; `audit-actions.test.ts` fails naming them when they land. The scan reads `action:` in files calling `audit.record(`: a code passed through a variable that is not an upper-case constant would escape it.

### Rollback Notes
