# Plan — Story 09-03

## Implementation Context

Likely files: `apps/api/src/orders/handover-code.ts` (generation, lock escalation), `reader-orders.service.ts` + controller (renew), a migration (`handoverCodeRenewals`, `handoverLocks` on `Order`), `apps/api/src/admin/order-handover.controller.ts` (`@Roles('ADMIN')`, through `orders/public` `confirmHandoverByAdmin`), `packages/shared` `AUDIT_KINDS`, web: the reader's code block, the shop's entry, `apps/web/app/[locale]/(admin)/admin/orders/[ref]/page.tsx`, fr/en keys; `apps/api/test/order-handover-recovery.e2e-spec.ts`.

Execution mode: `STRICT`. Scout: no (09-01 did it).

Avoid: money; 09-01's derivation (only the generation changes).

## Decisions

- Lock state lives on the order (counts per generation), read and written under the order's row lock.
- The admin route lives in `admin` and calls `orders/public`, keeping `admin-no-catalog-listings` and the orders' write ownership.

## Security Questions (for the STRICT review)

- Can a shop trigger a renewal or read the new code? Can renewals reset the attempt limit into unlimited guessing (3 renewals × 3 locks × 5 tries = 45 tries max per order)?
- Is the owner's confirmation journaled with the reason in the same transaction?

## Test Plan

Unit (lock escalation, renew limit), e2e (renew, block, admin confirmation, roles), web tests, browser at 390/1440 in fr/en.

## Acceptance Traceability

(filled by the implementer)

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert; the new columns are nullable with defaults.
