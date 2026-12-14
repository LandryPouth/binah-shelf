# Plan — Story 08-10

## Implementation Context

Likely files:
- `apps/api/src/payments/statements.service.ts`, `seller-statements.controller.ts` (+ specs);
- web `app/[locale]/(seller)/seller/statements/*`, nav entry, fr/en;
- `apps/api/test/statements.e2e-spec.ts`.

Search anchors: `ledger/public`, `ownApprovedOrSuspendedShop`, `order-cursor`.

Execution mode: `STANDARD`. Scout pre-step: no.

Avoid: any write.

Validation focus:
- figures equal the ledger sums;
- shop scoping.

## Decisions

- Read-only on the ledger: no stored balance (rule A5).

## Test Plan

e2e: figures, debt line, roles. Web: states. Browser: 390/1440 fr/en.

## Acceptance Traceability

(filled by the implementer)

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert; no migration.
