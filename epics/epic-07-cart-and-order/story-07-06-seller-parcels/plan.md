# Plan — Story 07-06

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` + a migration (`paidAt`, `acceptBy`, `acceptedAt`, `commissionRateBps`) and its rollback file;
- `apps/api/src/orders/{mark-paid,seller-orders.controller,seller-orders.service,seller-orders.dto,orders.config}.ts`, `apps/api/src/orders/public/index.ts` (`markPaid`), `apps/api/src/orders/scripts/mark-paid.ts` (+ spec), `apps/api/package.json` (`order:mark-paid`);
- `apps/api/test/seller-orders.e2e-spec.ts`, `apps/api/test/mark-paid.e2e-spec.ts`;
- `apps/web/app/(seller)/seller/orders/page.tsx`, `apps/web/components/seller/parcels/*`, `apps/web/lib/seller-orders.ts`;
- `apps/web/components/shell/seller-navigation.tsx` (`PARCELS_TO_PREPARE` removed);
- `apps/web/__tests__/seller-parcels.test.tsx`, `apps/web/messages/fr.json` (`parcels`);
- regenerated OpenAPI files.

Search anchors: `StockHolds.convertToSale`, `inventory/scripts/stock-hold.ts` (production guard), `stock-holds.config.ts` (an env value refused at start when invalid), `ownApprovedShop`, `requireRole`, `PARCELS_TO_PREPARE`, 07-01's `transition`.

Execution mode: `STRICT` (stock converted to sales, an interface for payments, buyer data shown to a seller, migration). Scout pre-step: `no`.

Avoid: `apps/web/app/(reader)/orders/**` (story 07-05 runs in parallel); any HTTP route that marks an order paid.

Validation focus: `markPaid` idempotent and all-or-nothing; the shop sees only its paid orders; minimal buyer data in the list.

## Technical Notes

- `markPaid` locks the order row (`FOR UPDATE`) first, then calls `convertToSale` per hold. Each call runs in the caller's transaction, through an additive `convertToSaleIn(tx, …)` like 07-01's `reserveIn`.
- `ORDER_ACCEPT_HOURS` (1–48) and `COMMISSION_RATE_BPS` (0–10 000) are read once and refused at start when invalid, as `STOCK_HOLD_MINUTES` is. The admin setting of the rate is epic 10 (rule A1 « réglable dans l'admin »).

## Decisions

- **`markPaid` lives in `orders/public`, called by a dev script now and by epic 08's verified webhook later**: the order side of a payment is written once and tested here. No HTTP route can reach it (rule A4).
- **The commission rate is copied at payment** (rule A2), as a rate on the order. The amounts and ledger entries are epic 08's.
- **The seller sees from `PAID` on**: preparing an unpaid order is work that may be lost (§3.4, A6). *(décidé par le propriétaire le 07/12/2026)*

- **« réponse sous 2 h » is a countdown only** *(owner, 07/12/2026, question 9)*: no job cancels or refunds an order past `acceptBy` until refunds exist.

- **No CHECK ties the payment facts to the status** (implementation, 12/12): a CHECK « PAID ⇒ `paidAt`, `acceptBy`, rate » would refuse every order a test writes straight as `PAID` (story 07-05's `reader-orders.e2e-spec.ts` does, in parallel, on the shared test databases). Only the rate's range is checked (`Order_commissionRateBps_range`); `markPaid` is the one writer of the facts. The seller's row carries `acceptBy: null` for such an order (no countdown).
- **`markPaid` is `OrderPayments.markPaid(orderId, now)`**, an injectable exported by `orders/public` (it needs the database and `StockHolds`); `OrdersModule` exports it for epic 08. The dev script builds its own instance, refused under `NODE_ENV=production` before anything is read. A hold that cannot be sold throws inside the transaction, so the sales already made in it roll back with the rest (« nothing changes »).
- **Lock order**: `markPaid` and « Accepter » lock the order row first (`FOR UPDATE`), then the copies (`convertToSaleIn` → `lockCopies`). The checkout locks copies and creates the order (no order lock to cross). Story 07-05's cancel and expiry should lock the order first too (Edge Cases): checked at its merge.
- **« À préparer » is sorted by `acceptedAt`** (the earliest accepted first): the order keeps its handover as labels (« Demain », « Samedi 12 déc. · 9 h – 12 h »), not a date to sort by. A sort by the handover's date waits for a structured date (07-07 or epic 09).
- **A lane lists at most 100 orders** (`SELLER_LANE_MAX`); its count is always the full one.
- **The « Colis » count is `toAccept + toPrepare`, read by the seller layout on the server** (`readParcelCount`), so the first paint is right; « Accepter » refreshes the page (`router.refresh`), which reads it again. The layout became async: `__tests__/role-gate.test.tsx` awaits it and checks the count it passes. Its label now reads « 3 commandes à traiter » (it counts both lanes).
- **« Préparer » links to `/seller/orders/{ref}`**, the parcel's page of story 07-07 (next in this epic): a 404 until 07-07 lands.
- **The buyer in the list**: `recipientName` of the snapshot (« Joël T. »), the account's name for an order of 07-01 without one; the district only for a delivery (a pickup has none of the buyer's).
- **The kraft of the parcel box** (#C9A27A, board Vendeur-colis) is a new illustration token, `--color-illustration-kraft`.

## Security Questions (for the STRICT review)

- Who may act: the owner of the order's approved shop; `markPaid` only from code (script, later the webhook).
- Hostile input: `ref` (format checked), no body on accept.
- Private data: buyer first name, initial and district only in the list; never another shop's orders; nothing personal in logs.
- Proof: criteria 1–6 as e2e on the real test database, two shops.

## Test Plan

- TDD: e2e for `markPaid` (twice, expired hold, parallel with a cancel), seller list and accept (two shops, a reader), script guard.
- Web Vitest: lanes, due text, accept, the navigation count.
- Browser: `cdt` as an existing seller test account after `order:mark-paid`, at 390 and 1440 px.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | markPaid once | `apps/api/test/mark-paid.e2e-spec.ts::twice: one sale per hold, one history row` |
| 2 | expired hold | `apps/api/test/mark-paid.e2e-spec.ts::expired hold: nothing changes` |
| 3 | script guard | `apps/api/src/orders/scripts/mark-paid.spec.ts::refused in production: nothing is read nor paid` |
| 4 | lanes, paid only | `apps/api/test/seller-orders.e2e-spec.ts::paid and accepted only, in lanes` |
| 5 | other shop, reader | `apps/api/test/seller-orders.e2e-spec.ts::another shop or a reader never sees or accepts` |
| 6 | accept once | `apps/api/test/seller-orders.e2e-spec.ts::accept is idempotent with a history row` |
| 7 | count | `apps/web/__tests__/seller-parcels.test.tsx::Colis count: 1 to accept and 2 to prepare read 3, in the top bar and the tab bar` |
| 8 | boards | `apps/web/__tests__/seller-parcels.test.tsx::lanes from the boards: the sentence, « À accepter · réponse sous 2 h », « À préparer », the urgent first`; `cdt` at 390 and 1440 px, fr and en (browser check, outside verify) |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then the rollback file (`psql -1`): drops the four columns and deletes the migration's `_prisma_migrations` row. Orders already `PAID` or `ACCEPTED` keep their status but lose their payment dates and rate: say so before running it on a shared database. Stock sales already made stay (they are movements).
