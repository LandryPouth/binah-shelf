# Tasks — Story 03-07

## Status

planned

## Pre-Implementation

- [ ] Check 03-03, 03-04 and 03-05 have landed on the epic branch; otherwise stop
- [ ] Read boards Vendeur-vitrine, Vendeur-vitrine-mobile, Boutique, Admin-guichet
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [ ] Failing e2e: criteria 2–6
- [ ] Migration `about`, `hours`, `StoreChangeRequest`
- [ ] Seller routes (request, cancel, history); admin review (diff, validate, refuse); emails; public allowlist; OpenAPI regenerated
- [ ] `/seller` storefront: edit in place / drawer, « Envoyer pour validation » with reason, pending and refused states, leave guard, no-shop state
- [ ] Guichet: change-request rows and diff detail

## Validation

- [ ] Commands of `plan.md` green
- [ ] `cdt` at 390 px and 1440 px with existing approved test seller and test admin

## Human to-do

## Result

### Rollback Notes
