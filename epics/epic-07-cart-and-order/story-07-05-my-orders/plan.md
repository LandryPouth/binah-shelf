# Plan — Story 07-05

## Implementation Context

Likely files:
- `apps/api/src/orders/{reader-orders.controller,reader-orders.service,order-expiry.service}.ts`, using 07-01's `order-transitions.ts`;
- `packages/shared/src/orders.ts` (07-01's status labels; this story adds the tabs' grouping);
- `apps/api/test/reader-orders.e2e-spec.ts`;
- `apps/web/app/(reader)/orders/page.tsx`, `apps/web/app/(reader)/orders/[ref]/page.tsx`, `apps/web/components/orders/*`, `apps/web/lib/orders.ts`;
- `apps/web/components/shell/reader-shell.tsx` (« Mes commandes » link), `apps/web/lib/navigation.ts`;
- `apps/web/__tests__/orders.test.tsx`, `apps/web/messages/fr.json` (`orders`);
- regenerated OpenAPI files.

Search anchors: `StockHolds.release`, `stock-hold-sweep.service.ts` (`@Cron`, job name constant), `stock-history-cursor.ts` (a cursor page), `t("read.orders")` in `reader-shell.tsx`.

Execution mode: `STANDARD` (no migration; the transitions are new rules but on 07-01's tables). Scout pre-step: `no`.

Avoid: `apps/web/app/(seller)/**` and the seller routes (story 07-06 runs in parallel); epic 09's statuses.

Validation focus: expiry and cancel are conditional and idempotent; ownership; the holds released through `inventory/public` only.

## Technical Notes

- Every status change goes through 07-01's `transition(tx, order, to, actorId?, now)` (`orders/order-transitions.ts`): a conditional update and its history row. Story 07-06 uses the same function in parallel, so neither story edits the transitions table.

## Decisions

- **Expiry on read plus a sweep**, the pattern of 05-02: correctness never waits for a job.
- **Cancel releases holds explicitly** rather than waiting for their expiry, so the copies are back at once.
- **« Remettre dans le panier » goes through `cart/public`**: one-shop rule and availability are the cart's rules, written once.

- **Owner's decision of 07/12/2026** (question 4): the cart is emptied at order creation (07-01), so an expired or cancelled order offers « Remettre dans le panier ».

## Test Plan

- TDD: e2e for ownership, expiry on read and by sweep (moved clock), cancel, back-to-cart.
- Web Vitest: tabs and counts, order page states (pending with cancel, expired with back-to-cart), empty state.
- Browser: `cdt` at 390 and 1440 px with an existing test account.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | own orders only | `apps/api/test/reader-orders.e2e-spec.ts::reader sees only their orders` |
| 2 | expiry on read and by sweep | `apps/api/test/reader-orders.e2e-spec.ts::expires on read; expires by sweep` |
| 3 | cancel | `apps/api/test/reader-orders.e2e-spec.ts::cancel releases holds once; paid not cancellable` |
| 4 | back to cart | `apps/api/test/reader-orders.e2e-spec.ts::back to cart keeps what is available` |
| 5 | pages and tabs | `apps/api/test/reader-orders.e2e-spec.ts::cursor pages`; `apps/web/__tests__/orders.test.tsx::tabs and counts` |
| 6 | boards | `apps/web/__tests__/orders.test.tsx::list and order page`; `cdt` at 390 and 1440 px |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge. No migration. Orders expired or cancelled by this story stay in those states (they are true).
