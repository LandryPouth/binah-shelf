# Plan — Story 08-06

## Implementation Context

Likely files:
- migration `Payout` (+ `.down.sql`); the `PAYOUT_IN_FLIGHT` account exists since 08-04;
- `apps/api/src/payments/{payout-batch.service,payout-sender.service,payouts.controller}.ts` (+ specs);
- `notifications` template `PAYOUT_SENT` fr/en; `AUDIT_KINDS`; `cron-lock-coverage.spec.ts`;
- `apps/api/test/payouts.e2e-spec.ts`.

Search anchors: `disburse`, `modem_liquidity`, `capaciteMaxUneOperation`, `CronLock`, `ledger.post`.

Execution mode: `STRICT`. Scout pre-step: no.

Avoid: any payout route taking an amount or number from a request body.

Validation focus:
- operation row before each call; no resend of an unknown;
- reversal on failure keeps the ledger balanced.

## Decisions

- One payout per day per shop (decision 6): fewer fees, fewer 311s.
- Debts netted by the balance itself (decision 5), no separate debt table.
- 09-06's payout half is absorbed here.

## Security Questions (for the STRICT review)

- Can a payout be triggered with a chosen amount or number by anyone?
- Can an unknown operation be resent and pay twice?

## Test Plan

Unit: splitting, batch selection, error routing. e2e: batch, min, 311 split, 305/307 hold, failure reversal, debt netting, concurrency, roles.

## Acceptance Traceability

(filled by the implementer)

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert; stop the batch first (`PAYOUT_BATCH_ENABLED=false`); never delete payout rows.
