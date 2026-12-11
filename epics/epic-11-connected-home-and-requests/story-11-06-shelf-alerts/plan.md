# Plan — Story 11-06

## Implementation Context

Likely files:
- a migration (`ShelfItem` baseline columns, backfill) and its rollback file;
- `apps/api/src/shelf/{shelf-alerts.rules,shelf-alerts.sweep,shelf.service}.ts`, `shelf/public/index.ts`;
- `.dependency-cruiser.cjs` (`shelf-boundaries` gains `notifications/public`, `catalog/public`);
- `apps/api/src/shelf/shelf-alerts.rules.spec.ts`, `apps/api/test/shelf-alerts.e2e-spec.ts`;
- `apps/web/components/shelf/*`, `apps/web/messages/fr.json` (`shelfAlerts`);
- regenerated OpenAPI files.

Search anchors: `shelf-boundaries`, `CatalogCopiesService`, `hasStock`, `stock-hold-sweep.service.ts`.

Execution mode: `STANDARD` (rules on own table; the boundary change is listed in the epic's approved `## Boundaries`). Scout pre-step: `no`.

Avoid: `apps/api/src/requests/*`, the home (11-07).

Validation focus: thresholds, the weekly cap, one message per return, baseline moves even when skipped.

## Decisions

- **Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 11)**: Every new text exists in French and English (`fr.json` and `en.json`): the owner wants the app bilingual.
- **Threshold 5 % and 200 F**: below that a « drop » is noise (a 50 F rounding). A default, recorded here; the owner can change the constants.
- **The baseline moves even when nothing is sent**, so turning a switch on never releases a backlog.
- **Per-book alerts are out**: no board shows them, and P5 hides out-of-stock copies from the book page.

## Test Plan

- TDD: unit tests of the rules (thresholds, cap, rise then fall, return cycles); e2e of the sweep with consent, kind off and boundaries.
- Web Vitest: the shelf row's dropped price.
- Browser: `cdt` at 390 and 1440 px.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | weekly price drop | `apps/api/test/shelf-alerts.e2e-spec.ts::price drop once a week` |
| 2 | thresholds | `apps/api/src/shelf/shelf-alerts.rules.spec.ts::small drop and rise then fall are silent` |
| 3 | back in stock | `apps/api/test/shelf-alerts.e2e-spec.ts::back in stock each time` |
| 4 | kind off | `apps/api/test/shelf-alerts.e2e-spec.ts::kind off moves baseline` |
| 5 | boundaries | `pnpm run lint:deps` |
| 6 | shelf row | `apps/web/__tests__/shelf.test.tsx::dropped price`; `cdt` at 390 and 1440 px |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then run the rollback file in one transaction. It drops the added columns, and deletes the migration's `_prisma_migrations` row. The shelf itself is unchanged.
