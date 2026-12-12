# Epic 12 — Bilingue fr/en

## Intent

- Problem: an English-speaking reader in Buea or Limbe opens Binah Shelf and everything is French: every screen, every server error, every email, and the shops' own words. Nothing lets them choose English, and the API does not know which language an account speaks. *(repo-observed: `apps/web/i18n/request.ts` « Français uniquement pour le MVP », only `apps/web/messages/fr.json` (1 308 keys), no `[locale]` segment, `User` has no `locale`, `ApiError` messages and `common/mail/templates.ts` in French, `<html lang="fr">` in emails; user-stated: owner decision of 11/12/2026, « the app is bilingual fr/en »)*
- Actors: a reader or a seller who reads French or English, often on a phone on 3G; the API, which writes to an account (errors, emails, later WhatsApp); the owner, alone, who turns content translation on or off; DeepL, simulated until the owner adds a key; the CI, which keeps both catalogues whole.
- Success signal: on `/en/…`, the home, search, a book page, the account and the seller space are entirely in English, server errors and emails included; the choice sticks on the account across devices; `<html lang="en">`; a copy's « Défauts à signaler » written in French reads in English with « Traduit automatiquement · Voir l'original » (simulated provider without a key); the owner switches content translation off in `/admin` and the original comes back; the CI goes red on a missing English key or a hard-coded French string. *(user-stated: owner decision 11/12/2026)*
- Appetite: 7 stories.
- No-gos: no machine translation of the interface at runtime (catalogues are written and reviewed); no structured field ever sent to a translator (prices, cities, conditions, dates, ISBN); no endpoint that translates a free text; no third language, no RTL; no translation of the seller's edit forms (they always show the original). Must not change: French stays the default language (a bare `/` with no other signal lands on `/fr`); the per-zone client namespaces of `lib/client-messages.ts`; `formatXaf`'s French output; epic 03's WhatsApp code flow.
- Assumptions:
  - (feasibility, riskiest) moving every route under `app/[locale]/` with both languages prefixed (`localePrefix: "always"`), old unprefixed paths redirected by `proxy.ts`, keeps every guard and redirect working and merges cleanly into the open branches — tested by 12-01.
  - (feasibility) a framework-free `@binah/translation` core, a NestJS `./server` module and a `./react` label can carry DeepL, the memory and the guardrails with no Prisma import in the package, and run fully simulated without a key — tested by 12-04, guardrails by 12-05.
  - (usability) translating by default with a visible label and a per-block « Voir l'original » is understood — tested by 12-04 in the browser at 390 px.

Every design element below was given by the owner on 11/12/2026 (user-stated); what is adapted to this repo is tagged repo-observed.

## Backbone

Backbone: a reader chooses English (it sticks on the account) → the server answers in codes the page says in English → every screen and format is in English → a shop's own words are translated, labelled, original one tap away → the owner controls cost and privacy → the CI keeps it whole

```text
s1
├── s2
├── s3
└── s4
    ├── s5
    └── s6

s7
```

- **s1 is the walking skeleton**, small and early: `/` → `/fr` or `/en` → next-intl routing in `proxy.ts` → `app/[locale]/` layout with `<html lang>` → the language switcher → `PATCH /v1/me` `{ locale }` → `User.locale` → the public home and the shell fully in English. Every other `/en` page still reads French through a shrinking registry (`PENDING_EN_NAMESPACES`) until s3 empties it.
- **s2, s3, s4 run in parallel after s1.** s2 owns the API's error and email copy and the web's `errors` / `validation` namespaces; s3 owns every other namespace of `en.json` and the format module; s4 creates the package and the API `translation` module and touches only the book page's copy row. They share `fr.json` / `en.json` (each its own top-level keys): the second to land merges `develop` first.
- **s5 and s6 run in parallel after s4.** s5 works inside `packages/translation`, `apps/api/src/translation` and `/admin`; s6 inside `shops`, `catalog`'s book summary and their pages. Both migrate (s5: usage register and switch; s6: source-language columns): each picks its migration timestamp when it starts.
- **s7 is its own root.** It starts once s2 and s3 have landed on `develop` (before, the parity test would be red or full of exceptions). s4–s6 landing later must keep it green.
- **Migrations:** s1 `User.locale`; s4 `TranslationMemory`, `Listing.descriptionLang`; s5 `TranslationUsage`, `TranslationSwitch`; s6 `Store.textLang`, `Book.summaryLang`. Pick each timestamp when the story starts, after every landed one. Never edit a landed migration folder.

