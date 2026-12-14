# Plan — Story 09-04

## Implementation Context

Likely files: `apps/api/src/disputes/{disputes.module,disputes.service,dispute-window,disputes.controller,seller-disputes.controller,disputes.dto}.ts` (+ specs), `disputes/public/index.ts`, a migration (`Dispute`, `DisputeMessage`), `orders/public` (an order's parties, status, `handedOverAt`, `readyAt`), `listings/public` (photo uploads), `notifications/public`, `.dependency-cruiser.cjs` (`disputes-boundaries`, `disputes-public-only`), `disputes-writes.spec.ts`, `PER_USER_LIMITS` (`perUserDispute`), `apps/api/test/disputes.e2e-spec.ts`; web: the order page and parcel page blocks, `components/disputes/*`, fr/en keys; OpenAPI regenerated.

Execution mode: `STRICT` (another party's order, personal photos, a new module). Scout: no.

Avoid: `orders` internals (only `orders/public`), money tables, the transitions.

## Decisions

- The window is computed by the server from `handedOverAt` / `readyAt` (`dispute-window.ts`), never sent by the web.
- The thread is a record, not a chat (owner, 12/12): no live updates, no typing indicator; WhatsApp stays the conversation.
- Reasons, proofs, window, the shop's « Rembourser » and the guards changed on 14/12/2026 (epic 08 decision 12; `docs/plans/payment-mmgate.md` §10): the reasons table lives once in `packages/shared/src/dispute-reasons.ts`; `outcome` / `refundItemIds` are the interface 08-07 reads through `disputes/public` (`outcomeOf(orderId)`), so `disputes` never calls `payments`.
- Assumption (owner absent 14/12): window 24 h after handover, aligned on the escrow release (was 48 h, 13/12 assumption). To confirm with the owner.

## Security Questions (for the STRICT review)

- Can a party read another order's dispute or photos (photo URLs signed and scoped)?
- Can the guard be bypassed through the photo captions or the reason `OTHER`?
- Does any notification carry the text or a photo URL?

## Test Plan

Unit (window, transitions), e2e (parties, window, guard, escalate timing, idempotence), web tests, browser 390/1440 fr/en.

## Acceptance Traceability

(filled by the implementer)

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert; the module and its tables are new (a `.down.sql` drops them).
