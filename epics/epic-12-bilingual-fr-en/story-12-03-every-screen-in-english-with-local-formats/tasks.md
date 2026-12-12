# Tasks — Story 12-03

## Status: in-progress

## Pre-Implementation

- [x] Story 12-01 landed on `develop`; otherwise stop
- [x] List the namespaces still in `PENDING_EN_NAMESPACES` and the formatting call sites

## Implementation

- [x] Failing tests: format module, every-key parity, zone sample in English, metadata alternates
- [x] `packages/shared/src/format.ts`; call sites moved to it
- [x] `en.json` zone by zone (glossary in `## Decisions`); hard-coded strings moved to catalogues
- [x] Localised metadata with `alternates.languages`; `PENDING_EN_NAMESPACES` and the fallback removed

## Validation

- [ ] Commands of `plan.md` green, via `flock ~/.cache/binah-test-db.lock heavy …`
- [ ] `cdt` at 390 px and 1440 px on each zone in `/en`

## Human to-do

- [ ] (before: deploy) Read a sample of English screens (home, book page, account, « Mes livres », the guichet) and the glossary of `## Decisions`; note any word to change

## Result

Implemented on `story/12-03-…` from `3b5a563` (commits b170cfa, 6d7a0a3, e2daacc, 99da492 and the story-file commit).

- `packages/shared/src/format.ts`: `formatPrice` (fr « 7 500 F » = `formatXaf`, en « 7,500 FCFA »), `formatDate`, `formatDateTime`, `formatTime`, `formatWeekdayDate`, `formatClockAt`, `formatCalendarDay`, `formatClock`, `languageName`, pinned to Africa/Douala; the web reaches it through `useFormat()` / `getFormat()` (`apps/web/lib/format*.ts`); every price, date and hour call site of R3 moved.
- `en.json` holds every key of `fr.json` (about 1,160 new strings; every message parses with the same arguments and tags as its French one); `PENDING_EN_NAMESPACES` and the French underlay removed; `__tests__/client-messages.test.ts` fails on any fr key missing in en.
- Checkout slots, opening hours and order status written in the page's language; public pages declare canonical + hreflang; the API writes its dates and prices through `apps/api/src/common/format.ts` (copy held equal to the shared module).
- Validation run (targeted, per the run's rule: no full suite, no `ai-flow verify` yet): `packages/shared` format.test (13), web related tests (395 + checkout/seller-settings/stores/sell/seo-metadata/client-messages/home), API `format.spec` + `handover-choice.spec` (18); `tsc --noEmit` for shared, web, api; `oxlint --type-aware` on touched files; `scripts/check-messages.mjs`, check-project-name, check-tokens, check-native-elements; `depcruise` (no violation).
- Known flake (pre-existing): `listing-form.test.tsx` « the quantity stays within 1–999 » takes 35–45 s under load with or without this change (timeout 20 s); it passed alone and in the last hook run.
- Exception to criterion 1, owner decision 2026-12-12: « SUPPRIMER » on `/en/account` and the order snapshots on `/en/orders` go English in story 12-08 (built on this branch); not proven here.
- Review round 1 (FAIL, 1 P1) fixed: admin desk eyebrow, seller day, onboarding « saved » time, application dates and « member since » through the shared module (`formatWeekdayDate`, `formatClockAt`, `doualaMinutes` added; `formatNumber`, `formatRelative` removed; invalid dates throw); « {price} FCFA » in the English live search; English wording (« 48 hours », plurals). Tests: shared format (14), web admin-desk, onboarding, account-page, storefront, client-messages, live-search, checkout; typecheck shared/web/api; oxlint; lint:deps.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | no French on `/en` zones | `apps/web/__tests__/checkout.test.tsx::each zone renders without French markers: slots built from their fields, prices in FCFA`; `apps/web/__tests__/client-messages.test.ts::every English plural has its other form, and none is a French word copied`; `cdt` |
| 2 | price per locale | `packages/shared/src/format.test.ts::en: « 7,500 FCFA »`; `packages/shared/src/format.test.ts::fr is formatXaf unchanged: « 7 500 F »` |
| 3 | Douala date/time | `packages/shared/src/format.test.ts::23:30 UTC on 11/12 is « 12 Dec 2026, 00:30 » / « 12 déc. 2026, 00:30 »`; `apps/web/__tests__/stock-history.test.tsx::on /en, a line at 23:30 UTC on 11/12 reads « 12 Dec 2026, 00:30 » (Douala), « 12 déc. 2026, 00:30 » on /fr (story 12-03)` |
| 4 | emails use the module | `apps/api/src/common/format.spec.ts::dates through formatDate: Douala’s day, in both languages (criterion 4)` |
| 5 | hreflang and canonical | `apps/web/__tests__/seo-metadata.test.ts::in English: the English page is canonical, the sentence in English` |
| 6 | registry gone, keys complete | `apps/web/__tests__/client-messages.test.ts::every fr key exists in en: the pending registry is gone, nothing French is laid under an /en page` |

### Rollback Notes
