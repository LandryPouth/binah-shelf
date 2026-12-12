# Plan — Story 12-05

## Implementation Context

Likely files:
- `packages/translation/src/core/{protect,single-flight,batches,circuit,budgets}.ts` (+ tests), `src/core/localize.ts` (pipeline order: short-circuits → switch → memory → single-flight → budget → circuit → protect → batch → provider → restore → persist per batch → register), `src/server/deepl.provider.ts` (`show_billed_characters`, 456 / 429 / 5xx mapping);
- `apps/api/src/translation/{prisma-usage-ledger,translation-switch.service,translation-policy}.ts`, `public/index.ts`, `translation-writes.spec.ts`;
- `apps/api/src/admin/translation.controller.ts` (`@Roles(ADMIN)`, through `translation/public` and `audit/public`);
- `apps/api/prisma/schema.prisma` + migration (`TranslationUsage`, `TranslationSwitch`);
- `apps/web/app/[locale]/(admin)/admin/translation/page.tsx`, `apps/web/components/admin/{translation-panel,admin-nav-links}.tsx`, `apps/web/messages/{fr,en}.json` (`adminTranslation`), `lib/client-messages.ts` (admin zone);
- `.dependency-cruiser.cjs` (`admin` → `translation/public` allowed), regenerated OpenAPI files.

Search anchors: `AuditService.record`, `admin-nav-links`, `shop-applications.controller.ts` (an admin route pattern), `inventory-writes.spec.ts`, `@Cron`.

Execution mode: `STRICT` (personal data leaving to a third party, cost, an admin control, migration). Scout pre-step: `no` (12-04 mapped the area).

Avoid: `catalog` / `shops` DTOs (12-06); changing 12-04's result shape beyond the new statuses.

Validation focus: nothing personal in a provider request or a log; one call per text under concurrency; quota respected; switch server-side, admin-only, journaled.

## Technical Notes

- Masking patterns live in the core with a test corpus (`protect.corpus.ts`): written first, red where unhandled, then green.
- The switch cache (30 s) and the circuit are per instance; the API runs one instance at launch.

## Decisions

