# Plan — Story 12-04

## Implementation Context

Likely files:
- `packages/translation/{package.json,tsconfig.json,eslint.config.mjs,vitest.config.ts}`, `src/core/*` (`normalise`, `memory-key`, `short-circuits`, `localize`, `ports`, `types`), `src/server/*` (`translation.module`, `translation.service`, `deepl.provider`, `fake.provider`, `options`), `src/react/*` (`translated-text.tsx`, `editable-value.ts`), `src/index.ts`, `src/server/index.ts`, `src/react/index.ts`, plus a contract suite `src/testing/provider-contract.ts`;
- `apps/api/src/translation/{translation.module,prisma-translation.store,translation-policy,translation.config}.ts`, `apps/api/src/translation/public/index.ts`; `apps/api/src/app.module.ts`;
- `apps/api/prisma/schema.prisma` + migration (`TranslationMemory`, `Locale`-typed `Listing.descriptionLang`);
- `apps/api/src/catalog/{book-page,book-page.dto,books.controller}.ts`; `apps/api/src/listings/*` (write `descriptionLang`);
- `apps/web/app/[locale]/(reader)/books/[slug]/copy-details.tsx`, `apps/web/lib/books.ts` (send `Accept-Language`), `apps/web/messages/{fr,en}.json` (`translation`), `apps/web/lib/client-messages.ts` (`translation` in the book page's zone);
- `.dependency-cruiser.cjs`, `apps/api/.env.example` (`DEEPL_API_KEY=`, `TRANSLATION_PROVIDER=`), regenerated OpenAPI files.

Search anchors: `common/phone-messages/phone-messages.module.ts` (environment-chosen adapter, refused in production), `book-page.ts`, `BookOfferDto` / `description`, `listings.service` create/update, `pickMessages`.

Execution mode: `STRICT` (new package and module, migration, new external integration with cost and user content). Scout pre-step: `yes`.

Avoid: `shops`, `Book.summary` (12-06); the guardrails of 12-05 beyond the 4 s timeout and the single retry.

Validation focus: the original is never overwritten (seller endpoints untouched); no key → the API starts; the fake refused in production; logs without text; package isolation rules.

## Technical Notes

- Read `deepl-node`'s current API with ctx7 before writing the adapter (`DeepLClient`, `translateText` options `sourceLang`, `context`, error classes, abort signal); pin the exact version.
- `optionsFingerprint`: provider, model type, formality, tag mode, glossary id, context, schema version — any change misses the memory instead of serving a stale translation.
- The reader's locale reaches the API as `Accept-Language` from the web's server fetch; the API accepts only `fr` | `en`.

## Decisions

- **On read, server-side, with the memory; each text sent once per target language** — owner, 2026-12-11; on write is Plus tard.
- **Tests never call DeepL**: every test uses `FakeTranslationProvider`, even when `DEEPL_API_KEY` is set in the local `.env` (the test setup forces `TRANSLATION_PROVIDER=fake`).
- **Simulated until configured**, like the WhatsApp adapter: no key = `not-configured`, the fake is a test and development tool only.
- **Label without the switch for now**: 12-05 adds the owner's switch and its `disabled` status.
- **`@binah/translation` is built to `dist/`** (tsc, `postinstall` + `build`, turbo `^build`): the API runs on Node 22 without type stripping and its build has `rootDir ./src`, so it cannot load the package's TypeScript. Types point to `dist/*.d.ts`.
- **The toggle is a component prop** of `TranslatedText` (`toggle: ComponentType<ToggleProps>`): the package stays unstyled and never imports `@binah/ui`; the web passes the shadcn `Button variant="bare"` (44 px on a phone) through `components/catalog/shop-words.tsx`.
- **DeepL target `en` is sent as `en-GB`** (the bare `en` target is deprecated); the memory key keeps the site's `en`.
- **`readerLocale` lives in `translation/public`**, not identity: `catalog` may not import `identity` (rule `catalog-no-shelf-no-identity`). The listings write path uses identity's `localeOfAcceptLanguage`, now exported from `identity/public`.
- **Legacy descriptions (`descriptionLang` null) are sent as `auto`**: a French reader's page may call the provider once per such text (then the memory answers `same-language`); the detected language stays in the memory, never written back on the listing.
- **`descriptionLang` is rewritten only when the description is sent** on an edit (a new text, a new language), from the account's language else the page's.
- **Core tests may import the fake provider** of the server entry: `translation-core-framework-free` excludes `*.test.ts(x)` from its `from` (the fake has no framework in it).
- **Tests were written alongside the code**, not each seen red first; the e2e and web tests were run after the implementation.

## Test Plan

- Package (Vitest): memory key stability and option sensitivity, short-circuits, `localize` with the fake (hit, miss, failure, same language), provider contract suite run against the fake; React toggle and `lang`.
- API e2e: book page in `en` with the fake (translated, cached, same-language), without provider (`not-configured`), seller endpoint returns the original, start-up refusal in production.
- Web Vitest: `copy-details` with each status.
- Browser: `cdt` at 390 and 1440 px on `/en/books/<slug>` with the fake.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | translated with label and lang | `apps/web/__tests__/book-page.test.tsx::translated description toggles with lang`; `apps/api/test/translation/book-page-translation.e2e-spec.ts::en reader gets translated description` |
| 2 | second read cached | `apps/api/test/translation/book-page-translation.e2e-spec.ts::second read does not call provider` |
| 3 | French page untouched | `apps/api/test/translation/book-page-translation.e2e-spec.ts::same language never calls provider` |
| 4 | no key | `apps/api/test/translation/book-page-translation.e2e-spec.ts::no provider serves original not-configured` |
| 5 | timeout | `packages/translation/src/core/localize.test.ts::timeout falls back to original failed`; `apps/api/test/translation/book-page-translation.e2e-spec.ts::a provider past 4 s`; `apps/api/src/translation/translation.module.spec.ts::log has no text` |
| 6 | edit form shows original | `apps/api/test/translation/book-page-translation.e2e-spec.ts::seller listing is the original` |
| 7 | fake refused in production | `apps/api/src/translation/translation.module.spec.ts::fake refused in production` |
| 8 | isolation | `pnpm run lint:deps` rules `translation-package-isolated`, `translation-core-framework-free` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; the migration only adds a table and a nullable column (down migration drops them). Nothing is sent to DeepL without a key.

## Review findings

### Round 1 — PASS (privacy / cost / migration) — P1: 0
- [x] P2 apps/api/src/listings/my-listings.service.ts:153-157 (+ apps/web/lib/my-books.ts:159 always sends description) — every save re-stamps `descriptionLang` from the account/browser even when the text did not change — fix: rewrite it only when the tidied text differs from the current one (or is cleared); e2e: PATCH the same description with another Accept-Language keeps the language.
- [x] P2 migration `20261212200000_translation_memory` already applied to the shared dev DB and binah2_test ahead of develop — fix: Rollback Notes / Human to-do line (other worktrees must not `migrate reset`; land 12-04 before another story migrates).
- [x] P2 packages/translation/src/core/localize.ts (bySource loop) — more than 50 uncached texts in one call is refused by DeepL, nothing is stored, every view retries — fix: chunks of ≤ 50, with a test.
- [x] P3 dev `.env` has DEEPL_API_KEY: `pnpm dev` sends real descriptions to DeepL now — fix: outside production use DeepL only when `TRANSLATION_PROVIDER=deepl` is explicit (default fake/off in dev), test; do not edit .env files.
- [x] P3 apps/api/src/translation/prisma-translation.store.ts:17 — one `updateMany` per cache hit (a DB write per page view) — fix: touch `lastUsedAt` only when older than a day.
- [x] P3 .dependency-cruiser.cjs `pathNot` test exception — fix: move the fake provider to `src/testing/` and drop the exception.
- [x] P3 books.controller.ts — no `Vary: Accept-Language` on `GET /v1/books/:slug` — fix: add it.
- [x] P3 toggle a11y — label change + `aria-pressed` both; fallback statuses without `lang` — fix: drop `aria-pressed`; set `lang` from the source when known (else leave).
- [~] P3 no negative cache / single-flight — deferred to 12-05 by the spec.