## Boundaries

One new workspace package and one new API module.

- allowed: `apps/api/src/translation` (new: the host side — Prisma `TranslationStore`, policy, usage register, switch) → `@binah/translation`, `@binah/translation/server`, `identity/public` (admin guard), `audit/public` (the switch is journaled), `prisma`, `common`, the generated client's `client` and `enums`
- allowed: `catalog`, `shops` → `translation/public` only (localise the fields of their read DTOs); `admin` → `translation/public` (switch and usage)
- allowed: `apps/web` → `@binah/translation/react`
- allowed: `@binah/translation/server` → `@nestjs/common` (peer dependency) and `deepl-node` (only in the DeepL adapter, exact version)
- forbidden: `@binah/translation` (any entry) → `apps/*`, `@prisma/client`, `@binah/ui`, `@binah/openapi-client`
- forbidden: core `@binah/translation` `.` → `@nestjs/*`, `react`, any network client
- forbidden: `@binah/translation/react` → `@binah/ui` (no imposed style; labels come from the app's catalogues)
- forbidden: `translation` → any domain module (`catalog`, `shops`, `listings`, `inventory`, `identity` internals…): domains call it, never the reverse
- forbidden: any module → `translation` internals (only `translation/public`)
- forbidden: `apps/web` → DeepL or its key (no `NEXT_PUBLIC_*` key; the web never calls a translator)
- writes: `TranslationMemory`, `TranslationUsage`, `TranslationSwitch` only from `translation`; `User.locale` only from `identity`; each source-language column only from the module that owns its row (`listings`, `shops`, `catalog`)
- enforced by dependency-cruiser: `translation-package-isolated`, `translation-core-framework-free`, `translation-react-unstyled` (12-04), `translation-boundaries`, `translation-public-only` (12-04), a spec that no other module writes the translation tables (pattern of `inventory-writes.spec.ts`, 12-05)

approved by: Landry Pouth (2026-12-11)

## Stories

1. [story-12-01-english-home-and-language-choice](story-12-01-english-home-and-language-choice/spec.md) — walking skeleton: `/fr/…` and `/en/…` (old paths redirected), the home and the shell in English, one accessible switcher, the choice saved on `User.locale` and followed across devices, `<html lang>` right *(STRICT)*
2. [story-12-02-server-codes-and-emails-in-the-reader-language](story-12-02-server-codes-and-emails-in-the-reader-language/spec.md) — the API answers in codes (errors, validation rules) the web says in the page's language; emails come from an API-side catalogue in the recipient's language *(STANDARD)*
3. [story-12-03-every-screen-in-english-with-local-formats](story-12-03-every-screen-in-english-with-local-formats/spec.md) — every remaining screen in English (account, search, seller space, admin), one format module for dates, times and FCFA prices at `Africa/Douala`, `hreflang` on public pages *(STANDARD)*
4. [story-12-04-copy-description-translated-on-the-book-page](story-12-04-copy-description-translated-on-the-book-page/spec.md) — `@binah/translation` is born; a copy's « Défauts à signaler » reads translated on the book page, labelled, with « Voir l'original » and `lang`; DeepL behind a port, simulated without a key *(STRICT)*
5. [story-12-05-translation-guardrails-and-admin-switch](story-12-05-translation-guardrails-and-admin-switch/spec.md) — personal data masked before sending, single-flight, byte batches, quota cut-off, budgets, billed-characters register; the owner's on/off switch and the month's usage in `/admin` *(STRICT)*
6. [story-12-06-shop-texts-and-book-summaries-translated](story-12-06-shop-texts-and-book-summaries-translated/spec.md) — a shop's tagline and « À propos » and a book's summary read translated on the storefront, the shops list and the book page, with their source language stored *(STRICT)*
7. [story-12-07-ci-catches-missing-and-hardcoded-text](story-12-07-ci-catches-missing-and-hardcoded-text/story.md) — the CI goes red on a missing key, a different ICU argument, an API code without its message, or hard-coded French *(FAST)*
8. [story-12-08-orders-and-confirm-word-bilingual](story-12-08-orders-and-confirm-word-bilingual/story.md) — an order's zone, delay and pickup slot, and the account-deletion word, in the reader's language (owner, 12/12: « la plateforme doit être bilingue »); after 12-03 *(STANDARD)*

## Context Strategy

- Default execution mode: `STANDARD`. s1, s4, s5 and s6 are `STRICT`: migrations (all four), every route moved (s1), a new external integration with cost and personal data (s4, s5), an admin control (s5).
- Scout pre-step: s1 (every route group, `proxy.ts`'s matcher and guards, `lib/navigation.ts`, `lib/session.ts`'s `next` redirects, `lib/client-messages.ts`, the API rewrite of `/api/v1`) and s4 (the book page's offer row, `catalog/book-page.ts`, the `common/phone-messages` adapter pair as the model of « simulated until configured »).
- Read before writing (ctx7, never from memory): next-intl 4 routing with `localePrefix: "always"` in Next 16's `proxy.ts`, `setRequestLocale` and static params (s1); `deepl-node`'s current major (`DeepLClient`), its error classes, request size limit, `show_billed_characters`, quota error (s4, s5); NestJS `ConfigurableModuleBuilder` (s4).
- Patterns in the repo:
  - per-zone client namespaces: `apps/web/lib/client-messages.ts` (`CLIENT_NAMESPACES`, `pickMessages`) and `__tests__/client-messages.test.ts`: every English key follows the same zones;
  - an adapter « simulated until configured »: `common/phone-messages/{phone-code-sender,dev-phone-code-sender,whatsapp-cloud-code-sender,phone-messages.module}.ts` (half a configuration refused, dev sender refused in production);
  - the error shape: `common/errors/{api-error,validation,all-exceptions.filter}.ts` (`{ code, message, details }`, `details` = `{ field, rules }[]` for validation);
  - emails: `common/mail/{templates,mail-sender,deliver-later}.ts`, `identity/account-emails.service.ts`, `shops/shop-decision-mail.ts`;
  - money: `formatXaf` / `xafDigits` of `packages/shared/src/money.ts`;
  - a module's public seam and its dependency-cruiser rules: `.dependency-cruiser.cjs` (`*-boundaries`, `*-public-only`), `inventory-writes.spec.ts`;
  - admin pages: `apps/web/app/(admin)/admin/*`, `components/admin/admin-nav-links.tsx`, `@Roles` routes in `apps/api/src/admin/*`, journal through `audit/public`;
  - UI: `packages/ui` (shadcn only, ui-rules.md): `ToggleGroup` / `RadioGroup` for the switcher, `Switch` for the admin control, `Button` `bare` for « Voir l'original ».
- Boards: no board draws English; every English screen is its French board with the text swapped. The switcher sits where board Compte draws « Langue » (if absent, in the account menu and the footer, recorded in 12-01's Decisions).
- Test database: the shared `binah_test`. Full suites and `ai-flow verify` run under `flock ~/.cache/binah-test-db.lock heavy …`. Dev database `binah`.
- Shared generated files: `apps/api/openapi.json`, `packages/openapi-client/src/schema.ts`. On a conflict, take either side, then `pnpm run generate:api`. In `fr.json` / `en.json`, each story adds its own top-level keys (`language` 12-01, `errors` / `validation` 12-02, `translation` 12-04, `adminTranslation` 12-05).
- Heavy operations (suites, verify, build, push, dev servers, commits whose hook runs the tests) go through `heavy`.

## Human prerequisites

- **DeepL API key** (Human to-do of 12-04): the owner created a DeepL API Free key on 2026-12-11; it is in the local `apps/api/.env` as `DEEPL_API_KEY` (never written in a file of the repo). Tests always use `FakeTranslationProvider`; development and the pilot use the real Free key once 12-05 (masking, budgets, switch) has shipped; without `DEEPL_API_KEY` the API starts, content reads in its original with `status: "not-configured"`, and `/admin` shows « Non configurée ». Still open: a Pro key with a signed DPA before any private content is ever translated (none in this epic), and a monthly cap on the key.
- **English copy review** (Human to-do of 12-03): read a sample of English screens (home, book page, checkout words, seller « Mes livres »).

## Dependencies on other epics

- Epics 01–06 are on `develop`. Branches `story-07-01-add-to-cart-and-order` and `story-07-03-delivery-and-pickup-settings` are open, and plans `plan/epic-10`, `plan/epic-11` are unmerged: **s1 moves every route folder** (landing window in `## Exécution`).
- **Epic 11** (planned, runs before epic 10) needs a bilingual home: s1 must land before 11-07 (connected home) starts; from s1 on, every epic-11 story adds its English keys with its French ones (s7 enforces it once landed). Its WhatsApp notifications follow this epic's rule: a `Notification` stores a kind and parameters, never a rendered sentence, and the message language is the recipient's `User.locale` (Meta templates exist per language — epic 11's human to-do). Its request notes can be localised through `translation/public` once both have landed (Plus tard).
- **Epic 10**'s ideas box: same, through `translation/public` once landed (Plus tard). Its admin nav tabs and this epic's `/admin` « Traduction » entry touch `admin-nav-links.tsx`: the second to land merges `develop` first.
- **Epic 07** adds `cart`, `checkout`, `orders` namespaces and API codes: once s1 has landed, they need English keys too.

## Plus tard

- More locales (a third language, `en-GB` vs `en-US` variants); the core stays generic, the list of locales is app config.
- A pre-translation CLI for the catalogues (DeepL fills a new key or locale as « à relire », ICU arguments masked and re-validated by the core).
- Translation on write in a background job (listings, shops), instead of on read with the memory.
- Reader setting « Ne jamais traduire : [langues] » and author setting « Ne pas traduire mes textes »; a seller's own English version, preferred over the machine.
- Book requests (epic 11) and ideas (epic 10) localised through `translation/public`, once those epics have landed.
- Memory purge by last access (180 days) and erasure links entity → hash for account deletion.
- `hreflang` sitemaps and indexing of translated content (SEO).

## Owner decisions (owner, 2026-12-11)

1. **URL shape: every page is prefixed** (`localePrefix: "always"`): `/fr/…` and `/en/…`. Nothing is in production, so no URL needs to be kept. A bare `/` and the old unprefixed paths are redirected by `proxy.ts`, which picks the locale in this order: `NEXT_LOCALE` cookie > the signed-in account's `User.locale` > `Accept-Language` > `fr`. Every link the app sends (emails, later WhatsApp messages) carries the recipient's prefix.
2. **Boundaries approved** as written above.
3. **Content translation on read, server-side, through the memory**: each text is sent to the provider once per target language, ever; translation on write stays Plus tard.
4. **Switch off by default** in production code; the owner turns it on in `/admin`. A DeepL API Free key exists (2026-12-11, local `.env` only); development and the pilot use it once 12-05 has shipped; tests keep `FakeTranslationProvider`. Label: « Traduit automatiquement par DeepL · Voir l'original ».

## Exécution

- **12-01 lands after 07-01 and 07-03 have merged on `develop`, and before 11-01 starts** (owner, 2026-12-11). It only moves folders (`git mv`, imports and locale-aware links), so later branches merge `develop` with git's rename detection.

Defaults taken without a question (recorded in the stories' `## Decisions`): English money reads `7,500 FCFA`, French keeps `7 500 F`; English dates `12 Dec 2026`; time zone `Africa/Douala` everywhere; a missing English key on an `/en` page falls back to French only while `PENDING_EN_NAMESPACES` lists its namespace (emptied by 12-03); the API keeps its French `message` for logs and API clients, the web never shows it.

## Readiness

ready — boundaries approved by Landry Pouth and the four decisions answered by the owner on 2026-12-11 (prefixed URLs for both languages, 12-01 after 07-01 / 07-03 and before 11-01, translation on read once per text and language, switch off by default with the Free key in development). Story 12-01 is the first to run.