- **Switch off by default in production code** — owner, 2026-12-11: the migration seeds `enabled = false`; the owner turns it on in `/admin`. Development and the pilot use the owner's DeepL Free key once this story ships; tests keep `FakeTranslationProvider`.
- **The author is the shop** for listings and store texts: the budget protects against one shop pasting large texts, not against readers (readers cannot choose the text or the target beyond `fr` | `en`).
- **No generic settings table**: the switch is the translation module's own row; epic 10's settings (commission rate) stay separate.
- **Pipeline order (12-05, as built)**: short-circuits → not configured → switch → memory → single-flight → failed-restore pause → host screen (contact detail: never sent, `skipped`) → mask → budget → circuit → byte batches → provider → restore → screen of the translation → persist per batch → register. Masking runs before the budget, so the budget counts what DeepL bills (the masked text, tags included), not the raw text.
- **Fail closed**: a switch that cannot be read counts as off (`disabled`); a register that cannot be read sends nothing (`skipped`). Writing the register after a call is best effort (logged), so a paid translation is never lost for a register error.
- **The memory keeps the restored text**, keyed on the original normalised text; `SCHEMA_VERSION` 2 and the DeepL options fingerprint (`tagHandling: xml`) miss every 12-04 entry once, so no entry from before masking is served.
- **A lost tag fails the field** (`failed`, original shown, nothing stored) rather than showing a translation with a hole.
- **Author key `store:<id>`**, `unknown` when a caller names none; a CHECK keeps any other value (a text) out of the register.
- **Connection errors and 5xx count toward the burst** as transient, with 429; a 456 opens until the 1st of next month (UTC); auth and unknown errors do not open the circuit.
- **The reason is asked in the shared `Overlay`**, not `AlertOverlay`: the alert has no body for a field, and putting a textarea in its description would nest it in a paragraph. Same component family: a dialog on desktop, a bottom drawer on a phone.
- **The budget bars are drawn `div`s with `role="meter"`**: the browser's `<meter>` is a native element (ui rules); oxlint's `prefer-tag-over-role` is disabled on that line with the reason.
- **Asking for the state the switch is already in journals nothing**; the row is locked (`FOR UPDATE`) so two admins switching at once are journaled in order.
- **`adminNav` is in `en.json` with `translation`** (review round 1): 12-03 translates the rest of the namespace with the same words (« Desk », « Bookshops »…); whichever of 12-03 and 12-05 lands second keeps both sides' keys. `adminTranslation` is in both languages.
- **Review round 1 (2026-12-12).** Single-flight keeps a text's claim until its memory entry is written (waiters are answered at once). The budgets add what this instance has sent but not yet registered (`PendingCosts`, per instance like the circuit; across instances the overshoot stays bounded by one round trip each). A call cut short (our 4 s deadline, an aborted or lost connection) may still be billed: it registers its masked characters and counts toward the burst; an explicit refusal (4xx, 5xx, 456) registers 0. A text whose tags came back broken is not sent again for 10 minutes on this instance (map capped at 10 000 keys).
- **Monthly budget is display-only.** `TRANSLATION_MONTHLY_CHARACTERS` feeds the `/admin` meter; only the daily ceilings stop calls (R5). The hard monthly stop is DeepL's own console limit (Human to-do) and its 456, which opens the circuit until the 1st.
- **`SCHEMA_VERSION` 2 re-bills once.** It misses every 12-04 memory row, so each distinct text is translated once more after deploy; the switch starts off, so this happens only after the owner turns it on, under the budgets. The old rows stay until the memory purge (out of scope).
- **Usage rows are written one by one, each on its own.** A row the CHECK refuses (`^store:<uuid>$|unknown`) does not lose the others, and the refusal is still logged. When an account author arrives (a book summary written by a reader), widen that CHECK in the same story.
- **Criterion 1 in the API (review round 3).** With the host's screen (14-02's `checkPlainText`), a text that holds a phone, an email or a link is never sent, masked or not: `skipped`, the original shown, nothing billed. The masking and the « restores all three » half of criterion 1 hold in the core (`guardrails.test.ts`) and for what the screen lets through (amounts); in the API, a contact detail is withheld before masking.
- **A translation is screened too (review round 3).** DeepL can word a contact the original did not (« chez gmail » → « at gmail »): the restored text goes through the same screen; flagged, it is neither shown nor kept, the field is `failed` (it was billed and registered), and the text is not sent again for 10 minutes on this instance, like a failed restore.
- **Known limit: deliberately disguised numbers (review round 3).** « 699 12 et 34 56 », a letter O for a zero (« 5O »), an l for a one (« l2 »), digits written in words: neither the 14-02 screen nor the mask reads them as a phone, so they reach the provider. Catching them would refuse ordinary text (« 12 et 34 pages »); the seller who writes them already breaks the 14-02 rule, and the reader sees the same text in French. Accepted.
- **A 10-digit ISBN is spared only after « ISBN » (review round 3)**, as the 14-02 guard reads it; a bare 10-digit run is a phone even when its check digit holds (about one random number in eleven does). A 13-digit ISBN (978/979, valid check digit, no mobile inside) is spared anywhere.
- **The switch cache cannot go back in time (review round 3).** A read of the row started before a change on this instance does not write its older state into the cache (a generation counter); another instance's change still shows within 30 s.

## Test Plan

