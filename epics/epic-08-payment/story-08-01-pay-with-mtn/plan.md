# Plan — Story 08-01

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` + migration (`PaymentIntent`, `ProviderOperation`, enums) and its `.down.sql`;
- `apps/api/src/payments/{payments.module,payments.service,payments.controller,payments.dto,payment-poller.service}.ts` (+ specs);
- `apps/api/src/payments/provider/{payment-provider,normalise,mmgate.provider,simulated.provider,provider.config}.ts` (+ `normalise.spec.ts` table);
- `apps/api/src/payments/public/index.ts`; `.dependency-cruiser.cjs` (`payments-boundaries`, `payments-public-only`);
- `apps/api/src/orders/public/index.ts` (expose `markPaid` for `payments`), `apps/api/src/orders/scripts/*` (dev script refused in production);
- `apps/api/src/common/throttler/per-user-limits.ts` (`perUserPayment`), `cron-lock-coverage.spec.ts`, `packages/shared/src/audit.ts`;
- `apps/api/test/payments.e2e-spec.ts`;
- web: `apps/web/app/[locale]/(reader)/orders/[ref]/pay/*`, `components/payments/*`, `messages/{fr,en}.json` (`payment.*`); OpenAPI regenerated.

Search anchors: `markPaid`, `OrderPayments`, `payment.config`, `CronLock`, `PER_USER_LIMITS`, `AUDIT_KINDS`, `PENDING_PAYMENT`.

Execution mode: `STRICT`. Scout pre-step: yes (every reader/writer of `Order.status` and `markPaid`; checkout 07-04; order page 07-05).

Avoid: changing `markPaid`'s contract or transitions; any ledger entry (08-04); Orange UI (08-02).

Validation focus:
- the operation row exists before any HTTP call, and no second collection for an open/unknown intent;
- only the job (server) confirms; no route lets a browser mark paid;
- token never logged; production refuses the simulated provider.

## Technical Notes

- `nextPollAt` with backoff lives on the row; the job selects due rows `FOR UPDATE SKIP LOCKED`, so a crash loses nothing.
- The simulated provider keeps its scripted state in memory keyed by IDOPER; e2e tests advance it through a test-only hook, never over HTTP in production builds.

## Decisions

- Polling, not webhooks: MMGate has none (study §4.3). Rule A4's « verified callback » is read as « a server-side read of the provider's state ».
- `UNKNOWN` is never resent automatically: a resend could charge twice; resolution is by IDOPER or by the owner (08-09).

## Security Questions (for the STRICT review)

- Can a client mark an order paid, or reach `markPaid`, by any route?
- Can a replay or double tap send two collections?
- Is the token absent from logs, Sentry, errors and OpenAPI?
- Can a reader pay (or see the state of) another reader's order?

## Test Plan

- Unit: `normalise.spec.ts` (every documented and probed body), backoff schedule, provider config refusal.
- e2e: `payments.e2e-spec.ts` with the simulated provider (success, refusal, timeout, late 400, replay, roles).
- Web: payment screen states. Browser: 390/1440 fr/en.

## Acceptance Traceability

(filled by the implementer)

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert; the migration only adds tables and enums (`.down.sql` drops them). `order:mark-paid` still works in dev.
