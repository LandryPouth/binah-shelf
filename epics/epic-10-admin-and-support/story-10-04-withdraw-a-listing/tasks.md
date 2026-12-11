# Tasks — Story 10-04

## Status: planned

## Pre-Implementation

- [ ] The owner confirmed decision 6; story 10-03 landed on `develop`; otherwise stop
- [ ] Read this story's `spec.md` and `plan.md`, boards Admin-guichet, Vendeur-stock
- [ ] List every reader of `ListingStatus` and how it treats `REMOVED`

## Implementation

- [ ] Failing e2e: public reads, seller writes, restore, hold kept, idempotence, roles
- [ ] Migration + rollback file; `removeListing`, `restoreListing`, `findListingsForModeration`; `shownStatus`
- [ ] Admin listing routes in `moderation`; `AUDIT_KINDS`; OpenAPI regenerated
- [ ] Guichet « Catalogue »: search, chips, rows, reason overlay, toast
- [ ] « Mes livres » removed row; French copy

## Validation

- [ ] Commands of `plan.md` green, via `heavy`
- [ ] `cdt` at 390 px and 1440 px with the existing admin and seller test accounts

## Human to-do

## Result

### Rollback Notes
