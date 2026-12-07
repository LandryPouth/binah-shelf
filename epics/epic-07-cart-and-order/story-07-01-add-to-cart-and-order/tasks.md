# Tasks — Story 07-01

## Status: planned

## Pre-Implementation

- [ ] Read `RULES.md`, this story's `spec.md` and `plan.md`, boards Livre, Livre-mobile, Panier, Toasts
- [ ] Scout: offer row and mobile bar, `catalog-copies.service.ts`, `StockHolds` and `stock-holds.e2e-spec.ts`, the shelf module
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [ ] Failing e2e: criteria 1–7 (two users, parallel keys, a line taken meanwhile)
- [ ] Migration and rollback file; `cart` and `orders` modules with their dependency-cruiser rules and `orders-writes.spec.ts`
- [ ] `StockHolds.reserveIn(tx, …)` in `inventory`, with its spec; `reserve` wraps it
- [ ] `GET /v1/cart`, `PUT /v1/cart/items/{listingId}`, `POST /v1/orders`, `GET /v1/orders/{ref}`; cart emptied on account deletion; OpenAPI regenerated
- [ ] « Ajouter au panier » on the offer rows (signed-out modal, toast), bare `/cart`, `/orders/[ref]`, private matcher, French copy

## Validation

- [ ] Commands of `plan.md` green, via `heavy`
- [ ] `cdt` at 390 px and 1440 px with an existing test account

## Human to-do

## Result

### Rollback Notes
