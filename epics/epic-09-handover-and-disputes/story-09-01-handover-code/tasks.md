# Tasks — Story 09-01

## Status: planned

## Pre-Implementation

- [ ] Epic 07 and story 11-08 landed on `develop` (`ai-flow status`); otherwise stop
- [ ] Read spec.md, plan.md, boards Suivi-mobile and Vendeur-remise-mobile, 07-05's order page, 07-07's parcel page
- [ ] Scout: every reader and writer of `Order.status`
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [ ] Failing tests first: `handover-code.spec.ts`, `order-handover.e2e-spec.ts`
- [ ] Migration, `handover-code.ts`, `handover.config.ts`, transition, route, per-account limit, reader DTO
- [ ] Web blocks (reader, shop), « Remis » tab, fr + en keys, FAQ answer; OpenAPI regenerated (`heavy pnpm run generate:api`)

## Validation

- [ ] Commands of plan.md green via `heavy` (one verify at close)
- [ ] Browser at 390 px and 1440 px, `/fr` and `/en`: ready order → code → entry → « Remise »

## Human to-do

- [ ] (before: deploy) Set `HANDOVER_CODE_SECRET` (random, 32+ bytes) in each environment's API variables; never rotate it while orders are ready (live codes change).

## Result

### Rollback Notes
