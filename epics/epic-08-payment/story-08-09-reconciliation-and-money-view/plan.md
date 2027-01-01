# Plan — Story 08-09

## Implementation Context

Likely files:
- migration `ReconciliationRun` (+ `.down.sql`); the `OWNER_WITHDRAWN` account and the `OWNER_WITHDRAWAL` origin exist since 08-04;
- `apps/api/src/payments/{reconciliation.service,review-queue.service,money.controller}.ts` (+ specs);
- admin tab `app/[locale]/(admin)/admin/money/*`, fr/en; `apps/api/test/reconciliation.e2e-spec.ts`.

Search anchors: `balance`, `REQUIRES_REVIEW`, `UNKNOWN`, `SUSPENSE`, `AUDIT_KINDS`.

Execution mode: `STRICT`. Scout pre-step: no.

Avoid: editing balances; sending money from this tab except « Relancer » (08-06).

Validation focus:
- the drift formula against the epic's invariant;
- owner actions balanced and journaled.

## Decisions

- Fees booked by hand from the dashboard: MMGate exposes no fee per operation in the API (study §1).

## Security Questions (for the STRICT review)

- Admin only; every owner action journaled with before/after;
- no route lets the owner type an amount that leaves our MMGate balance.

## Test Plan

Unit: drift computation. e2e: run match, drift alert, review resolution, withdrawal entry, concurrency, roles. Browser: 390/1440 fr/en.

## Acceptance Traceability

(filled by the implementer)

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert; new table.
