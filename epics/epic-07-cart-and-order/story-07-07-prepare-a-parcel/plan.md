# Plan — Story 07-07

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` + a migration (`OrderItem.pickedAt`, `Order.readyAt`) and its rollback file;
- `apps/api/src/orders/{seller-parcel.controller,seller-parcel.service,seller-parcel.dto}.ts`;
- `packages/shared/src/commission.ts` (+ spec): `commissionXaf(booksXaf, rateBps)`;
- `apps/api/test/seller-parcel.e2e-spec.ts`;
- `apps/web/app/(seller)/seller/orders/[ref]/page.tsx`, `apps/web/components/seller/parcel/*`;
- `apps/web/__tests__/seller-parcel.test.tsx`, `apps/web/messages/fr.json` (`parcel`);
- regenerated OpenAPI files.

Search anchors: 07-06's seller routes and `transition`, `sellerRef` on `Listing` (« Votre référence », never shown to a reader), `formatXaf`.

Execution mode: `STANDARD` (a small migration and one transition, on 07-06's guarded routes). Scout pre-step: `no`.

Avoid: epic 09's statuses and the code; any ledger write.

Validation focus: the shop sees its own parcel only; ready only when every item is picked; the commission figure from the order's copied rate.

## Decisions

- **The checklist is saved per item**, not kept in the browser: a seller switching from the counter's computer to their phone keeps their progress.
- **« Pour vous, après la remise » is a display**, computed from the order's snapshot and rate; the ledger and payout are epic 08's (rule A5).
- **The buyer's phone is shown masked, dialled in full**, as on the board: the shop needs to call, and the masked text limits shoulder-reading at the counter.

## Test Plan

- TDD: commission spec (rounding), e2e for ownership, picking, ready.
- Web Vitest: checklist progress, ready enabled at all picked, money block, masked phone.
- Browser: `cdt` as an existing seller test account, at 390 and 1440 px.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | ready after all picked | `apps/api/test/seller-parcel.e2e-spec.ts::ready refused until every item is picked, then once` |
| 2 | other shop, reader, wrong status | `apps/api/test/seller-parcel.e2e-spec.ts::another shop or a reader; not accepted` |
| 3 | money block | `packages/shared/src/commission.spec.ts`; `apps/web/__tests__/seller-parcel.test.tsx::money block` |
| 4 | buyer block | `apps/api/test/seller-parcel.e2e-spec.ts::nth order at this shop`; `apps/web/__tests__/seller-parcel.test.tsx::masked phone, full tel link` |
| 5 | boards | `cdt` at 390 and 1440 px |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then the rollback file (`psql -1`): drops `pickedAt` and `readyAt`, deletes its `_prisma_migrations` row. Orders already `READY_FOR_HANDOVER` keep their status.
