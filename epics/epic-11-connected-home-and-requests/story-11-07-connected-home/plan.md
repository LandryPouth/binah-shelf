# Plan — Story 11-07

## Implementation Context

Likely files:
- a migration (`ReaderTaste`) and its rollback file;
- `apps/api/src/home/{home.module,connected-home.controller,connected-home.service,picks.rules,tastes.controller,tastes.service}.ts`, `home/public/index.ts`;
- `apps/api/src/orders/public/index.ts` (read-only « latest order in progress », if not already exported by epic 07), `shops/public` (city shops and hours), `requests/public` (latest found request), `shelf/public` (11-06);
- `.dependency-cruiser.cjs` (`home-boundaries`, `home-public-only`);
- `apps/api/src/home/picks.rules.spec.ts`, `apps/api/test/connected-home.e2e-spec.ts`;
- `apps/web/app/(reader)/page.tsx` (signed-in branch), `apps/web/components/connected-home/*`, `apps/web/lib/connected-home.ts`, `apps/web/messages/fr.json` (`connectedHome`);
- regenerated OpenAPI files.

Search anchors: `home.service.ts` (`weekStart`, `HOME_STATEMENT_TIMEOUT_MS`, `bookCards`), `getHome`, `orders/public`, `DeliveryAddress`.

Execution mode: `STANDARD` (read-only aggregation behind the session, plus one per-reader table). Scout pre-step: `no`.

Avoid: changing `GET /v1/home` or its cache; epic 09 statuses.

Validation focus:
- per-reader data, never cached publicly;
- picks exclude shelf and bought books;
- weekly stability;
- no empty tile.

## Decisions

- **Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 11)**: decisions 4 and 6 (recommendations).
- **Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 11)**: decision 5: suggestions use tastes, shelf, orders **and** the books the reader opened (`ProductView`, written only by `home`, 90 days then purged by a daily job, never exposed to shops, deleted with the account). The board's original sentence about opened books is kept.
- **Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 11)**: the page follows the bento style of the mockup (boards Accueil-connecte, Accueil-connecte-mobile): an acceptance criterion.
- **Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 11)**: Every new text exists in French and English (`fr.json` and `en.json`): the owner wants the app bilingual.
- **A separate `home` module and route**, so the public `GET /v1/home` keeps its 60 s shared cache and never sees a session.
- **Rules, not AI** (Hors MVP): signals are tastes, shelf rayons and authors, order rayons. Owner decisions 4–6 (recommended answers).
- **« 96 % » only if honest**: signals matched ÷ signals considered; otherwise the number is not shown.

## Test Plan

- TDD:
  - unit tests of the pick rules (exclusions, ordering, weekly seed, no-signal case);
  - e2e for ownership, private cache, tiles present or absent, tastes update.
- Web Vitest: the signed-in and signed-out branches, tiles, the tastes dialog.
- Browser: `cdt` at 390 and 1440 px with existing test accounts.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | home for Aïcha / public for visitors | `apps/api/test/connected-home.e2e-spec.ts::home of a reader with tastes, shelf and order`; `apps/web/__tests__/home.test.tsx::signed out keeps public home` |
| 2 | weekly stability, update | `apps/api/src/home/picks.rules.spec.ts::stable within the week; tastes change picks` |
| 3 | no empty tile | `apps/api/test/connected-home.e2e-spec.ts::tiles without data are absent` |
| 4 | ownership, private | `apps/api/test/connected-home.e2e-spec.ts::own data, 401, private cache` |
| 5 | book views | `apps/api/test/connected-home.e2e-spec.ts::views recorded once a day, purged at 90 days, private` |
| 6 | boundaries | `pnpm run lint:deps` |
| 7 | boards (bento, fr/en) | `apps/web/__tests__/connected-home.test.tsx::tiles and tastes dialog`; `cdt` at 390 and 1440 px |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then run the rollback file in one transaction. It drops `ReaderTaste`, and deletes the migration's `_prisma_migrations` row. Signed-in readers get the public home again.
