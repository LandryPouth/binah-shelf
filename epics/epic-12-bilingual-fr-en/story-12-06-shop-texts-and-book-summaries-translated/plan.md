# Plan — Story 12-06

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` + migration (`Store.textLang`, `Book.summaryLang`), `apps/api/prisma/seed*` (source languages);
- `apps/api/src/shops/{public-stores.service,public-stores.dto,storefront.service,storefront.dto,shop-application.service}.ts`;
- `apps/api/src/catalog/{book-page,book-page.dto,books.service,book-fields.dto}.ts` (summary write path of story 04-07);
- `apps/api/test/translation/*.e2e-spec.ts` (storefront, list, summary);
- `apps/web/components/stores/*`, `apps/web/app/[locale]/(reader)/books/[slug]/book-sheets.tsx`, `apps/web/lib/{stores,books}.ts` (`Accept-Language`);
- `.dependency-cruiser.cjs` (`shops` → `translation/public`), regenerated OpenAPI files.

Search anchors: `about`, `tagline`, `summary`, `PublicStoreDto`, `StorefrontDto`, `BookPageDto`, `TranslatedText`.

Execution mode: `STRICT` (migration on two shared tables; personal-ish texts of shops leave to a third party). Scout pre-step: `no`.

Avoid: `packages/translation` internals (12-05 owns them; a needed change is a stop condition), the admin page.

Validation focus: owner-facing reads untouched; list never calls the provider; source language written by the owning module only.

## Technical Notes

- `cacheOnly` is a `localize` mode of the core (12-04's shape: `mode: "read" | "cacheOnly"`); if 12-04 did not ship it, add it in the core with its test.

## Decisions

- **Lists read the memory only**: a page of 20 shops never waits on, nor pays for, 20 calls; the storefront fills the memory.
- **One source language per shop for both texts**: tagline and « À propos » are written in the same form, by the same person.
- **`cacheOnly` added to the core** (`LocalizeDeps.cacheOnly`, `TranslationService.localize(…, { cacheOnly })`, `ContentTranslation.localize(…, { cacheOnly })`): 12-04 did not ship it. A miss is the original with status `original` (no label); a hit is `cached`; an unreadable memory gives originals. Three lines in `localize.ts`: **12-05 rewrites `localize.ts`** (guardrails, ~300 lines): at the land, re-apply the branch (after the memory read, a miss with `cacheOnly` → `asWritten(…, "original")`, never sent) in 12-05's version, and keep `core/localize.test.ts`'s three `cacheOnly` tests green.
- **12-05 hooks still to wire at the land** (12-05 is not on `develop` yet): 12-05 makes `ContentEntry.author` required (`shopAuthor(storeId)`). Pass `author: shopAuthor(store.id)` for the tagline and « À propos »; a book's summary is no shop's text (shared by every shop selling it): **decided (review 1): the app budget only**, author `unknown` (no shop key, no `book:<id>` key, so 12-05's `ContentAuthor` CHECK `^store:<uuid>$|unknown` is not widened); no app route writes a summary today, so no shop could be billed for one. A future summary writer that belongs to an account revisits it. Criterion 5 (switch off → originals, no label) is then proven by an e2e with 12-05's switch; on `develop` today there is no switch.
- **Policy fields**: `store.tagline`, `store.about`, `book.summary` join `listing.description` in `TRANSLATION_POLICY`; never a shop's name, a title, an author, an address or hours.
- **`textLang` written by `shops` only**: « Ma vitrine » (`PATCH /v1/seller/store`) when the tagline or « À propos » actually changes (the fields `changedFields` keeps), the onboarding form (`POST`/`PATCH /v1/shop-application`) when a tagline is sent that differs from the saved one. The writer's `User.locale`, else the page's `Accept-Language` (`localeOfAcceptLanguage`), as 12-04's `descriptionLanguage`. The journal line (`SHOP_PROFILE_CHANGED`) is unchanged: the language is not a field the seller edits.
- **`summaryLang` has no app writer**: no route writes `Book.summary` today (the sell form of 04-07 sends title and author only; summaries come from the seed). The seed writes `fr` with each summary; a future summary writer must set it. `CHECK Book_summaryLang_with_summary` (no language without a summary), as `Listing_descriptionLang_with_description`. No such CHECK on `Store.textLang` (two texts; « À propos » may be cleared while the tagline stays).
- **No backfill**: existing shops and books keep `textLang` / `summaryLang` null (nothing in production); the provider detects their language on first read, then the memory answers.
- **Store page shows « À propos », else the tagline** (layout of 03-05): that block is `ShopWords` (label + « Voir l'original »). **When the shop wrote both (review 1)**, the tagline also shows in the header card under the facts line, through its own `ShopWords` (its own label and toggle), so criterion 1 holds; a shop with a tagline only shows it once, in « À propos ». The tagline also feeds the page's meta description and JSON-LD (`.value`, the page's language).
- **The texts' language comes from the page, not the browser (review 1)**: « Ma vitrine » (`publishStorefront`) and the onboarding draft (`saveDraft`) send `accept-language: <page locale>` (same-origin `/api` fetch; the proxy forwards it), so an account with no language writing on `/en/seller` stores `en` even with a French browser. 12-04's description writer is out of this story's scope. The three write routes declare the header optional in OpenAPI (`@ApiHeader required: false`).
- **Only a text written now moves `textLang` (review 1)**: clearing « À propos » (the tagline cannot be cleared) keeps the tagline's language.
- **List row (`/stores`) shows the tagline** under the place, one line, through `ShopWordsLine`: the text with its `lang`, and « Traduit automatiquement » when translated, but no « Voir l'original » button, since a button inside the row's link is invalid; the shop's page, one tap away, has it.
- **Public DTO shape**: `PublicStoreSummaryDto.tagline`, `PublicStoreDto.about`, `BookPageDto.summary` become `LocalizedDto | null` (null: no text). Owner reads (`/v1/seller/store`, `/v1/shop-application`, the admin's application) keep strings.
- **A shop text of unknown language carries no `lang` (review 2, accepted).** With no backfill, a shop or book whose `textLang`/`summaryLang` is null and whose read misses the memory comes back `{ status: "original", sourceLang: null }`: the text renders without `lang` and inherits the page's. Guessing a language on the web would be wrong as often as right; the gap closes as reads fill the memory (DeepL detects the source) and with 12-05's switch on. Every known language is set: translated text gets the target, original text its `sourceLang`, the phone's summary teaser included.

## Test Plan

- API e2e: storefront and summary translated with the fake, list `cacheOnly`, seller and admin reads original, switch off, source language written on edit.
- Web Vitest: storefront blocks with each status.
- Browser: `cdt` at 390 and 1440 px on `/en/stores/<slug>`, `/en/stores`, `/en/books/<slug>`.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | storefront translated | `apps/api/test/translation/storefront-translation.e2e-spec.ts::en reader gets tagline and about`; `apps/web/__tests__/stores.test.tsx::translated about toggles`; `apps/web/__tests__/stores.test.tsx::a shop with both texts` |
| 2 | list cacheOnly | `apps/api/test/translation/storefront-translation.e2e-spec.ts::list never calls provider`; `packages/translation/src/core/localize.test.ts::cacheOnly never calls provider`; `apps/web/__tests__/stores.test.tsx::a list row shows its tagline` |
| 3 | summary translated | `apps/api/test/translation/book-summary-translation.e2e-spec.ts::en reader gets summary`; `apps/web/__tests__/book-page.test.tsx::a translated summary shows with its label` |
| 4 | English seller read in French | `apps/api/test/translation/storefront-translation.e2e-spec.ts::en seller text translated for fr reader, form keeps original` |
| 5 | switch off | pending 12-05 (no switch on `develop`): to add at the land, `storefront-translation.e2e-spec.ts::disabled serves originals` |
| 6 | seed (books with a summary) | `apps/api/test/seed-guard.e2e-spec.ts::seed has fr` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; the migration adds two nullable columns (down migration drops them).

## Review findings

### Round 1 — PASS (security / data leak, then spec; fresh reviewer) — 0 P1

- [x] P2 apps/web/components/stores/store-page.tsx:31 — criterion 1 says tagline AND « À propos » show translated with label; the page shows the tagline only when there is no « À propos » — fix: show the tagline in the store header through `ShopWords` (label + original toggle), with a web test for a shop that has both — done: header card shows the tagline when « À propos » exists; `stores.test.tsx::a shop with both texts`
- [x] P3 store.controller.ts:31-32, shop-application.controller.ts:72,95, storefront.service.ts:544, shop-application.service.ts:477-486 — « page's locale » is really the browser `Accept-Language` (same-origin fetch through proxy.ts) — fix: send `accept-language: <page locale>` from `apps/web/lib/seller-store.ts:130` and `shops-client.ts:168` (and 12-04's description writer if it shares the path), with a test — done for both 12-06 writers (`storefront.test.tsx`, `onboarding.test.tsx`); 12-04's description writer left to its own story (same pattern, out of scope)
- [x] P3 apps/api/openapi.json:3111,3179,3639 — `accept-language` header marked required on three routes — fix: `@ApiHeader({ name: 'accept-language', required: false })`, then `generate:api`
- [x] P3 storefront.service.ts:544 — clearing the tagline rewrites `textLang` for the remaining « À propos » — fix: set `textLang` only when a changed field receives non-empty text; test — the tagline cannot be cleared, so the case is « À propos » cleared; e2e red before the fix
- [x] P3 storefront-translation.e2e-spec.ts — no test that a SUBMITTED/SUSPENDED shop is never sent to the translator — fix: 404 and `fake.calls` unchanged — DRAFT, PENDING, REFUSED, CHANGES_REQUESTED (no SUSPENDED status exists)
- [x] P3 apps/api/test/stores.e2e-spec.ts:312-323 — private-field scan reads `.value` only — fix: scan `value` and `original`
- [x] P3 plan.md — author/budget of `book.summary` left open — fix: decide now in `## Decisions` (app budget only, or `book:<id>` key) so 12-05's land does not decide it — app budget only, author `unknown` (Decisions)
- [x] P3 spec.md criterion 6 — « every seeded book has fr » — fix: « every seeded book with a summary »

### Round 2 — PASS (tests / spec, then bypass; fresh reviewer) — 0 P1; round 1 findings all verified fixed

- [x] P3 apps/web/components/storefront/storefront-editor.tsx:96, onboarding/onboarding-flow.tsx:129, app/[locale]/(reader)/stores/page.tsx:27 — page locale wiring untested at the call site — fix: `stores.test.tsx` list test asserts `header["accept-language"] === "en"`; one component test (editor publish or onboarding save under `/en`) asserts the header on the `send` mock
- [x] P3 apps/api/prisma/seed.ts:423-428, test/seed-guard.e2e-spec.ts:139-143 — criterion 6 proven on a copy of the seed loop — fix: `main()` iterates the same `seedWorks()` / shared `seedBookRows()` the test reads
- [x] P3 seed.ts:417-422 — `seedShop`'s doc comment now sits above `seedWorks` — fix: move `seedWorks`/`seedWork` above the comment
- [x] P3 apps/web/components/catalog/shop-words.tsx:69, books/[slug]/page.tsx:165 — no `lang` on a text of unknown language (list miss with `sourceLang: null`; phone summary teaser) — fix: put `lang` on the teaser from `sourceLang` when known; for unknown language, record the accepted trade-off in Decisions (until 12-05 / backfill)
