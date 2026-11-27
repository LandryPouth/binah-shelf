# Tasks — Story 01-02

## Status

in-progress

## Pre-Implementation

- [x] Read `RULES.md`, this story's `spec.md` and `plan.md`, and the boards named in `## UX`

## Implementation

- [x] `tokens.css` + Tailwind theme + shadcn variable mapping
- [x] Fonts in `layout.tsx`
- [x] `<Logo>` with variants and tests
- [x] Icons and metadata
- [x] Book page restyled with tokens
- [x] `check-tokens.mjs` with tests, wired into `lint`

## Validation

- [x] Commands of `plan.md` green
- [x] Rendered at 390 px and 1440 px with `cdt`; gaps against the boards written in `## Result` (no screenshot committed)

## Result

- Tokens: `packages/ui/src/styles/tokens.css` (all of tokens.md, Tailwind default palette removed, radius, `desktop:` breakpoint, `bs-fade/pop/up` with reduced motion); `globals.css` maps shadcn variables onto them; fonts Instrument Serif / Geist / Geist Mono via `next/font` in `apps/web/app/layout.tsx`.
- `Logo` in `packages/ui/src/components/logo.tsx` (wave, flat < 24 px, mono; `onDark`; clip id per instance from `useId`), tested in `logo.test.tsx`; `packages/ui` now runs Vitest (`pnpm --filter @binah/ui test`).
- `lint:tokens` = `scripts/check-tokens.mjs`, chained in `pnpm run lint`; tested by `scripts/check-tokens.test.mjs` (run by `pnpm test`). A probe `apps/web/app/drift-probe.tsx` with `text-[#123456]` and `style={{ color: '#123456' }}` made it fail with `apps/web/app/drift-probe.tsx:2 raw colour …` (probe removed).
- Book page and home restyled with tokens only; `icon.svg` and `apple-icon.png` added; `<title>` stays « Binah Shelf ».
- `ai-flow verify --story` green (typecheck, test, lint, lint:deps; coverage level « evidence », no lcov). Warning « policy changed » on `packages/ui/tsconfig.json` (`allowImportingTsExtensions`, test files) and the new `packages/ui/vitest.config.ts`.
- Browser (Chrome via `cdt`, API on :8102, `next dev` on :3102, dev database): `/books/les-impatientes` at 1440 px — h1 font `"Instrument Serif"`, 48 px, colour rgb(17 21 27); body background rgb(247 248 250) = `#F7F8FA`; price in Instrument Serif; no horizontal scroll at 390 px (h1 36 px); no console error. `/` shows the logo (waves fill rgb(11 37 69)…, « Shlf » rgb(26 79 134)), title « Binah Shelf », `icon.svg` and `apple-icon.png` linked. Servers stopped.
- Gaps against the boards: the book page is a token-styled list, not the `Livre` board layout (cover, overlay rows) — that comes with 01-03/01-04 and epic 06.


### Rollback Notes
