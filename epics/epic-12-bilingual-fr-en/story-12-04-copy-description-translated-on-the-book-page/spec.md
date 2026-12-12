# Story 12-04 — A copy's description, translated on the book page

## User Value

An English reader on `/en/books/<slug>` sees, for a French shop's copy, « Light pencil notes on the first pages » with « Traduit automatiquement · Voir l'original » in the page's language; one tap shows the shop's own words, with the right `lang` for screen readers. The shop's text is never changed: its edit form always shows the original. Without a DeepL key, everything works on the original, and tests run on a fake provider.

Walking skeleton of the translation chain: seller writes a description (its language stored) → book page read with the reader's locale → `catalog` asks `translation/public` → `@binah/translation` core (normalise, key, short-circuits) → memory (`TranslationMemory`, Prisma store) → provider port (DeepL adapter or `FakeTranslationProvider`) → DTO `{ value, original, sourceLang, lang, status }` → `@binah/translation/react` label and toggle.

**Must land first:** story 12-01.

## Requirements

- R1 — Package `packages/translation` (`@binah/translation`), three entries:
  - `.` core, framework-free: `normalise(text)`, `memoryKey({ text, sourceLang, targetLang, provider, optionsFingerprint, schemaVersion })` = sha256 hex; short-circuits (empty, no letter `\p{L}`, source = target on the base language); the result shape `Localized = { value, original, sourceLang, lang, status }` with `status` ∈ `original | translated | cached | same-language | not-configured | disabled | failed | skipped`; ports `TranslationProvider` (`translate(texts, { sourceLang?, targetLang, context? }) → { text, detectedSourceLang, billedCharacters }[]`), `TranslationStore` (`getMany(keys)`, `putMany(entries)`), `Clock`, `Logger`; `localize(fields, target, deps)`.
  - `./server`: `TranslationModule.forRootAsync({ useFactory → { provider, store, policy } })` built with `ConfigurableModuleBuilder`, options validated at start-up (a policy is mandatory: locales, fields, timeout); `TranslationService`; `DeepLProvider` (`deepl-node`, current major, exact version: `DeepLClient`, global timeout 4 s through `AbortSignal`, at most one retry on read, typed errors); `FakeTranslationProvider` (deterministic: `[en] <text>`, configurable failures and latency, counts calls).
  - `./react`: `<TranslatedText field={localized} labels={…} />` (the label line « Traduit automatiquement · Voir l'original » / « Voir la traduction », a per-block toggle, local state, no network; `lang` on the shown block: target on the translation, source on the original), `editableValue(localized)` returning `original`. No style imposed: class names passed by the app.
- R2 — API module `apps/api/src/translation` (host): `PrismaTranslationStore` over `TranslationMemory` (key unique, target, translated text, detected source, provider, billed characters, created, last used); `translation/public` exports `ContentTranslation.localize(entries, targetLocale)`; provider chosen by environment: `DEEPL_API_KEY` set → DeepL (outside production only with `TRANSLATION_PROVIDER=deepl`, review round 1); unset → the module starts and every result is the original with `status: "not-configured"` (a warning logged once); the fake only in tests and development (`TRANSLATION_PROVIDER=fake`), refused in production.
- R3 — Source language: migration `Listing.descriptionLang` (`fr` | `en`, nullable); written by `listings` on create and edit from the seller's `User.locale` (else the page's locale); a legacy null is sent as `auto` and DeepL's detected language is stored in the memory (not written back on the listing).
- R4 — Book page: `catalog`'s book page reads the reader's locale (`Accept-Language` the web sends from the URL, only `fr` | `en`, else `fr`) and returns each offer's `description` as `Localized`; the seller's endpoints (`/v1/seller/listings/*`) never go through the module and always return the original.
- R5 — Web: `copy-details.tsx` renders `<TranslatedText>` with labels from a new `translation` namespace (fr and en); nothing on a `status` other than `translated` / `cached` (the original shows, no label).
- R6 — Failures never break the page: timeout or provider error → the original with `status: "failed"`, logged with hash, languages, length, status, latency — never the text.
- R7 — dependency-cruiser rules of the epic's `## Boundaries`.

## Acceptance Criteria

- [x] Given a copy whose description « Notes au crayon sur les premières pages » has `descriptionLang = fr`, and the fake provider, When `/en/books/<slug>` is rendered, Then the offer shows the translation with « Machine translated · Show original » and `lang="en"`; tapping shows the original with `lang="fr"` and « Show translation ».
- [x] Given the same page read twice, When the second read happens, Then the provider is not called again (`status: "cached"`).
- [x] Given `/fr/books/<slug>` for that copy, When rendered, Then the original shows with no label and the provider is not called (`same-language`).
- [x] Given no `DEEPL_API_KEY` and no fake, When the API starts and `/en/books/<slug>` is read, Then the API is up, the original shows without label, and `status` is `not-configured`.
- [x] Given the provider times out after 4 s, When the page is read, Then it renders with the original within the page's budget and `status: "failed"`, and the log line carries no text.
- [x] Given the seller opens that copy in `/en/seller/books/<id>`, When the form loads, Then the description field holds the French original.
- [x] Given `TRANSLATION_PROVIDER=fake` with `NODE_ENV=production`, When the API starts, Then it refuses to start.
- [x] Given the package, When `pnpm run lint:deps` runs, Then the core imports no NestJS, React, Prisma or network client, and nothing in `packages/translation` imports `apps/*` or `@binah/ui`.

## Edge Cases

- A description of digits or emoji only: never sent (`same-language`-like short-circuit `skipped`).
- Two offers with the same text: one memory entry, one provider call.
- Prices, conditions and shop names are never part of the translated text (only `description`).
- The text is escaped before any tag-handling mode; the translated text is rendered as text, never HTML.

## UX Notes

Board Livre / Livre-mobile offer row: the label is a small muted line under the description, the toggle a `Button` `bare` (shadcn); 44 px target on mobile.

## Out of Scope

- PII masking, single-flight, byte batching, quota cut-off, budgets, register, admin switch (12-05); shop texts and book summaries (12-06); search cards (`cacheOnly` comes with 12-06 if needed).
