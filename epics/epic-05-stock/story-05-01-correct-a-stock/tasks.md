# Tasks — Story 05-01

## Status

planned

## Pre-Implementation

- [ ] Story 04-06 (and 04-05) merged on `develop`; otherwise stop
- [ ] Read boards Vendeur-stock, Vendeur-stock-mobile; read 04-06's row component
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [ ] Failing e2e: criteria 1–7
- [ ] Migration (`StockMovementType`, `StockReason`, `StockMovement`, backfill, ceiling 999) and its rollback file; seed opening movements
- [ ] `inventory` module and `inventory/public` `openingBalance`; `writeCopy` through it; shared reason rules and their spec; dependency-cruiser rules and `inventory-writes.spec.ts`
- [ ] Web: stepper on « Mes livres » rows, « Corriger un stock » panel / drawer, `/seller/stock` redirect; OpenAPI regenerated

## Validation

- [ ] Commands of `plan.md` green, via `heavy`
- [ ] `cdt` at 390 px and 1440 px; the corrected copy checked as a reader

## Human to-do

## Result

### Rollback Notes
