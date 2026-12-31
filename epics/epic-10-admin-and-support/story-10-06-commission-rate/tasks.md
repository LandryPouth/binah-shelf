# Tasks — Story 10-06

## Status: parked

**Absorbed by [08-12](../../epic-08-payment/story-08-12-adjust-rates/spec.md) on 14/12/2026 (split from 08-03 on 30/12/2026)**: the commission becomes one of three settings (commission, provider fee, reader's share), copied at order creation (owner decision 8 of epic 08). Never run.

## Pre-Implementation

- [ ] The owner confirmed decision 8; epic 07's story 07-06 and story 10-01 landed on `develop`; otherwise stop
- [ ] Read this story's `spec.md` and `plan.md`, board Admin-guichet

## Implementation

- [ ] Failing e2e: default, change then `markPaid`, refusals, concurrency, roles
- [ ] Migration + rollback file; `currentCommissionRate`, `changeCommissionRate`; `markPaid` reads the setting
- [ ] Admin commission routes; dependency-cruiser allow; `AUDIT_KINDS`; OpenAPI regenerated
- [ ] « Réglages »: rate, overlay with confirmation, history; French copy

## Validation

- [ ] Commands of `plan.md` green, via `heavy`
- [ ] `cdt` at 390 px and 1440 px with the existing admin test account

## Human to-do

## Result

### Rollback Notes
