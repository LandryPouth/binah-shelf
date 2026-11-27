# Plan — Story 01-03

## Implementation Context

Likely files: `packages/ui/src/components/{overlay,alert-overlay,tap-row,book-cover,match-pill,rail,bento,glass-bar}.tsx` + tests, `packages/ui/src/hooks/use-is-mobile.ts`, `apps/web/app/(dev)/design/page.tsx`.

Sources: `docs/design/maquette/binah.css` (V2 MINIMAL block, `.cov`), the `.dc.html` of each board in `## UX`, `~/dev/saas/bethl/packages/ui/src/components/{dialog,drawer,alert-dialog}.tsx` (shadcn primitives to reuse).

Execution mode: `STANDARD`. Scout pre-step: `no`.

Avoid: a second overlay implementation; feature logic inside these components.

## Decisions

- Mode chosen by `matchMedia('(max-width: 700px)')` on the client, SSR defaults to drawer markup hidden until hydration — record the chosen hydration approach here.
- vaul for the drawer, as shadcn's Drawer.

## Test Plan

- Vitest + Testing Library: each criterion with `matchMedia` mocked at 390 and 1440.
- Gallery checked by hand with `cdt` at both widths; gaps written in Result.

## Acceptance Traceability

| Criterion | Proof |
| --- | --- |
| drawer at 390 | `overlay.test.tsx::renders drawer on mobile` |
| dialog at 1440 | `overlay.test.tsx::renders dialog on desktop` |
| close + focus return | `overlay.test.tsx::escape and backdrop close and restore focus` |
| alert centred | `alert-overlay.test.tsx::alertdialog role at mobile width` |
| tap row keyboard | `tap-row.test.tsx::enter and space activate` |
| generated cover | `book-cover.test.tsx::generated cover shows title` |
| /design 404 in prod | `apps/web/__tests__/dev-routes.test.ts::design route hidden in production` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the branch; no data.
