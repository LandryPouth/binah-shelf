# Tasks — Story 05-02

## Status

planned

## Pre-Implementation

- [ ] Story 05-01 landed on the epic branch; otherwise stop
- [ ] Scout: every reader of `quantity` (see `plan.md`), each marked available or on hand
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [ ] Failing e2e: criteria 1–7, 10
- [ ] Migration (`reservedQuantity` and its CHECK, `StockReservation`, `heldDelta`, `reservationId`) and its rollback file
- [ ] `reserve`, `release`, `convertToSale`, touch-time expiry, the sweep job, the `STOCK_RESERVED` guard, `stock:hold`
- [ ] Seam on available stock; 04-06's list gains `reservedQuantity`; « Réservé » column; OpenAPI regenerated

## Validation

- [ ] Commands of `plan.md` green, via `heavy`; the search p95 test under `CI=true`
- [ ] `cdt` at 390 px and 1440 px with `stock:hold`, seller then reader

## Human to-do

## Result

### Rollback Notes