- Package: masking corpus, single-flight with a slow fake, byte batching and partial failure, circuit on 456 and on bursts, budgets.
- API e2e: register rows, switch (on/off, 30 s cache with a fake clock, journal), admin permissions, no-key state; writes spec.
- Web Vitest: admin panel states (on, off, not configured), reason required.
- Browser: `cdt` at 390 and 1440 px on `/admin/translation`.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | PII masked and restored | `packages/translation/src/core/guardrails.test.ts::the provider receives none of the number, the email or the amount, and the result restores all three`; corpus: `packages/translation/src/core/protect.test.ts::corpus`. In the API a contact detail is withheld before masking (`skipped`): `apps/api/test/translation/usage.e2e-spec.ts::a phone in a description never reaches the provider: the contact screen withholds the text, skipped, nothing billed` (see Decisions) |
| 2 | single-flight | `packages/translation/src/core/guardrails.test.ts::20 concurrent reads of the same uncached text make one provider call`; through the service: `packages/translation/src/server/server.test.ts::20 concurrent reads through the service make one provider call: the in-flight claims belong to the instance (review round 3 of 12-05)` |
| 3 | byte batches, persist per batch | `packages/translation/src/core/guardrails.test.ts::300 uncached descriptions: each request under the byte limit, and a failed second batch keeps the first` |
| 4 | quota cut-off | `packages/translation/src/core/guardrails.test.ts::after a 456, no call the same month and the field is skipped; next month calls resume` |
| 5 | per-author budget | `packages/translation/src/core/guardrails.test.ts::a shop over its daily budget gets the original, skipped; another shop's copy is still translated`; API: `apps/api/test/translation/usage.e2e-spec.ts::shop over its daily budget: the original, skipped; another shop is still translated` |
| 6 | register | `apps/api/test/translation/usage.e2e-spec.ts::batch writes billed characters: today, that shop, the fake provider; no text in the register` |
| 7 | switch off, journaled | `apps/api/test/translation/admin-switch.e2e-spec.ts::off serves original disabled and journals: on translates, off again serves the original, each change journaled`; 30 s: `apps/api/src/translation/translation-switch.service.spec.ts::reads the row once per 30 s: another instance’s change shows within it` |
| 8 | not configured | `apps/web/__tests__/admin-translation.test.tsx::no key disables switch: « Non configurée » and how to turn it on` |
| 9 | permissions | `apps/api/test/translation/admin-switch.e2e-spec.ts::reader 403 anonymous 401: only an admin reads or flips the switch` |
| 10 | both widths | not done (`[~]`): no admin test account with a known password exists, and this run may not create an account or reset a password; Human to-do `(before: deploy)`. The drawer at 390 px is covered by `apps/web/__tests__/admin-translation.test.tsx::on a phone the reason opens in the bottom drawer` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; the migration adds two tables (down migration drops them). Translation falls back to 12-04's behaviour.

## Review findings

### Round 1 — FAIL (security / spec R1, reviewer fresh) — 1 P1

