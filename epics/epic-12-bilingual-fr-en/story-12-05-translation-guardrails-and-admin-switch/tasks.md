# Tasks — Story 12-05

## Status: in-progress

## Pre-Implementation

- [x] Story 12-04 landed on `develop`, owner decision of 2026-12-11 recorded (switch off by default); otherwise stop
- [x] ctx7: DeepL request size limit, quota error, `show_billed_characters`, tag handling with ignored tags

## Implementation

- [x] Masking corpus first (red), then `protect` until green
- [x] Single-flight, byte batches with per-batch persistence, circuit, budgets in the core
- [x] Migration `TranslationUsage`, `TranslationSwitch`; usage ledger and switch service; writes spec
- [x] `GET/PUT /v1/admin/translation` with audit; OpenAPI regenerated
- [x] `/admin/translation` panel and nav entry; `adminTranslation` fr/en

## Validation

- [x] Commands of `plan.md` green: `binah-heavy ai-flow verify` (typecheck, test, lint, lint:deps) at closure, `.coding-flow/runs/2026-12-12T23-27-03-372Z-verify.json`
- [~] `cdt` at 390 px and 1440 px on `/admin/translation` with an admin test account — not done: no admin test account with a known password; Human to-do (before: deploy)

## Human to-do

- [ ] (before: deploy) Set a monthly character limit on the DeepL key in DeepL's console, equal to or below the app's monthly budget
- [ ] (before: deploy) Apply migration `20261212220000_translation_guardrails` in production (`prisma migrate deploy`); translation then stays off until an admin turns it on in `/admin/translation` with a reason
- [ ] (before: deploy) Browser check of `/admin/translation` at 390 px and 1440 px, including the no-key state (no `DEEPL_API_KEY`), signed in as an admin: no admin test account with a known password exists and the run may not create one or reset one. Give a dev admin test account (password kept outside the repository), then `binah-heavy binah-serve` and `cdt` at both widths

## Result

Commits on `story-12-05-translation-guardrails-and-admin-switch` from 367d106: bfe1c1e (package), 1f0b8b8 (API), 5fa4630 (web), then the story notes.

- `@binah/translation`: `protect`/`restore` (XML tags ignored by DeepL), single-flight per instance, byte batches (100 KiB, 50 texts) each persisted as it returns, a circuit (456 → until the 1st of next month UTC; 5 transient failures in 60 s → 60 s), daily budgets per app and per author read from the register, the register written per call (billed characters, calls, failures; never a text), the switch read once per read. DeepL in XML mode with `ignoreTags: ["x"]`; 5xx typed `unavailable`.
- API: `TranslationUsage`, `TranslationSwitch` (seeded off) with CHECKs and a rollback; `PrismaUsageLedger` (atomic upsert-add), `TranslationSwitchService` (30 s cache, change journaled `TRANSLATION_SWITCHED` in the same transaction, row locked), `TranslationDesk`; `GET/PUT /v1/admin/translation` under `@Roles('ADMIN')`; budgets from `TRANSLATION_DAILY_CHARACTERS`, `TRANSLATION_SHOP_DAILY_CHARACTERS`, `TRANSLATION_MONTHLY_CHARACTERS`; books pass `store:<id>` as author; OpenAPI regenerated.
- Web: `/admin/translation` (switch + reason in the shared Overlay, month and day bars, top five shops, circuit, Douala dates), « Traduction » in the desk menu, `adminTranslation` in fr and en.

Checks run (targeted, per the run's rule; no full suite, no `ai-flow verify`):
- `packages/translation`: `vitest run` — 111 passed; `tsc --noEmit`, lint, build clean.
- API unit: `vitest run src/translation` — 26 passed; `tsc --noEmit` and `oxlint` clean on the changed files.
- API e2e (binah_test via `binah-heavy`): `test/translation` + `test/migrations` — 15 files, 41 tests passed (12-04's book page e2e included, every rollback replayed); `test/migrations/translation-guardrails.e2e-spec.ts` — 1 passed.
- Web: `admin-translation.test.tsx` 10 passed; `admin-desk.test.tsx` + `client-messages.test.ts` 40 passed; `tsc --noEmit` clean; `check-messages`, `check-native-elements`, `check-tokens`, `check-project-name` clean.
- `pnpm lint:deps`: no violations.
- Migration applied to the dev database with `prisma migrate deploy` (it also applied 12-08's pending `20261212150000_order_expiry_index`).

Not done: the browser check (no admin account in the dev database).

### Rollback Notes

`psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f apps/api/prisma/rollbacks/20261212220000_translation_guardrails.down.sql` after reverting the merge: it drops both tables (the register and the switch state are lost; the journal lines stay). The code of 12-04 then translates whenever a key is set.

### Review round 3 and closure (2026-12-13)

Round 3 PASS (second consecutive PASS of a fresh reviewer). Fixed after it, on `a8208b4` and `46a0118`: service-level single-flight and budget tests; the translation re-screened (a contact DeepL words is withheld, `failed`, paused); `CFA` alone and unit-first amounts masked, digits of any script; a 10-digit ISBN spared only after « ISBN »; escapes are not text; the switch cache never goes back in time; the e2e spies the provider. Recorded in Decisions: criterion 1 in the API (contact withheld before masking) and the known limit of disguised numbers. Merged `origin/develop` (12-02, #96) in `7f3def6`: `adminTranslation` kept beside `sellerParcel` in both catalogues; `generate:api` without drift.

Checks: `packages/translation` 169/169; API `src/translation` + `src/common/errors` 47/47; web `admin-translation` + `client-messages` 32/32; `check-messages` and `api-check` clean; closing verify green via `binah-heavy` (binah_test).

Not done: criterion 10, the browser check at both widths (no admin test account with a known password; Human to-do).

