# Plan — Story 01-02

## Implementation Context

Likely files: `packages/ui/src/styles/{tokens.css,globals.css}`, `packages/ui/src/components/logo.tsx`, `packages/ui/src/components/logo.test.tsx`, `apps/web/app/layout.tsx`, `apps/web/app/{icon.svg,apple-icon.png}`, `scripts/check-tokens.mjs`, root `package.json` (`lint:tokens`).

Sources: `docs/design/tokens.md`, `docs/design/maquette/binah.css` (`:root`, V2 MINIMAL), `docs/design/brand/*.svg`, `docs/design/brand/marks.py` (geometry), `~/dev/saas/bethl/packages/ui/src/styles/globals.css` (shadcn variable layout to mirror).

Execution mode: `STANDARD`. Scout pre-step: `no`.

Avoid: copying BeThl's colours or fonts; editing generated shadcn primitives beyond their theme variables.

## Decisions

- Role names, not the mockup's historical names (`laterite`, `mangue`…).
- The drift check is a small Node script (AST-free regex on className/style/CSS) rather than a Stylelint/ESLint plugin: fewer deps; upgrade if it produces false positives.

## Test Plan

- `scripts/check-tokens.test.mjs`: fixtures that must fail (hex in className, inline style, CSS file) and pass (token class, `tokens.css`).
- `packages/ui/src/components/logo.test.tsx`: unique ids, small-size variant, wordmark text.
- `apps/web/__tests__/book-page.test.tsx`: serif class on title.

## Acceptance Traceability

| Criterion | Proof |
| --- | --- |
| raw colour fails | `scripts/check-tokens.test.mjs::flags hex in className and style` |
| contrast | `scripts/check-tokens.test.mjs::token pairs meet AA` |
| unique clip ids | `logo.test.tsx::two logos have distinct clip ids` |
| favicon under 24 px | `logo.test.tsx::uses flat mark below 24px` |
| serif + paper | `book-page.test.tsx::title uses serif token` + cdt check in Result |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the branch; no data.
