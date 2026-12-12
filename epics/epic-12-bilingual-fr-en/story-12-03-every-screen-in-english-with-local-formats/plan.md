# Plan — Story 12-03

## Implementation Context

Likely files:
- `apps/web/messages/{en,fr}.json`, `apps/web/i18n/request.ts`, `apps/web/lib/client-messages.ts` (`PENDING_EN_NAMESPACES` removed);
- `packages/shared/src/{format,format.test,index}.ts`;
- the formatting call sites listed in R3; the hard-coded strings of R2 (grep `[éèàùçêô]` outside comments and tests);
- `generateMetadata` of the public pages under `app/[locale]/(reader)/*`;
- `apps/web/__tests__/*` that assert French text: run them for `fr` (unchanged) and add `en` cases where a screen gains English.

Search anchors: `toLocale`, `Intl.`, `formatXaf`, `xafDigits`, `generateMetadata`, `PENDING_EN_NAMESPACES`.

Execution mode: `STANDARD` (copy and formatting; no API contract, no migration). Scout pre-step: `no`.

Avoid: the `errors` / `validation` namespaces (12-02) and `translation` (12-04); renaming any key (other branches use them).

Validation focus: no French on `/en` screens; formats pinned to `Africa/Douala`; both widths hold.

## Technical Notes

- Translate namespace by namespace following `CLIENT_NAMESPACES` zones, so each zone is checked in the browser once.
- `formatPrice` keeps `formatXaf` for `fr` so no French snapshot changes.

## Decisions

