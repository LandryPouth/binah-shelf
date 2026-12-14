# Tasks — Story 08-01

## Status: planned

## Pre-Implementation

- [ ] Epic 07 and 09-01 landed (`ai-flow status`); read spec.md, plan.md, `docs/plans/payment-mmgate.md` §3–4, boards Checkout-payer-mobile and Paiement
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [ ] Failing tests first (`normalise` table, no double collection, only the job confirms)
- [ ] Migration, adapter (MMGate v2 + simulated), routes, polling job, journal kinds, boundaries
- [ ] Web payment screens, fr + en; OpenAPI regenerated

## Validation

- [ ] Commands green via `heavy` (one verify at close); browser 390/1440 fr/en through `binah-heavy binah-serve` and `cdt`

## Human to-do

- [ ] (before: deploy) `MMGATE_API_TOKEN` of the « binah-api » user and `PAYMENT_PROVIDER=mmgate` on the API host; `MMGATE_BASE_URL` if MMGate changes it.

## Result

### Rollback Notes
