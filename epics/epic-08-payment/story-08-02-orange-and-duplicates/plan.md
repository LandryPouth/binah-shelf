# Plan — Story 08-02

## Implementation Context

Likely files:
- `apps/api/src/payments/{payments.service,payments.dto}.ts`, `provider/{normalise,mmgate.provider,simulated.provider}.ts` (+ specs);
- migration: `PaymentIntent.duplicateBlockedUntil`, `ProviderOperation.ussd` (JSON without secrets);
- `apps/api/test/payments-orange.e2e-spec.ts`;
- web `components/payments/{orange-steps,duplicate-wait}.tsx`, fr/en keys.

Search anchors: `collect`, `duplicate`, `requiresConfirmDuplicate`, `TEL_URI`, `CLIENT_VALIDATION_SEC`.

Execution mode: `STRICT`. Scout pre-step: no.

Avoid: the polling schedule of 08-01 (reuse it); any money booking.

Validation focus:
- a confirmation is the only path to the duplicate header, and never before 5 min;
- `TEL_URI` validated before it reaches the page.

## Decisions

- 5-minute block (owner decision 10) rather than MMGate's ~10-minute window: after 5 minutes the reader may confirm, and MMGate still needs the header.
- « Relancer » is a new operation on the same intent, so G2's « never two open collections » becomes « never two without the reader asking »; a double success is refunded (08-07).

## Security Questions (for the STRICT review)

- Can the duplicate header be sent without the reader's explicit confirmation, or before the block ends?
- Is `TEL_URI` an injection path (javascript:, other schemes) into the page?

## Test Plan

Unit: `normalise` Orange and 600 bodies. e2e: consent, Orange success and timeout, Relancer, duplicate block and confirmation. Web: countdown, overlay. Browser: 390/1440 fr/en.

## Acceptance Traceability

(filled by the implementer)

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert; two nullable columns (`.down.sql`).
