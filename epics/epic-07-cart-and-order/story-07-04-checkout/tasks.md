# Tasks — Story 07-04

## Status: in-progress

## Pre-Implementation

- [x] Stories 07-01 and 07-03 landed on `develop` (982dd6c); otherwise stop
- [x] Read this story's `spec.md` and `plan.md`, boards Checkout, Checkout-mobile, Checkout-recevoir-mobile
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing spec `handover-choice.spec.ts`; failing e2e: amounts, snapshot, stale choice, addresses, ownership, pause
- [x] Migration and rollback file; `GET /v1/checkout`; `POST /v1/orders` with the choice; saved addresses and their deletion hook; OpenAPI regenerated
- [x] `/checkout` at both widths (modes, address or pickup slot, summary, glass bar); `/cart` → `/checkout`; the order page shows the handover; private matcher; French copy

## Validation

- [ ] Commands of `plan.md` green, via `heavy`
- [ ] `cdt` at 390 px and 1440 px, delivery then pickup, with an existing test account

## Human to-do

- [ ] (before: deploy) Deploy 07-04 together with (or right after) 07-03: it is 07-04 that makes `POST /v1/orders` refuse a paused shop (`SHOP_PAUSED`); the 07-03 line « pas de prod entre 07-03 et 07-04 » closes once both are deployed.

## Result

### Rollback Notes

Revert the merge of 07-04, then run `apps/api/prisma/rollbacks/20261211150000_checkout.down.sql` with `psql -1` (runbook in the file). It drops `DeliveryAddress` and the order's snapshot columns and forgets the migration. While an order holds a snapshot it stops, unless the operator confirms the loss in the same transaction (`SET LOCAL binah.confirm_checkout_loss = 'yes'`). Tested on a scratch database by `apps/api/test/migrations/checkout.e2e-spec.ts`. Lost: saved addresses, and the recipient, address and slot of every order placed at the checkout. Copies, holds, carts and the orders themselves stay.
