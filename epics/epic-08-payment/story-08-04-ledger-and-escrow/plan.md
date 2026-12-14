# Plan — Story 08-04

## Implementation Context

Likely files:
- migration: `LedgerEntry`, `EscrowRelease`, enums (+ `.down.sql`); a DB trigger or revoked grant refusing UPDATE/DELETE on `LedgerEntry` if the project's migrations allow it;
- `apps/api/src/ledger/{ledger.module,ledger.service,accounts}.ts`, `ledger/public/index.ts` (+ specs, `ledger-writes.spec.ts`);
- `apps/api/src/payments/{escrow-release.service,payment-poller.service}.ts` (+ specs);
- `.dependency-cruiser.cjs` (`ledger-only-from-payments`), `cron-lock-coverage.spec.ts`, `AUDIT_KINDS`;
- `apps/api/test/escrow.e2e-spec.ts`; web order/parcel money line, fr/en.

Search anchors: `markPaid`, `handedOverAt`, `SOLD_STATUSES`, `CronLock`, `sellerPayoutXaf`, `disputes/public`.

Execution mode: `STRICT`. Scout pre-step: yes (every reader of `commissionRateBps`, `sellerPayoutXaf`, `handedOverAt`).

Avoid: editing any balance; reading `disputes` internals; payouts.

Validation focus:
- balanced entries only, append-only table;
- release exactly once, 24 h after the code, never during a dispute, never without handover.

## Decisions

- A ledger module apart from `payments` so rule A5 has one door (`post`).
- Release by a job, not at the code: the 24 h is a promise to the reader; the trust option (08-08) changes only the delay.

## Security Questions (for the STRICT review)

- Can any code path write a ledger line outside `ledger.post`, or edit one?
- Can a release run twice, or during an open dispute?

## Test Plan

Unit: balanced posts, account sums, release eligibility. e2e: pay → hand over → 24 h → release; freeze; 14-day alert; concurrency. Web: money line.

## Acceptance Traceability

(filled by the implementer)

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert; new tables only. Never delete ledger rows in production: a revert leaves them readable.
