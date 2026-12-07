# Tasks — Story 07-06

## Status: planned

## Pre-Implementation

- [ ] Stories 07-01 and 07-04 landed on `develop`; otherwise stop
- [ ] Read this story's `spec.md` and `plan.md`, boards Vendeur-colis, Vendeur-colis-mobile
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [ ] Failing e2e: `markPaid` (twice, expired, with a parallel cancel), seller lanes, other shop, accept; failing script guard spec
- [ ] Migration and rollback file; `StockHolds.convertToSaleIn`; `markPaid` in `orders/public`; `order:mark-paid` script
- [ ] Seller routes (list, accept, count); OpenAPI regenerated
- [ ] `/seller/orders` from the boards; live « Colis » count; French copy

## Validation

- [ ] Commands of `plan.md` green, via `heavy`
- [ ] `cdt` at 390 px and 1440 px as an existing seller test account, after `order:mark-paid`

## Human to-do

## Result

### Rollback Notes
