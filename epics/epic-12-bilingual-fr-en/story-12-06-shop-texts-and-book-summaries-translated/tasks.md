# Tasks — Story 12-06

## Status: in-progress

## Pre-Implementation

- [x] Story 12-04 landed on `develop`; otherwise stop (12-05 not required, but if landed its switch applies) — 12-04 on `develop`; 12-05 not yet (see plan.md Decisions)

## Implementation

- [x] Failing e2e: storefront, list `cacheOnly`, summary, English seller — switch off waits for 12-05 (plan.md)
- [x] Migration `Store.textLang`, `Book.summaryLang` (+ rollback); seed; writes in `shops` (`catalog` has no summary writer: plan.md)
- [x] `Localized` fields in the public DTOs; OpenAPI regenerated
- [x] Storefront, list row and summary blocks with `TranslatedText` (`ShopWords`; list row `ShopWordsLine`)

## Validation

- [ ] Commands of `plan.md` green, via `flock ~/.cache/binah-test-db.lock heavy …`
- [ ] `cdt` at 390 px and 1440 px on `/en/stores/<slug>`, `/en/stores`, `/en/books/<slug>` with `TRANSLATION_PROVIDER=fake`

## Human to-do

## Result

- Core: `cacheOnly` (memory only, provider never called); policy fields `store.tagline`, `store.about`, `book.summary`.
- API: migration `20261212235000_shop_and_summary_languages` (+ `prisma/rollbacks/…down.sql`); `GET /v1/stores/{slug}` (tagline, about) and `GET /v1/books/{slug}` (summary) localized, `GET /v1/stores` taglines `cacheOnly`, all with `Vary: Accept-Language`; `textLang` written by « Ma vitrine » and the onboarding form; seed writes `fr`.
- Web: store page « À propos » block and book page summary (desktop block and phone drawer) through `ShopWords`; `/stores` rows show the tagline through `ShopWordsLine`; fetchers send the page's language; meta description and JSON-LD read `.value`.
- Tests run (targeted): `packages/translation` `core/localize.test.ts` 24/24, `server/server.test.ts` 14/14; API e2e via `binah-heavy`: `test/translation/*` + `seed-guard` 29/29, `storefront`, `shops`, `stores`, `books`, `contact-guard`, `seller-listings`, `stock-holds`, `my-books` green (two `shops.e2e` cases failed once when run with seven other files, green alone and on rerun); API unit `src/shops src/catalog src/translation` 81/81; web `stores`, `book-page`, `json-ld`, `seo-metadata` 65/65; `pnpm run lint` and `lint:deps` green; `generate:api` up to date. No `ai-flow verify` yet (one per story, at closure).
- Existing tests adapted to the new shape (not weakened): `shops.e2e` and `stores.e2e` expect the tagline as a `Localized` object; `stores.e2e`'s private-field scan now checks each `Localized` field's keys, then scans its text (its own `status` key is a translation status, not the store's).
- Pending: criterion 5 (switch off) needs 12-05; `author` of each entry once 12-05 lands (plan.md Decisions).

### Rollback Notes
