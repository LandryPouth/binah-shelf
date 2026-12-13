# Tasks — Story 10-03

## Status: in-progress

## Pre-Implementation

- [ ] The owner confirmed decision 7 and the boundaries of `moderation`; story 10-01 landed on `develop`; otherwise stop
- [ ] Read this story's `spec.md` and `plan.md`, boards Admin-guichet, Etats
- [ ] Scout: every reader of `Store.status` (API and web) listed in `plan.md` with how it treats `SUSPENDED`

## Implementation

- [ ] Failing e2e: public reads, seller writes, reinstate, refusals, idempotence, roles
- [ ] Migration + rollback file; `suspendShop`, `reinstateShop`, `listShops`, `lastSuspension` in `shops/public`
- [ ] `moderation` module, admin shop routes, DTOs; dependency-cruiser rules; `AUDIT_KINDS`; OpenAPI regenerated
- [ ] Guichet « Boutiques »: search, chips, rows, reason overlay, toast
- [ ] Seller `SuspendedState`; French copy

## Validation

- [ ] Commands of `plan.md` green, via `heavy`
- [ ] `cdt` at 390 px and 1440 px with the existing admin and seller test accounts

## Human to-do

## Result

### Rollback Notes
