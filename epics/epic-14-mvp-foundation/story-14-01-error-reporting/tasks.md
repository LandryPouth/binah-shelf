# Tasks — Story 14-01

## Status: in-progress

## Pre-Implementation

- [ ] Epic 07 landed on `develop`
- [ ] Read this story's `spec.md`, `plan.md`, the epic index (Porting rules) and the bethl sources listed
- [ ] Check `@sentry/nestjs` on platform-node and `@sentry/nextjs` on Next 16 (throwaway boot); record the choice in Decisions

## Implementation

- [ ] Port scrub + reporter specs (red), then the code; binah's +237 and route cases
- [ ] Sentry init in `main.ts`; reporter in `all-exceptions.filter.ts` (5xx only, request id tag)
- [ ] Web: instrumentation, configs, scrub, `global-error.tsx` with fr/en copy
- [ ] `.env.example` entries

## Validation

- [ ] Commands of `plan.md` green, via `flock … heavy`
- [ ] Browser check of `global-error.tsx` at 390 and 1440 px

## Human to-do

- [ ] (later) Create the Sentry organisation and the `binah-api` / `binah-web` projects; put the DSNs in Render and Vercel (epic 13)

## Result

### Rollback Notes
