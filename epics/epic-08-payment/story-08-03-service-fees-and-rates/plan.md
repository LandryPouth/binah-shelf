# Plan — Story 08-03

## Implementation Context

Likely files:
- migration: `PricingSetting`, `Order.{providerFeeBps,buyerShareBps,buyerFeeXaf,shopFeeXaf}`, CHECK `Order_amounts` updated (+ `.down.sql`);
- `packages/shared/src/service-fees.ts` and `apps/api/src/orders/commission.ts` (twin, `commission.spec.ts` extended);
- `apps/api/src/payments/pricing.service.ts` (+ spec), `payments/public` (`currentPricing`);
- `apps/api/src/orders/{checkout.service,mark-paid}.ts`; `apps/api/src/orders/payment.config.ts` (env becomes the first row only);
- `apps/api/src/admin/pricing.controller.ts`, `.dependency-cruiser.cjs` (`orders` → `payments/public`, `admin` → `payments/public`);
- `apps/api/test/pricing.e2e-spec.ts`;
- web: checkout/cart/order fee line, `app/[locale]/(admin)/admin/settings/*`, nav tab, fr/en; 10-06 folder note.

Search anchors: `orderCommissionXaf`, `sellerPayoutXaf`, `COMMISSION_RATE_BPS`, `commissionRateBps`, `Order_amounts`, `checkout.service`.

Execution mode: `STRICT`. Scout pre-step: no.

Avoid: recomputing any existing order; fees on delivery; the ledger (08-04 reads `buyerFeeXaf`/`shopFeeXaf`).

Validation focus:
- rates read inside the order-creation transaction;
- bounds in the API and the database;
- the shared and API functions agree.

## Decisions

- Absorbs 10-06 (owner decision 8). 10-06's owner decision of 11/12 (one rate, 0–30 %, steps of 0.5 %, reason, history) is kept for the commission; the provider fee and reader share are added beside it.
- Copy at creation, not at payment: the reader pays the total they saw (rule A2 amended in `business-rules.md`).
- Assumption (owner absent 14/12): global rate on books only; MMGate's fee on delivery is ours (epic Decisions).

## Security Questions (for the STRICT review)

- Can a client send its own total or fee and have it accepted?
- Admin only, journaled with before/after; no route edits an order's copied rates.

## Test Plan

Unit: fee function table (shared + API). e2e: creation snapshot, change between creation and payment, refusals, concurrency, roles. Web: fee line, settings overlay. Browser: 390/1440 fr/en.

## Acceptance Traceability

(filled by the implementer)

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert; columns are additive with defaults (`buyerFeeXaf` 0); `.down.sql` drops them once no order depends on them.
