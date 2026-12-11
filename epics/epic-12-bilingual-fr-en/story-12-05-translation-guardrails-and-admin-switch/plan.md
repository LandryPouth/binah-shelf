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

## Test Plan

- Package: masking corpus, single-flight with a slow fake, byte batching and partial failure, circuit on 456 and on bursts, budgets.
- API e2e: register rows, switch (on/off, 30 s cache with a fake clock, journal), admin permissions, no-key state; writes spec.
- Web Vitest: admin panel states (on, off, not configured), reason required.
- Browser: `cdt` at 390 and 1440 px on `/admin/translation`.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | PII masked and restored | `packages/translation/src/core/protect.test.ts::corpus` |
| 2 | single-flight | `packages/translation/src/core/localize.test.ts::20 concurrent reads one call` |
| 3 | byte batches, persist per batch | `packages/translation/src/core/batches.test.ts::second batch fails first kept` |
| 4 | quota cut-off | `packages/translation/src/core/circuit.test.ts::456 opens until next month` |
| 5 | per-author budget | `packages/translation/src/core/budgets.test.ts::author over budget skipped other served` |
| 6 | register | `apps/api/test/translation/usage.e2e-spec.ts::batch writes billed characters` |
| 7 | switch off, journaled | `apps/api/test/translation/admin-switch.e2e-spec.ts::off serves original disabled and journals` |
| 8 | not configured | `apps/web/__tests__/admin-translation.test.tsx::no key disables switch` |
| 9 | permissions | `apps/api/test/translation/admin-switch.e2e-spec.ts::reader 403 anonymous 401` |
| 10 | both widths | `cdt` at 390 and 1440 px |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; the migration adds two tables (down migration drops them). Translation falls back to 12-04's behaviour.
