# Plan — Story 09-01

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` + a migration (`HANDED_OVER`, `handedOverAt`, `handedOverBy`, `handoverCodeGeneration`, `HandoverCodeAttempt`);
- `apps/api/src/orders/handover-code.ts` (+ spec): `handoverCode(orderId, generation)`, `checkHandoverCode(...)` (constant time);
- `apps/api/src/orders/handover.config.ts` (+ spec): `HANDOVER_CODE_SECRET`, refused when missing in production;
- `apps/api/src/orders/seller-parcel.service.ts`, `seller-orders.controller.ts`: `POST …/handover`;
- `apps/api/src/orders/order-transitions.ts` (+ spec), `order-tabs.ts` (« Remis »), `reader-orders.service.ts` (`handoverCode`);
- `apps/api/src/common/throttler/per-user-limits.ts` (`perUserHandover`);
- `apps/api/test/order-handover.e2e-spec.ts` (new);
- web: 07-05's order page and 07-07's parcel page under `apps/web/app/[locale]/…`, `components/orders/handover-code.tsx`, `components/seller/handover-entry.tsx`; `apps/web/messages/{fr,en}.json` (`handover.*`, FAQ keys);
- regenerated OpenAPI files.

Search anchors: `READY_FOR_HANDOVER`, `order-transitions`, `contactOpen`, `ownApprovedShop`, `payment.config`, `PER_USER_LIMITS`.

Execution mode: `STRICT`. Scout pre-step: yes (every reader/writer of `Order.status`).

Avoid: `cart`, `inventory`, any money code; 11-08's contact rule.

## Technical Notes

- Derived code: no secret per order is stored, so no table holds codes to leak; the server secret is the only secret. Rotating `HANDOVER_CODE_SECRET` changes every live code: the deployment guide (epic 13) says so.
- 4 digits = 10 000 values; 5 tries per 15 minutes per order caps guessing at ~0.05 % per window; 09-03 adds a longer lock after repeated windows.
- The attempt count is read and written in the same transaction as the check (`SELECT … FOR UPDATE` on the order) so parallel guesses cannot exceed the limit.

## Decisions

- Code derived by HMAC rather than stored hashed: the reader must see it again (dossier §8.2 « visible au client »), which a hash forbids; an encrypted column would add a key anyway.
- Only the shop enters the code (no courier accounts: the shop delivers itself, 07-08).

## Security Questions (for the STRICT review)

- Can any route other than the buyer's order read return the code? (seller, admin, list endpoints, OpenAPI examples, logs, Sentry)
- Can parallel requests exceed 5 tries?
- Is the comparison constant time, and the code never logged?

## Test Plan

- Unit: `handover-code.spec.ts` (derivation, leading zeros, generation change), `handover.config.spec.ts`, `order-transitions.spec.ts`.
- e2e: `order-handover.e2e-spec.ts`: visibility by status and role, right/wrong code, lock, idempotence, other shop, both modes.
- Web: `handover-code.test.tsx`, `handover-entry.test.tsx`.
- Browser: 390 px and 1440 px, `/fr` and `/en`, via `binah-heavy binah-serve` and `cdt`.

## Acceptance Traceability

(filled by the implementer, one line per criterion)

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert the commits; the migration adds an enum value and nullable columns (a `.down.sql` removes them when no order is `HANDED_OVER`).