- [x] P1 packages/translation/src/core/protect.ts:27-31 — phones with dashes (`699-12-34-56`, `+237-699-12-34-56`), U+2011/U+00A0/U+202F separators and a bare `237699123456` reach DeepL — fix: allow `-`, U+2011, U+00A0, U+202F as separators in both phone patterns (keep the `(?<![\p{N}-])` start guard so ISBNs stay unmasked), add `(?<![\p{N}])237[ .-]?[26](?:[ .-]?\d){8}`, add each case to `protect.corpus.ts`
- [x] P2 packages/translation/src/core/localize.ts:256-260 — single-flight releases the key before `store.putMany` settles, so a read arriving meanwhile pays DeepL again — fix: delete from `inflight` after `putMany` settles (waiters may resolve earlier); regression test with a slow store
- [x] P2 localize.ts:199-208, budgets.ts — budgets read without reservation, concurrent reads overshoot — fix: per-instance pending characters per author and app, added to `today` in `withinBudget`, released after `register()`; test with two concurrent `localize` on a slow fake
- [x] P2 localize.ts:265-280, circuit.ts:28-33 — timeouts register 0 billed characters and do not count toward the burst — fix: `TranslationTimeoutError`/aborted → `transient`; on failure register the masked character count
- [x] P3 protect.ts:43 — `restore()` throws RangeError on `&#99999999;` — fix: guard ≤ 0x10FFFF, return the entity unchanged
- [x] P3 protect.ts — `7 500 francs`, `7500 frs` not masked — fix: add `francs?|frs?`
- [x] P3 localize.ts — failed restores re-pay every read — fix: short negative cache per key (or decide and record why not)
- [x] P3 apps/api/.../prisma-usage-ledger.ts:28-37 — one bad author key drops later rows — fix: write each row independently (or one statement); note widening the CHECK when the account author arrives
- [x] P3 apps/web/.../translation-panel.tsx:80 — switch cannot be turned off when no key is configured — fix: disable only turning on
- [x] P3 translation-panel.tsx:122 — rows keyed by shopName (not unique) — fix: key by author key — done as rank + name: the overview deliberately sends no shop id (admin-switch e2e)
- [x] P3 — monthly budget display-only — fix: one line in `## Decisions` (R5, DeepL console limit Human to-do)
- [x] P3 — `adminNav.translation` missing from `en.json` — fix: add the English key now
- [x] P3 — `SCHEMA_VERSION` 2 re-bills 12-04 rows once — fix: one line in `## Decisions`
- [x] P3 R9 write scan misses `"public"."TranslationUsage"` and unquoted table names — fix: widen the pattern
- [x] (found by the round 1 fixer's verify) apps/api/test/books.e2e-spec.ts — expected `lang: 'fr'`, which holds only with the switch on; the migration seeds it off and only the translation e2e files turn it on, so the result hung on the shared row's leftover state — fix: the file turns the switch on in `beforeAll` and restores it, as the translation e2e files do

### Round 2 — PASS (masking / money bypass, then tests; fresh reviewer) — 0 P1; round 1 fixes verified by mutation

- [x] P2 packages/translation/src/core/protect.ts:15-19,35-38 — many phone/e-mail forms still reach DeepL: dash glued to the number (`Tel-699123456`, `699123456-677889900`), double spaces, line break inside, spaced dashes, en/em dash, `/ _ ·`, U+2009/U+2007, U+200B/U+00AD, full-width digits, `+1 (202) 555-0123`, `06 12 34 56 78`, `[at]` / `arobase` e-mails, unlisted TLDs (`.store`, `.shop`, `.ci`); most contact cases of `packages/shared/src/text-guard-cases.ts` are not masked — fix: the host injects a screen port reusing 14-02's `checkPlainText` (a flagged text is never sent: `skipped`), and/or rewrite the phone rule on the guard's « skeleton » principle (NFKC, strip U+00AD/U+200B, digits joined by up to 8 non-alphanumerics, ISBN exempted by checksum instead of the dash ban); run every contact case of `TEXT_GUARD_CASES` in `protect.test.ts` — **done:** both. Host screen port: `LocalizeDeps.screen` / `TranslationModuleOptions.screen`, wired by `apps/api/src/translation` with `screenContact` (`checkPlainText`, 14-02); a flagged text is never sent (`skipped`, warning with hash only, nothing registered); a throwing screen flags. `protect()` phones rewritten on the skeleton (NFKC, U+00AD/U+200B/joiners dropped, digits of any script, runs joined by ≤ 8 non-alphanumerics, ≥ 9 digits or ≥ 8 after « + », ISBN-10/13 exempted by check digit, mobile inside an ISBN still masked), phones before amounts; `[at]`/`arobase`/spaced-@ e-mails; any lower-case TLD. 25 new corpus cases (red first). Every contact case of `TEXT_GUARD_CASES` runs host-side (`translation.module.spec.ts`: all skipped, provider got only the clean text) — the core may not import `@binah/shared` nor `apps/*`
- [x] P2 protect.ts:17 — removing `-` from `NOT_AFTER` keeps all tests green (half the ISBN guard untested) — fix: a corpus case that depends on it, or the guard replacement above with `Tel-699123456` masked — **done:** the dash ban is gone; `Tel-699123456`, `699123456-`, `699123456-677889900` masked, `ISBN 2-07-036822-X` kept and `2-07-036822-8` (bad check digit) masked: removing the checksum or the `X` handling turns the corpus red (the old « ISBN 2-07-036822-8 » case had an invalid check digit, corrected to `-X`)
- [x] P3 deepl.provider.ts:78 — missing `billedCharacters` recorded as 0 — fix: fall back to `costOf` (masked characters) — **done:** `result.billedCharacters ?? characterCount(text sent)` (code points of the masked text, as `costOf` counts); test in `server.test.ts`
- [x] P3 localize.ts:287 — result-count mismatch throws a plain `Error`, `billingUnknown` records 0 — fix: record `costOf` — **done:** `TranslationCountMismatchError`, counted by `billingUnknown`: the masked characters are registered as a failure; test in `guardrails.test.ts`
- [x] P3 localize.ts:141-175 — residual double-pay window (B's `getMany` before A's `putMany`, returns after A releases) — fix: re-read the memory after taking the key — **done:** `notWrittenMeanwhile`: the owned keys are read again once claimed (single-flight on); a late hit is `cached` and answers its waiters; test red without it
- [x] P3 circuit.test.ts:50 — test title still says a timeout does not count — fix: rename (« an `other` failure (a refused key) does not count ») — **done:** renamed

### Round 3 — PASS (tests/spec, then bypass; fresh reviewer) — 0 P1 — second consecutive PASS

- [~] P2 plan.md:66, tasks.md:21,27 — criterion 10 (390/1440 px on /admin/translation, incl. no-key state) has no proof — fix: cdt via `binah-heavy binah-serve` with an existing dev admin test account; if none with a known password, record precisely why and keep a `(before: deploy)` Human to-do — not done: no admin test account with a known password (docs, local config, Trello card « Comptes de test de dev » still waiting on the owner); this run may not create an account or reset a password; `(before: deploy)` Human to-do kept, precise
- [x] P2 packages/translation/src/server/translation.service.ts:58-60 — per-instance single-flight and budget reservation untested where they run (fresh maps per call keep all tests green) — fix: server.test.ts with 20 concurrent `service.localize` on a slow fake → `provider.calls === 1`; two concurrent reads of one shop → only one passes its budget — fixed: two service-level tests in server.test.ts, red with fresh maps per call (mutation checked), green on the instance's maps
- [x] P2 packages/translation/src/core/localize.ts:325-333 — translated text never re-screened (« Écrivez page237 chez gmail » → « page237 at gmail », refused by 14-02 `EMAIL_WORDED`) — fix: run `deps.screen` on the restored translation; if flagged, do not store it, serve original as `skipped`; test with a fake provider returning « at gmail » — fixed: restored text screened, flagged → `failed`, not stored, paused 10 min; guardrails.test.ts « a translation the host's screen flags… » (red first)
- [x] P3 protect.ts:15,35-38 — `CFA` alone, unit-first (`XAF 7500`, `FCFA 7 500`) and full-width amounts not masked — fix: add `CFA` to UNIT, unit-first pattern, corpus cases — fixed: UNIT gains `CFA`, `francs CFA`, `frs CFA`; unit-first pattern (`XAF`, `FCFA`, `F CFA`, `CFA`); digits of any script and ideographic space; 6 corpus cases (red first)
- [x] P3 protect.ts:73-78,108 — ISBN-10 exemption lets ~5.5 % of spaced 10-digit numbers through (`Tel 07 92 40 81 28`) — fix: same rule as 14-02 (ISBN-10 only after « ISBN » or as hyphenated groups) — fixed: ISBN-10 spared only after « ISBN » (`LABELLED_ISBN_10`, as 14-02); corpus « Tel 07 92 40 81 28 » masked, « ISBN-10 : 207036822X » spared (red first)
- [~] P3 — obfuscated phones (« 699 12 et 34 56 », « 5O », « l2 », spelled digits) pass screen and mask — fix: record the known limit in Decisions — recorded in Decisions as an accepted known limit
- [x] P3 plan.md:31 — criterion 1 behaviour changed in the API (contact text = `skipped`, never translated) and Pipeline order omits the screen and failed-restore pause — fix: Decisions line + traceability row 1 note — fixed: Decisions (criterion 1 in the API, pipeline order with screen and pause) + traceability row 1
- [x] P3 protect.ts:209-211 — `onlyProtected` counts entity escapes (`&amp;`) as text → paid call for nothing — fix: ignore escapes; test — fixed: `onlyProtected` reads the masked text unescaped; protect.test.ts case (red first)
- [x] P3 translation-switch.service.ts:31-36 vs 73 — an `isEnabled` read started before `setEnabled` can write the old value back into the 30 s cache — fix: generation counter or drop stale writes; test or correct the comment — fixed: generation counter; translation-switch.service.spec.ts race case (red first)
- [x] P3 usage.e2e-spec.ts:77 — « never reaches the provider » inferred from no register row — fix: add a provider spy — fixed: the e2e reads the fake provider and asserts no call
