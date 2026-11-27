# Plan — Story 01-04

## Implementation Context

Likely files: `packages/ui/src/components/{top-nav,tab-bar,seller-nav,seller-tab-bar,footer,states}.tsx`, `apps/web/app/(reader)/layout.tsx`, `apps/web/app/(seller)/seller/layout.tsx`, `apps/web/app/(admin)/admin/layout.tsx`, placeholder `page.tsx` files, `apps/web/app/{not-found,error}.tsx`, `apps/web/i18n/*`, `apps/web/messages/fr.json`, `scripts/check-messages.mjs`.

Sources: boards in `## UX`; `~/dev/saas/bethl/apps/web/i18n` (next-intl setup to copy).

Execution mode: `STANDARD`. Scout pre-step: `no`.

Avoid: auth logic, data fetching in layouts.

## Decisions

- Navigation components are presentational (`items`, `active`, `cartCount` props) so apps decide state.

## Test Plan

Testing Library with `matchMedia` mocked; a Playwright smoke test (`/`, `/seller`, `/nope`) at 390 and 1440 if Playwright is already wired, else Testing Library only and note it in Result.

## Acceptance Traceability

| Criterion | Proof |
| --- | --- |
| TopNav desktop | `apps/web/__tests__/shell.test.tsx::desktop shows top nav` |
| TabBar mobile | `shell.test.tsx::mobile shows tab bar with aria-current` |
| seller nav | `shell.test.tsx::seller routes use seller nav` |
| 404 | `apps/web/__tests__/states.test.tsx::not found state` |
| error | `states.test.tsx::error boundary shows retry` |
| missing key | `scripts/check-messages.test.mjs::flags missing key` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the branch; no data.
