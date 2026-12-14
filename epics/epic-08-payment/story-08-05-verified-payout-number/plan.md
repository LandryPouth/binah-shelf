# Plan — Story 08-05

## Implementation Context

Likely files:
- migration `PayoutNumber` (+ `.down.sql`);
- `apps/api/src/payments/{payout-number.service,payout-number.controller}.ts` (+ specs), `provider/{mmgate-identity,mask}.ts` (+ `mask.spec.ts`);
- `phone-verification/public` (code send/check reuse), `notifications/public`;
- admin « À traiter » row; `apps/api/test/payout-number.e2e-spec.ts`; web seller settings, fr/en.

Search anchors: `PhoneCodeSender`, `phone-verification`, `INSERIDENTITE`, `VERIFIDENTITE`, `ownApprovedShop`.

Execution mode: `STRICT`. Scout pre-step: no.

Avoid: logging any v1 URL; sending payouts.

Validation focus:
- password never logged or returned;
- 72 h delay enforced server-side by `activeFrom`.

## Decisions

- v1 identity accepted by the owner (decision 7) with a dedicated server user; switch to a v2 route when MMGate offers one.
- Name comparison is a help, not a gate: the shop's explicit « Oui » plus the owner's decision on a mismatch.

## Security Questions (for the STRICT review)

- Can the v1 password leak through logs, Sentry, errors or tests' snapshots?
- Can a session thief redirect payouts instantly (72 h delay, notice to the old number)?

## Test Plan

Unit: masking, operator from prefix, activeFrom. e2e: set, mismatch, change and cancel, roles. Web: settings flow. Browser: 390/1440 fr/en.

## Acceptance Traceability

(filled by the implementer)

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert; new table only.
