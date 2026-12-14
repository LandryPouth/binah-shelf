# Plan — Story 17-01

## Implementation Context

Likely files:
- migration (`ReturnRequest`, `ReturnCodeAttempt`, `Refund.status AWAITING_RETURN`, `StockReason.RETURN`);
- `apps/api/src/returns/*` (+ specs), `returns/public`; `disputes/public` (the shop's « Je reprends le livre »), `payments/public` (refund on reception), `inventory/public` (movement);
- `.dependency-cruiser.cjs` (`returns-boundaries`); `apps/api/test/returns.e2e-spec.ts`; web order page and parcel page blocks, fr/en.

Search anchors: `handover-code`, `HandoverCodeAttempt`, `StockMovementType`, `Refund`, `REFUND_ITEMS`.

Execution mode: `STRICT`. Scout pre-step: yes (09-01's code module, 08-07's refund states, inventory movements).

Avoid: changing 09-01's handover code; refunding before reception when the shop asked for the book.

Validation focus:
- the refund leaves only after reception (or the deadline on a shop-fault reason);
- the return code never reaches the shop.

## Decisions

- A return code mirrors 09-01's handover code: the same proof, in the other direction.
- Shop-fault reasons are refunded even without the book after 5 days: the reader is not punished for the shop's error (owner principle: both sides protected).

## Security Questions (for the STRICT review)

- Can the shop see or guess the return code?
- Can a refund be released twice (dispute + return)?

## Test Plan

Unit: code derivation (generation), deadline. e2e: dispute → return → reception → refund; expiry; roles. Browser 390/1440 fr/en.

## Acceptance Traceability

(filled by the implementer)

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert; new tables and enum values.
