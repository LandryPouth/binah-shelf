# Tasks — Story 08-12

## Status: in-progress

## Pre-Implementation

- [x] 08-03 landed; read spec.md, plan.md, 08-03's « Numbers »
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

Tests first in each step.

- [x] 1. Migration, its test on a scratch database (CHECKs, rollback), `schema.prisma`, `pricing-writes.spec.ts` (only `pricing` writes the table, and never updates nor deletes)
- [x] 2. `test/pricing-settings.e2e-spec.ts` (AC 1 to 6, 8); then `Pricing.current` on the table, the change under its lock, the two admin routes, `GET /v1/pricing`; journal kind (API and shared), error codes, `roles-coverage.spec.ts`, dependency-cruiser; `heavy pnpm run generate:api`
- [x] 3. Web, guichet: percent ↔ basis points (unit), tab, page, form in two steps, stale form, journal in percent
- [x] 4. Web, sellers: the three texts, their three variants
- [x] 5. Docs: `docs/product/business-rules.md` A1 and A3 (where the rates are set), `.env.example` and `docs/deployment.md` (« valeur par défaut tant qu’aucun réglage n’est enregistré »)

Targeted runs: `cd apps/api && pnpm exec vitest run src/pricing`; one e2e file at a time through `binah-heavy`; `cd apps/web && pnpm exec vitest run __tests__/admin-pricing.test.tsx`.

## Validation

- [ ] Commands green via `heavy` (one verify at close); browser 390/1440 fr/en through `binah-heavy binah-serve` and `cdt`: every line of « Screens »

## Human to-do

- [ ] (before: deploy) After the real-money tests, set « Frais du prestataire de paiement » in « Réglages »: the dearer collection fee plus the dearer payout fee, read in MMGate's dashboard.

## Result

The owner sets the commission, the provider's fee and the reader's share in « Guichet · Réglages » (`/admin/settings`). `PricingSetting` is append-only (migration `20261231210000_pricing_setting`); an order reads the three rates from one row inside its own transaction; a change is journaled (`PRICING_CHANGED`) under one lock and refused when stale. `/sell`, the listing preview and the help follow the shop's share from `GET /v1/pricing`.

Tested: see « Checks » below. No full verify, no browser check, no production build.

Left open: the browser pass of criterion 9; the STRICT review; the human to-do above.

### Checks

- API: `tsc --noEmit` clean; unit `src/pricing src/admin src/common/errors src/legal-register.spec.ts` 80/80; `roles-coverage`, `terms-coverage`, `app.module`, `app.setup` 60/60; `src/pricing src/common/config` 91/91 after the last edits; oxlint 0 errors.
- e2e on `binah_s0812_test`: `pricing-settings`, `migrations/pricing-setting`, `service-fees`, `journal` in one run, 64 passed and 1 failed on a mistake of the new test (an admin with no confirmed address answers 404, not 403); fixed, `pricing-settings` then 29/29.
- `packages/shared` typecheck and tests, `packages/openapi-client` typecheck: passed.
- Web: `tsc --noEmit` clean, lint 0 errors; whole web vitest 136 files, 2175 tests (after the guichet, before the seller texts); after the seller texts, 23 targeted files, 370 tests, and `listing-studio` 101/101.
- `lint:deps`, `check-messages`, `check-tokens`, `check-native-elements`: clean.
- Seen failing before the code: the seller-text tests only (step 4).

### Rollback Notes

Revert, then `apps/api/prisma/rollbacks/20261231210000_pricing_setting.down.sql`: it prints the current rates, drops `PricingSetting` and forgets the migration. **First copy those rates into `COMMISSION_RATE_BPS` and `PROVIDER_FEE_BPS`**; a reader's share other than 100 % is lost. Orders are not touched; the journal keeps every change.
