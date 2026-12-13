# Plan — Story 16-02

## Implementation Context

- Execution mode: `STANDARD`: touches every navigation path and a lint rule; no data, no access rule.
- Targets:
  - `apps/web/package.json`: `nextjs-toploader` (pinned, `heavy pnpm install`).
  - Root `[locale]` layout: `<NextTopLoader color="var(--accent token)" height={3} showSpinner={false} />`.
  - `apps/web/lib/navigation.ts` (or `lib/use-navigate.ts`): `useNavigate`; `lib/loading.ts`: `trackLoading`; `lib/click-guard.ts`: `stopClick`.
  - The ~25 `router.push|replace` call sites (`rg -n "router\.(push|replace)" apps/web --glob '!**/__tests__/**'`).
  - Inert clicks in links: `rg -n "stopPropagation" apps/web/components`.
  - ESLint config of `apps/web`: the restriction.

## Decisions

- `Assumption (owner absent 13/12)`: `nextjs-toploader` rather than a hand-made bar: it is what the other app runs, it hooks App Router navigations, and it is not a « native component » (a styled div) so the shadcn-only rule holds.
- `Assumption (owner absent 13/12)`: actions light the bar through one helper at the shared submit paths, not every button: one implementation, and quick toggles (heart) stay silent.
- The lint restriction is the guard that keeps future `router.push` calls on the hook.

## Test Plan

- Web Vitest: layout mounts the loader; `useNavigate`; `trackLoading`; `stopClick` with a document listener spy; three action call sites wrapped.
- Lint: the rule fires on a fixture and the app is clean.
- Browser check (cdt, Slow 3G at 390 px, 1440 px, reduced motion).

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | one loader mounted | |
| 2 | useNavigate | |
| 3 | trackLoading | |
| 4 | lint restriction | |
| 5 | inert click silent | |
| 6 | actions wrapped | |
| 7 | browser check | |
