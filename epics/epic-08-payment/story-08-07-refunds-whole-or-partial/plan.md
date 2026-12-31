# Plan — Story 08-07

## Implementation Context

Likely files:
- migration `Refund`, `RefundItem` (+ `.down.sql`);
- `apps/api/src/payments/{refunds.service,refund-amounts,debt.service,refunds.controller}.ts` (+ specs);
- `disputes/public` (read outcome and items), `orders/public` (cancel a paid order; stock back);
- `payout-batch.service.ts` (debts first);
- `apps/api/test/refunds.e2e-spec.ts`; web order page, owner screen, fr/en.

Search anchors: `REFUND_ITEMS`, `DISPUTE_DECIDED`, `SUSPENSE`, `PAYMENT_UNMATCHED`, `refundedFees`, `shopShareXaf`.

Execution mode: `STRICT`. Scout pre-step: no.

Avoid: writing dispute tables; refunding to a number typed by the reader.

Validation focus:
- never more than paid; once per cause;
- debt ordering in the batch.

## Decisions

- Assumption (owner absent 14/12): partial refund = items + their fee share; delivery refunded only with the whole order (the trip happened).
- 09-06's refund half is absorbed here; the shop's money is the first source after release, never the platform's, except on the owner's decision (decision 5).
- 10-03 review idea « Rembourser un paiement arrivé après la suspension » (Trello idea card) is covered by `SHOP_SUSPENDED_PAID`.

## Security Questions (for the STRICT review)

- Can a reader or shop choose the refund amount or the number?
- Can a refund be created twice from the same dispute or operation?

## Test Plan

Unit: amounts table (08-03's R1–R4, caps), debt order. e2e: each cause, held vs released, debt then payout, failure, roles. Web: states.

## Acceptance Traceability

(filled by the implementer)

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert; new tables. Never delete refund rows.
