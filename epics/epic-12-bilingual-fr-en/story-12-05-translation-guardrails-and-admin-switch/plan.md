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
- **Pipeline order (12-05, as built)**: short-circuits → not configured → switch → memory → single-flight → mask → budget → circuit → byte batches → provider → restore → persist per batch → register. Masking runs before the budget, so the budget counts what DeepL bills (the masked text, tags included), not the raw text.
- **Fail closed**: a switch that cannot be read counts as off (`disabled`); a register that cannot be read sends nothing (`skipped`). Writing the register after a call is best effort (logged), so a paid translation is never lost for a register error.
- **The memory keeps the restored text**, keyed on the original normalised text; `SCHEMA_VERSION` 2 and the DeepL options fingerprint (`tagHandling: xml`) miss every 12-04 entry once, so no entry from before masking is served.
- **A lost tag fails the field** (`failed`, original shown, nothing stored) rather than showing a translation with a hole.
- **Author key `store:<id>`**, `unknown` when a caller names none; a CHECK keeps any other value (a text) out of the register.
- **Connection errors and 5xx count toward the burst** as transient, with 429; a 456 opens until the 1st of next month (UTC); auth and unknown errors do not open the circuit.
- **The reason is asked in the shared `Overlay`**, not `AlertOverlay`: the alert has no body for a field, and putting a textarea in its description would nest it in a paragraph. Same component family: a dialog on desktop, a bottom drawer on a phone.
- **The budget bars are drawn `div`s with `role="meter"`**: the browser's `<meter>` is a native element (ui rules); oxlint's `prefer-tag-over-role` is disabled on that line with the reason.
- **Asking for the state the switch is already in journals nothing**; the row is locked (`FOR UPDATE`) so two admins switching at once are journaled in order.
- **`adminNav.translation` is in French only in `en.json`'s absence**: `adminNav` is still in `PENDING_EN_NAMESPACES` (12-03 translates it); `adminTranslation` is in both languages.

## Test Plan

- Package: masking corpus, single-flight with a slow fake, byte batching and partial failure, circuit on 456 and on bursts, budgets.
- API e2e: register rows, switch (on/off, 30 s cache with a fake clock, journal), admin permissions, no-key state; writes spec.
- Web Vitest: admin panel states (on, off, not configured), reason required.
- Browser: `cdt` at 390 and 1440 px on `/admin/translation`.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | PII masked and restored | `packages/translation/src/core/guardrails.test.ts::the provider receives none of the number, the email or the amount, and the result restores all three`; corpus: `packages/translation/src/core/protect.test.ts::corpus` |
| 2 | single-flight | `packages/translation/src/core/guardrails.test.ts::20 concurrent reads of the same uncached text make one provider call` |
| 3 | byte batches, persist per batch | `packages/translation/src/core/guardrails.test.ts::300 uncached descriptions: each request under the byte limit, and a failed second batch keeps the first` |
| 4 | quota cut-off | `packages/translation/src/core/guardrails.test.ts::after a 456, no call the same month and the field is skipped; next month calls resume` |
| 5 | per-author budget | `packages/translation/src/core/guardrails.test.ts::a shop over its daily budget gets the original, skipped; another shop's copy is still translated`; API: `apps/api/test/translation/usage.e2e-spec.ts::shop over its daily budget: the original, skipped; another shop is still translated` |
| 6 | register | `apps/api/test/translation/usage.e2e-spec.ts::batch writes billed characters: today, that shop, the fake provider; no text in the register` |
| 7 | switch off, journaled | `apps/api/test/translation/admin-switch.e2e-spec.ts::off serves original disabled and journals: on translates, off again serves the original, each change journaled`; 30 s: `apps/api/src/translation/translation-switch.service.spec.ts::reads the row once per 30 s: another instance’s change shows within it` |
| 8 | not configured | `apps/web/__tests__/admin-translation.test.tsx::no key disables switch: « Non configurée » and how to turn it on` |
| 9 | permissions | `apps/api/test/translation/admin-switch.e2e-spec.ts::reader 403 anonymous 401: only an admin reads or flips the switch` |
| 10 | both widths | not done in this run: no admin account in the dev database (Human to-do); the drawer at 390 px is covered by `apps/web/__tests__/admin-translation.test.tsx::on a phone the reason opens in the bottom drawer` |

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

- [ ] P1 packages/translation/src/core/protect.ts:27-31 — phones with dashes (`699-12-34-56`, `+237-699-12-34-56`), U+2011/U+00A0/U+202F separators and a bare `237699123456` reach DeepL — fix: allow `-`, U+2011, U+00A0, U+202F as separators in both phone patterns (keep the `(?<![\p{N}-])` start guard so ISBNs stay unmasked), add `(?<![\p{N}])237[ .-]?[26](?:[ .-]?\d){8}`, add each case to `protect.corpus.ts`
- [ ] P2 packages/translation/src/core/localize.ts:256-260 — single-flight releases the key before `store.putMany` settles, so a read arriving meanwhile pays DeepL again — fix: delete from `inflight` after `putMany` settles (waiters may resolve earlier); regression test with a slow store
- [ ] P2 localize.ts:199-208, budgets.ts — budgets read without reservation, concurrent reads overshoot — fix: per-instance pending characters per author and app, added to `today` in `withinBudget`, released after `register()`; test with two concurrent `localize` on a slow fake
- [ ] P2 localize.ts:265-280, circuit.ts:28-33 — timeouts register 0 billed characters and do not count toward the burst — fix: `TranslationTimeoutError`/aborted → `transient`; on failure register the masked character count
- [ ] P3 protect.ts:43 — `restore()` throws RangeError on `&#99999999;` — fix: guard ≤ 0x10FFFF, return the entity unchanged
- [ ] P3 protect.ts — `7 500 francs`, `7500 frs` not masked — fix: add `francs?|frs?`
- [ ] P3 localize.ts — failed restores re-pay every read — fix: short negative cache per key (or decide and record why not)
- [ ] P3 apps/api/.../prisma-usage-ledger.ts:28-37 — one bad author key drops later rows — fix: write each row independently (or one statement); note widening the CHECK when the account author arrives
- [ ] P3 apps/web/.../translation-panel.tsx:80 — switch cannot be turned off when no key is configured — fix: disable only turning on
- [ ] P3 translation-panel.tsx:122 — rows keyed by shopName (not unique) — fix: key by author key
- [ ] P3 — monthly budget display-only — fix: one line in `## Decisions` (R5, DeepL console limit Human to-do)
- [ ] P3 — `adminNav.translation` missing from `en.json` — fix: add the English key now
- [ ] P3 — `SCHEMA_VERSION` 2 re-bills 12-04 rows once — fix: one line in `## Decisions`
- [ ] P3 R9 write scan misses `"public"."TranslationUsage"` and unquoted table names — fix: widen the pattern
