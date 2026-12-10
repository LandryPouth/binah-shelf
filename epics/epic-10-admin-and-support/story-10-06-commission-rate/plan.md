# Plan — Story 10-06

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` + a migration (`CommissionRateChange`, CHECKs) and its rollback file;
- `apps/api/src/orders/{commission-rate.service,mark-paid,orders.config}.ts` + specs, `apps/api/src/orders/public/index.ts`;
- `apps/api/src/admin/{commission.controller,commission.dto}.ts`, `apps/api/src/admin/admin.module.ts`;
- `.dependency-cruiser.cjs` (allow `admin` → `orders/public`);
- `packages/shared/src/commission.ts` (bounds, step), `packages/shared/src/audit.ts`;
- `apps/api/test/commission-rate.e2e-spec.ts`;
- `apps/web/app/(admin)/admin/settings/page.tsx`, `apps/web/components/admin/settings/*`, `apps/web/components/admin/admin-nav-links.tsx` (one tab), `apps/web/lib/commission.ts`, `apps/web/messages/fr.json` (`commissionRate`, `adminDesk.settings`);
- `apps/web/__tests__/admin-commission.test.tsx`;
- regenerated OpenAPI files.

Search anchors: `COMMISSION_RATE_BPS`, `markPaid`, `commissionRateBps`, `orders.config.ts`, `AuditService.record`.

Execution mode: `STRICT` (the money rate copied on every paid order). Scout pre-step: `no`.

Avoid: changing how `markPaid` converts holds; any ledger or amount (epic 08).

Validation focus:
- `markPaid` reads the rate inside its transaction;
- the bounds hold server-side and in the database;
- the journal line commits with the change;
- admin only.

## Technical Notes

- `currentCommissionRate(tx)` reads the newest row (`ORDER BY createdAt DESC, id DESC LIMIT 1`) in `markPaid`'s transaction. Concurrency comes from the row snapshot: no lock is needed, as a change commits whole or not at all.
- `changeCommissionRate` takes an advisory lock on a constant key, so two admins' changes are ordered and `RATE_UNCHANGED` is exact.

## Decisions

- Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 10): decision 8 confirmed: one rate for every shop, 0–30 % in steps of 0.5 %, reason required, history kept, applies to orders paid after the change.

- **The rate history lives in `orders`**, which copies the rate (rule A2). `admin` only calls `orders/public`: the rate is never written from two places.
- **Append-only rows, no settings table**: the history is the setting, and the journal line repeats it for D1.

## Security Questions (for the STRICT review)

- Who may act: `ADMIN` only.
- Hostile input: `rateBps` (integer, 0–3 000, multiple of 50, CHECK in the database), reason.
- Private data: none.
- Proof: criteria 2–5 as e2e on the real test database, with `markPaid` before and after a change and concurrently.

## Test Plan

- Unit: `currentCommissionRate` default and newest; shared bounds ↔ API.
- e2e `commission-rate.e2e-spec.ts`: default, change then `markPaid`, refusals, concurrency, roles.
- Web: settings view and overlay.
- Browser (`cdt`): 390 px and 1440 px.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | default shown | `apps/api/test/commission-rate.e2e-spec.ts::default rate from env` |
| 2 | change applies to next paid order | `apps/api/test/commission-rate.e2e-spec.ts::next paid order carries the new rate, older keeps its own` |
| 3 | refusals | `apps/api/test/commission-rate.e2e-spec.ts::refuses out of bounds, bad step, short reason, same rate` |
| 4 | concurrency | `apps/api/test/commission-rate.e2e-spec.ts::markPaid during a change carries one whole rate` |
| 5 | non-admin refused | `apps/api/test/commission-rate.e2e-spec.ts::reader and seller get 403` |
| 6 | both widths | `apps/web/__tests__/admin-commission.test.tsx::shows rate and confirms change`; browser check with `cdt` at 390 px and 1440 px (outside verify) |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then the rollback file in one transaction (`psql -1`): it drops `CommissionRateChange` and deletes the migration's `_prisma_migrations` row. `markPaid` falls back to `COMMISSION_RATE_BPS`. Orders keep the rate they were paid with.
