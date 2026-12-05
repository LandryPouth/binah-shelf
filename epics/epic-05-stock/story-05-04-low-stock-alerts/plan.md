# Plan — Story 05-04

## Implementation Context

Likely files:
- API: `apps/api/src/inventory/{stock-state,stock-summary.controller,stock-summary.service,stock-threshold.dto}.ts`; 04-06's list (`listings`) gains `stockState` and `lowStockThreshold`, read through `inventory/public` `stockState(row)` (one definition);
- `apps/api/prisma/schema.prisma`, migration `<timestamp>_low_stock_threshold` and its rollback file;
- `packages/shared/src/stock.ts` (`STOCK_STATES`, threshold bounds);
- web: 04-06's chips and row note (`apps/web/components/seller/`), `stock-correction*.tsx` (the threshold field), `apps/web/app/(seller)/seller/page.tsx` + a small `apps/web/components/seller/stock-today.tsx`, `fr.json` (`stockAlerts`);
- tests: `apps/api/test/stock-alerts.e2e-spec.ts`, `apps/web/__tests__/stock-alerts.test.tsx`.

Search anchors: 04-06's chip component, `TIME_ZONE` and `getMyStorefront` in `/seller/page.tsx`, `reservedQuantity`.

Execution mode: `STANDARD` (one small migration, seller-owned rows, read rules). Scout pre-step: `no`.

Avoid: 05-03's history files; 05-05's shelf view; the seam.

Validation focus: one definition of each state shared by the summary and the list; ownership; drafts and withdrawn never counted as low or sold out.

## Technical Notes

- The summary is one `SELECT count(*) FILTER (WHERE …)` over the shop's listings, with the conditions from `stock-state.ts` as SQL fragments next to their TypeScript twin, held equal by a spec over a table of cases.
- The storefront reads the summary with the visitor's cookies (RULES.md: seller pages fetch `@Roles` routes).
- French plural through ICU in `fr.json`.

## Decisions

- Décidé par l'humain le 05/12: default 1, per book 0–99, 0 = no alert; in-app only (chip, row note, storefront line).
- « Stock bas » is judged on available stock (on hand minus held), so a last copy held by a payment warns the seller. « Épuisé » is judged on hand, matching the board's « 0 ».
- A threshold change is not a movement: movements record stock, not settings.

## Test Plan

- TDD e2e for criteria 1–3 and 6 (API side); Vitest for chips, note and the storefront line; `cdt` at 390 px and 1440 px for 4 and 5.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | summary | `apps/api/test/stock-alerts.e2e-spec.ts::low, sold out and reserved counts` |
| 2 | threshold rule | `apps/api/src/inventory/stock-state.spec.ts::threshold zero never warns, five warns at four` |
| 3 | validation and access | `apps/api/test/stock-alerts.e2e-spec.ts::threshold bounds, other shops 404, roles`; `apps/api/src/roles-coverage.spec.ts` |
| 4 | chips and notes | `apps/web/__tests__/stock-alerts.test.tsx::chips filter and match the summary`; `cdt` |
| 5 | storefront line | `apps/web/__tests__/stock-alerts.test.tsx::the today line and its plural`; `cdt` |
| 6 | threshold in the panel | `apps/api/test/stock-alerts.e2e-spec.ts::a threshold change writes no movement`; `cdt` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge and run `prisma/rollbacks/<timestamp>_low_stock_threshold.down.sql`: thresholds go; stock is untouched.
