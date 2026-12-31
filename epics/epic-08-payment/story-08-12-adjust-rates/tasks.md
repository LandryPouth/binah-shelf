# Tasks — Story 08-12

## Status: planned

## Pre-Implementation

- [ ] 08-03 landed; read spec.md, plan.md, 08-03's « Numbers »
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

Tests first in each step.

- [ ] 1. Migration, its test on a scratch database (CHECKs, rollback), `schema.prisma`, `pricing-writes.spec.ts` (only `pricing` writes the table, and never updates nor deletes)
- [ ] 2. `test/pricing-settings.e2e-spec.ts` (AC 1 to 6, 8); then `Pricing.current` on the table, the change under its lock, the two admin routes, `GET /v1/pricing`; journal kind (API and shared), error codes, `roles-coverage.spec.ts`, dependency-cruiser; `heavy pnpm run generate:api`
- [ ] 3. Web, guichet: percent ↔ basis points (unit), tab, page, form in two steps, stale form, journal in percent
- [ ] 4. Web, sellers: the three texts, their three variants
- [ ] 5. Docs: `docs/product/business-rules.md` A1 and A3 (where the rates are set), `.env.example` and `docs/deployment.md` (« valeur par défaut tant qu’aucun réglage n’est enregistré »)

Targeted runs: `cd apps/api && pnpm exec vitest run src/pricing`; one e2e file at a time through `binah-heavy`; `cd apps/web && pnpm exec vitest run __tests__/admin-pricing.test.tsx`.

## Validation

- [ ] Commands green via `heavy` (one verify at close); browser 390/1440 fr/en through `binah-heavy binah-serve` and `cdt`: every line of « Screens »

## Human to-do

- [ ] (before: deploy) After the real-money tests, set « Frais du prestataire de paiement » in « Réglages »: the dearer collection fee plus the dearer payout fee, read in MMGate's dashboard.

## Result

### Rollback Notes
