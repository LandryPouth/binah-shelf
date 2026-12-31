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
- [ ] (before: deploy) The legal terms say the commission is « 10 % au lancement »: decide whether they stay true once you change it in « Réglages » (changing the terms asks every account to accept again).

## Test Exemption

No test is removed or weakened; four titles changed, which the proof scan reads as tests removed:
- `apps/web/__tests__/admin-ideas.test.tsx`, « lists À traiter, …, Traduction, Journal (story 10-02); … »: the title and the list of tabs now include the new « Réglages ».
- `apps/web/__tests__/admin-journal.test.tsx`, « comes last, after Traduction, … » → « comes last, after Traduction and Réglages (story 08-12), … »: the new tab sits before « Journal ».
- `apps/web/__tests__/admin-nav.test.tsx`, « the bar's menu shows from 901 px, as before » → « … from 1101 px, one line a tab », and « below 901 px the four links stay reachable, … » → « below 1101 px … »: review P3-1 moved the switch; the same assertions, plus one line a tab.

## Result

The owner sets the commission, the provider's fee and the reader's share in « Guichet · Réglages » (`/admin/settings`). `PricingSetting` is append-only (migration `20261231210000_pricing_setting`); an order reads the three rates from one row inside its own transaction; a change is journaled (`PRICING_CHANGED`) under one lock and refused when stale. `/sell`, the listing preview and the help follow the shop's share from `GET /v1/pricing`.

Reviews: round 1 PASS (P2-1, P3-1 to P3-6 fixed, P3-7 accepted), round 2 PASS (six findings fixed: five by tests and notes, P3-3 by one help sentence in fr and en). No behaviour of the payment or pricing code changed after round 2.

Checked after round 2's fixes: `pricing-settings` e2e 33 passed on `binah_s0812_test`; 7 web files around the seller texts 83 passed; typecheck, lint (0 errors) and `launch-checklist --check` passed. Each new test was seen failing with its rule broken. `ai-flow verify` is run at close, on the commit that holds these lines; this text does not state its outcome.

Not checked: the two reworded help sentences (« Que sont les frais de service ? ») were not looked at on a screen; `/en` at 390 px has no round 2 shot of the form with errors nor of the confirmation. The human to-dos above stay open.

### Checks

After the review's fixes (code at `f8333b69`):

- Web: 16 test files around the story’s screens, 337 passed; `next build` passed, `/sell`, `/help` and `/seller/studio/[draftId]` rendered per request.
- API: `src/pricing` unit 54 passed; e2e `pricing-settings`, `migrations/pricing-setting`, `service-fees` on `binah_s0812_test`, 62 passed.
- `pnpm run typecheck`, `pnpm run lint` (0 errors), `lint:deps`, `check-messages`, `launch-checklist --check`: passed.
- Seen failing first: the web tests of P2-1, P3-2 and P3-3 (12) and of P3-1 (2); with the code broken, P3-4's test (prop removed) and P3-5's (journal line outside the transaction).
- Browser (Playwright, dev server, `binah_s0812b_browser`): before P3-1, French overflowed by 24 px at 901 and 7 px at 918; after, no overflow at any measured width.

Before the review (at `67aabf8b`):

- API: unit `src/pricing src/admin src/common/errors src/legal-register.spec.ts` 80/80; `roles-coverage`, `terms-coverage`, `app.module`, `app.setup` 60/60; `journal` e2e passed; `packages/shared` tests passed.
- Web: whole vitest 136 files, 2175 tests (after the guichet, before the seller texts).
- Only the seller-text tests were seen failing before the code (step 4).

### Rollback Notes

Deploy: migrate first, then the servers; save no rate until every old server has stopped (an old one charges the env values, whatever is saved).

Revert, then `apps/api/prisma/rollbacks/20261231210000_pricing_setting.down.sql`: it prints the current rates, drops `PricingSetting` and forgets the migration. **First copy those rates into `COMMISSION_RATE_BPS` and `PROVIDER_FEE_BPS`**; a reader's share other than 100 % is lost. Orders are not touched; the journal keeps every change.
