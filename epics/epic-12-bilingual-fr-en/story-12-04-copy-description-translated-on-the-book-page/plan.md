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
| 5 | timeout | `packages/translation/src/core/localize.test.ts::timeout falls back to original failed`; `apps/api/src/translation/translation.module.spec.ts::log has no text` |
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