- **English money « 7,500 FCFA »**, French unchanged « 7 500 F » (owner can change it in the human review).
- **hreflang on prefixed URLs only** — owner, 2026-12-11 (`localePrefix: "always"`): `x-default` points to `/fr`.
- **Douala time everywhere**: the app has one country; the module takes no time-zone argument until a second country exists.
- **Glossary** (en.json): libraire → bookseller (the person) / bookshop (the shop, and « boutique »); exemplaire → copy; étagère → shelf; rayon → section; Retrait → pickup; Remise → handover; guichet → desk; vitrine → storefront; versements → payouts; rappel → call back. City and district names are never translated; « FCFA » for money. Curly quotes “ ” and ’ only.
- **`SUPPRIMER` on `/en` — the one exception to criterion 1, owner decision 2026-12-12**: the owner wants it in English (« passe tout en anglais, la plateforme doit être bilingue »); the word per locale is an API contract change, done by story 12-08 (built on this branch). Until 12-08 lands, `/en/account` asks « Type SUPPRIMER (“delete”) to confirm ».
- **en.json never reordered**: the new keys are appended to their groups and existing lines never move, so 12-02 and 12-04, which edit the same file, merge without conflicts; the diff is additions only.
- **API format copy**: the API's build cannot load `@binah/shared` at run time, so `apps/api/src/common/format.ts` copies `formatPrice` / `formatDate` / `formatDateTime` / `formatCalendarDay`, held equal by `format.spec.ts` over the shared module's own outputs (the existing `safeNextPath` pattern). No API email shows a date yet: 12-02's catalogue uses it; today `SHOP_PAUSED`, `CART_CHANGED` and the pickup slot label go through it (fr).
- **Slots and hours built on the web**: the checkout writes each pickup slot from its fields (`weekday`, `date`, `from`, `to`) with `checkout.weekdays` / `today` / `slotLabel`; the API's French `label` stays for the order snapshot. Hours: `formatClock` (fr « 9 h » = `formatHour`, en « 9:00 »). The order status comes from `orders.statuses`, not `ORDER_STATUS_LABELS` (kept for the API spec).
- **Stock history dates carry year and time** (« 3 déc. 2026, 11:00 »): one `formatDateTime` for every older line instead of a separate « 3 déc. » / « 3 déc. 2025 » rule; the criterion's « 12 Dec 2026, 00:30 » is that shape.
- **Every date and clock on a screen goes through the shared module** (review 1, P2: next-intl's plain `en` is US style with a 12-hour clock): admin desk eyebrow (`formatWeekdayDate` + `formatClockAt`, « Wednesday 2 December · 11:05 » / « Mercredi 2 décembre · 11 h 05 »), seller greeting day, onboarding « saved » time (`dayMonth` + `time`), application dates (`dateTime`, « 3 Dec 2026, 11:00 » / « 3 déc. 2026, 11:00 »: the French long month « 3 décembre à 11:00 » became the short shape every other screen uses), « member since » (`monthYear`). Left on next-intl on purpose: `format.list` (a list, not a date) and the account's device relative time (`relativeTime`: « 3 days ago » is the same in en-GB and en-US, no clock); case mapping (`toLocaleUpperCase("fr")`) is not display formatting.
- **Unused helpers removed** (review 1, P3): `formatNumber` and `formatRelative` had no caller. `formatDate` / `formatDateTime` stay (stock history, and the API's copy for 12-02's emails); `formatDayMonth` now serves the onboarding « saved » time.
- **An invalid date throws** (review 1, P3): `RangeError: not a date: …` from every date helper, tested; a screen never shows « Invalid Date ».
- **Canonical of filtered pages** (review 1, P3): `/search?q=…` and `/stores?city=…` declare the bare path as canonical (`pageAlternates`): a query or a filter is a view of one page, not a page of its own to index.
- **Order snapshots**: an order stores `zoneLabel`, `delayLabel` and `pickupSlot` as French text written at order time; translating them needs structured snapshot columns (a migration and an API change). Owner decision 2026-12-12: done by story 12-08, not here.
- **Public pages' alternates**: home, search, help, bookshops and sell declare canonical + hreflang through `pageAlternates(path)` (`lib/seo.ts`, request locale); book and store pages already did (14-06). The sitemap already lists prefixed URLs only.
- **Dev gallery not translated**: `app/[locale]/(dev)/design/gallery.tsx` is absent in production.

## Test Plan

- `packages/shared` unit: every format in both locales, DST-free UTC+1, plural edge (1 copy / 2 copies).
- Web Vitest: a sample per zone rendered with `en` messages shows no French marker; metadata alternates.
- Browser: `cdt` at 390 and 1440 px on each zone in `/en`.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | no French on `/en` zones | `apps/web/__tests__/checkout.test.tsx::each zone renders without French markers: slots built from their fields, prices in FCFA`; `apps/web/__tests__/client-messages.test.ts::every English plural has its other form, and none is a French word copied`; `apps/web/__tests__/admin-desk.test.tsx::on /en the eyebrow reads the English day and a 24-hour clock, never « 11 h 05 » (story 12-03, review 1 P1)`; `cdt` (run in review round 1, every listed zone but `/en/admin`: see tasks.md Result) |
| 2 | price per locale | `packages/shared/src/format.test.ts::en: « 7,500 FCFA »`; `packages/shared/src/format.test.ts::fr is formatXaf unchanged: « 7 500 F »` |
| 3 | Douala date/time | `packages/shared/src/format.test.ts::23:30 UTC on 11/12 is « 12 Dec 2026, 00:30 » / « 12 déc. 2026, 00:30 »`; `apps/web/__tests__/stock-history.test.tsx::on /en, a line at 23:30 UTC on 11/12 reads « 12 Dec 2026, 00:30 » (Douala), « 12 déc. 2026, 00:30 » on /fr (story 12-03)` |
| 4 | emails use the module | `apps/api/src/common/format.spec.ts::dates through formatDate: Douala’s day, in both languages (criterion 4)` |
| 5 | hreflang and canonical | `apps/web/__tests__/seo-metadata.test.ts::in English: the English page is canonical, the sentence in English` |
| 6 | registry gone, keys complete | `apps/web/__tests__/client-messages.test.ts::every fr key exists in en: the pending registry is gone, nothing French is laid under an /en page` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; copy and formatting only.

## Review findings

### Round 1 — FAIL (spec / criteria) — P1: 1
- [x] P1 apps/web/app/[locale]/(admin)/admin/page.tsx:80 — `deskDate()` builds « 11 h 05 » on /en/admin, and the `cdt` proof cited for criterion 1 was never run — fix: build from `formatFor(locale)` (`adminDesk.eyebrow` `{day} · {time}`), /en test of deskDate; actually run cdt on every zone criterion 1 lists (or drop cdt from traceability). — done: `admin-desk.test.tsx::on /en the eyebrow reads the English day and a 24-hour clock…`; cdt run on every listed zone (see tasks.md Result), `/en/admin` by that test only (no admin account in the dev DB).
- [x] P2 apps/web/messages/en.json:506 `liveSearch.price` « {price} F » — English shows « 7,500 F » — fix: « {price} FCFA » (or format.price()); add ` F\b` to the French markers in client-messages.test.ts.
- [x] P2 next-intl formatters on /en give US style with a 12-hour clock: components/admin/application-detail.tsx:275, components/onboarding/onboarding-flow.tsx:51-53, app/[locale]/(seller)/seller/page.tsx:53, app/[locale]/(admin)/admin/page.tsx:78 — R3 says every web date goes through the shared module — fix: route through `formatFor(locale)` (weekday-long helper if needed); tests.
- [~] P2 « SUPPRIMER » on /en/account breaks criterion 1 — owner decision 12/12 (« passe tout en anglais, la plateforme doit être bilingue »): done in story 12-08 (word per locale, built on this branch); here record the exception in `## Result` pointing to 12-08 and remove the Human to-do lines for both points (owner decided: 12-08 does them).
- [x] P3 components/checkout/checkout-view.tsx:522-527 — duplicated doc comments, PickupChoice lost its doc — fix.
- [x] P3 unused exports (formatRelative, formatDate, formatDateTime, formatNumber, formatDayMonth in shared and lib/format.ts) — fix: remove the unused ones (keep what the API email will use, say which in Decisions).
- [x] P3 invalid dates throw RangeError — fix: explicit guard or a test that documents it.
- [~] P3 French slot labels: no-break spaces in checkout vs plain spaces in the API snapshot `handover-choice.ts hour()` — fix: same rule both sides. — `[~]` the API's `hour()` only writes the order snapshot's French `pickupSlot` text, which story 12-08 replaces by structured fields (owner decision 12/12); changing it here would conflict with 12-08 for a text that goes away.
- [x] P3 search/stores canonical ignores the query — fix: document it in Decisions.
- [x] P3 `stockAlerts.thresholdSaved` lacks a `one` plural; « Within 48 h », « for {count} h » — fix: natural English (« 48 hours »).

### Round 2 — PASS (tests / spec) — P1: 0
- [x] P2 apps/web/__tests__/admin-desk.test.tsx:24 — the `getTranslations` mock always builds a French translator, so the /en admin desk (brief, rows, wait labels, application dialog) is never rendered with en.json — fix: the mock picks en.json when the page locale is en; render the desk and open one application dialog in English, assert no French markers (checkout.test.tsx regex). — done: the mock picks en.json on /en; new test renders the whole desk with en.json and opens a shop's application, English heading asserted, no French marker (fails with fr.json, checked).
- [x] P2 packages/shared/src/format.ts:57-61 — `at()` throws RangeError and nothing catches it: a bad API date takes down application-detail, admin eyebrow, onboarding savedTime, order-view, account « member since » (next-intl used to degrade) — fix: a non-throwing display path (fallback « — ») for screens, keep the throwing core for tests/keys; tests. — done: `formatFor` (apps/web/lib/format.ts) writes `NO_DATE` « — » on a RangeError, other errors still throw; `doualaDayOrNull`, `memberSinceOf`, `doualaTime` and `savedTime` guarded; shared core keeps throwing. Tests: `__tests__/format-display.test.ts`, onboarding savedTime case.
- [x] P3 packages/shared/src/format.ts:123-128 / :135-139 — English clock « 9:05 » vs « 09:05 » — fix: one en-GB shape (09:05) everywhere. — done: English hours always two digits (« 09:05 », « 09:00 – 19:00 ») in `formatClockAt` and `formatClock`, same as `formatTime`; test in format.test.ts; checkout slot expectation updated. Story 12-08 (built on this branch) shows slot ranges: its expectations follow at its merge.
- [x] P3 en.json `adminDesk.wait` — `days` « for {count} d », `minutes` « for {count} min » — fix: plurals like `hours`. — done: `minutes` and `days` are plurals (« for 1 day », « for 45 minutes »); tested in admin-desk.test.tsx.
- [x] P3 apps/api/src/common/format.ts:46-55 — no `at()` guard on invalid input — fix: same guard; parity spec case. — done: same `at()` guard; the parity spec compares the RangeError word for word.
- [x] P3 apps/web/lib/seller-delivery.ts:140-142 `doualaToday` duplicates shared `doualaDay` — fix: use it. — done: `doualaToday` returns the shared `doualaDay`.
- [x] P3 apps/web/app/[locale]/(seller)/seller/page.tsx:16-17 — double blank line — fix. — done.
