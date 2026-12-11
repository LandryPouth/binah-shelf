# Plan — Story 11-04

## Implementation Context

Likely files:
- a migration (request details, `RequestSupport`, photo link, `hiddenAt`) and its rollback file;
- `apps/api/src/requests/{reader-requests.controller,reader-requests.service,request-found.sweep,request-expiry.sweep,request-rules}.ts`;
- `apps/api/src/admin/requests.controller.ts` (hide, audited);
- `packages/shared/src/requests.ts`;
- `apps/api/test/reader-requests.e2e-spec.ts`;
- `apps/web/app/(reader)/requests/page.tsx`, `apps/web/components/requests/*`, `apps/web/messages/fr.json` (`requests`);
- regenerated OpenAPI files.

Search anchors: `readSearchQuery`, the 04-07 suggestion route, `hasStock`, `photo-uploads.service.ts`, `images-via-listings-only`, `audit/public`.

Execution mode: `STANDARD` (11-01's module and boundaries; public anonymous reads; one migration on own tables). Scout pre-step: `no`.

Avoid: `apps/api/src/requests/seller-*` and `/seller/requests` (11-05 runs in parallel); `notifications` internals.

Validation focus:
- anonymity of public lists;
- « found » matching (city, condition, budget, in stock);
- one notification per person;
- `listings` never imports `requests`.

## Decisions

- **Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 11)**: decision 7: published at once, 10 open at most, 60 days, hidden afterwards by the owner (audited).
- **Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 11)**: Every new text exists in French and English (`fr.json` and `en.json`): the owner wants the app bilingual.
- **« Found » by sweep, not by an event from `listings`**: the boundary stays one-way (`requests` reads `catalog/public`). Ten minutes of delay is fine for a book someone waited weeks for.
- **The request photo:** if `listings/public` does not export an upload for other modules, this story exports a narrow `PhotoUploads.forRequest` there rather than giving `requests` the Cloudinary secret (rule `images-via-listings-only`). Recorded in `## Decisions` when done.
- Owner decision 7 (recommended answer): published at once, 10 open per reader, 60 days, hidden by the owner after the fact.

## Test Plan

- TDD: e2e for anonymity, the limit, supports, found matching (in and out of budget, city, condition), expiry, hide and its audit, roles.
- Web Vitest: the form, the tabs and counts, the rows' states.
- Browser: `cdt` at 390 and 1440 px with existing test accounts.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | anonymous list, limit | `apps/api/test/reader-requests.e2e-spec.ts::public list is anonymous; ten open max` |
| 2 | moi aussi | `apps/api/test/reader-requests.e2e-spec.ts::support is idempotent, not on own` |
| 3 | found | `apps/api/test/reader-requests.e2e-spec.ts::found when an offer fits; notifies each once` |
| 4 | expiry | `apps/api/test/reader-requests.e2e-spec.ts::closed after 60 days` |
| 5 | hide | `apps/api/test/reader-requests.e2e-spec.ts::owner hides, audited; reader 403` |
| 6 | boards | `apps/web/__tests__/requests-page.test.tsx::tabs and rows`; `cdt` at 390 and 1440 px |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then run the rollback file in one transaction. It drops `RequestSupport` and the added columns, and deletes the migration's `_prisma_migrations` row. Request photos left in Cloudinary are removed by the daily photo cleanup once unreferenced.
