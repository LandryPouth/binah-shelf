# Tasks — Story 07-04

## Status: planned

## Pre-Implementation

- [ ] Stories 07-01 and 07-03 landed on `develop`; otherwise stop
- [ ] Read this story's `spec.md` and `plan.md`, boards Checkout, Checkout-mobile, Checkout-recevoir-mobile
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [ ] Failing spec `handover-choice.spec.ts`; failing e2e: amounts, snapshot, stale choice, addresses, ownership, pause
- [ ] Migration and rollback file; `GET /v1/checkout`; `POST /v1/orders` with the choice; saved addresses and their deletion hook; OpenAPI regenerated
- [ ] `/checkout` at both widths (modes, address or pickup slot, summary, glass bar); `/cart` → `/checkout`; the order page shows the handover; private matcher; French copy

## Validation

- [ ] Commands of `plan.md` green, via `heavy`
- [ ] `cdt` at 390 px and 1440 px, delivery then pickup, with an existing test account

## Human to-do

## Result

### Rollback Notes
