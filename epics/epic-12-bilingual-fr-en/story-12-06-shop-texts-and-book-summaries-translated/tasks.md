# Tasks — Story 12-06

## Status: done

## Pre-Implementation

- [x] Story 12-04 landed on `develop`; otherwise stop (12-05 not required, but if landed its switch applies) — 12-04 on `develop`; 12-05 not yet (see plan.md Decisions)

## Implementation

- [x] Failing e2e: storefront, list `cacheOnly`, summary, English seller — switch off waits for 12-05 (plan.md)
- [x] Migration `Store.textLang`, `Book.summaryLang` (+ rollback); seed; writes in `shops` (`catalog` has no summary writer: plan.md)
- [x] `Localized` fields in the public DTOs; OpenAPI regenerated
- [x] Storefront, list row and summary blocks with `TranslatedText` (`ShopWords`; list row `ShopWordsLine`)

## Validation

- [x] Commands of `plan.md` green: `binah-heavy ai-flow verify` (typecheck, test, lint, lint:deps) — `.coding-flow/runs/2026-12-13T01-10-28-059Z-verify.json`
- [x] `cdt` at 390 px and 1440 px on `/en/stores/<slug>`, `/en/stores`, `/en/books/<slug>` with `TRANSLATION_PROVIDER=fake` — see Result (no dev shop has a tagline or « À propos »: the shop texts are proven by e2e and web tests)

## Human to-do

## Result

- Core: `cacheOnly` (memory only, provider never called); policy fields `store.tagline`, `store.about`, `book.summary`.
- API: migration `20261212235000_shop_and_summary_languages` (+ `prisma/rollbacks/…down.sql`); `GET /v1/stores/{slug}` (tagline, about) and `GET /v1/books/{slug}` (summary) localized, `GET /v1/stores` taglines `cacheOnly`, all with `Vary: Accept-Language`; `textLang` written by « Ma vitrine » and the onboarding form; seed writes `fr`.
- Web: store page « À propos » block and book page summary (desktop block and phone drawer) through `ShopWords`; `/stores` rows show the tagline through `ShopWordsLine`; fetchers send the page's language; meta description and JSON-LD read `.value`.
- Tests run (targeted): `packages/translation` `core/localize.test.ts` 24/24, `server/server.test.ts` 14/14; API e2e via `binah-heavy`: `test/translation/*` + `seed-guard` 29/29, `storefront`, `shops`, `stores`, `books`, `contact-guard`, `seller-listings`, `stock-holds`, `my-books` green (two `shops.e2e` cases failed once when run with seven other files, green alone and on rerun); API unit `src/shops src/catalog src/translation` 81/81; web `stores`, `book-page`, `json-ld`, `seo-metadata` 65/65; `pnpm run lint` and `lint:deps` green; `generate:api` up to date. No `ai-flow verify` yet (one per story, at closure).
- Existing tests adapted to the new shape (not weakened): `shops.e2e` and `stores.e2e` expect the tagline as a `Localized` object; `stores.e2e`'s private-field scan now checks each `Localized` field's keys, then scans its text (its own `status` key is a translation status, not the store's).
- Browser (`binah-heavy binah-serve`, `TRANSLATION_PROVIDER=fake`, `cdt`, new tab): `/en/books/les-impatientes` at 1440 px shows `[en] …` summary, « Machine translated · Show original », the toggle shows the French original with `lang="fr"`; at 390 px the « Summary » row's teaser is translated and its drawer has the label and toggle; `/en/stores` and `/en/stores/feuillets` render with no console error. No dev shop has a tagline or « À propos » (read-only query), so their translated rendering is proven by `stores.test.tsx`, not in the browser. The dev database got the additive migration (`prisma migrate deploy`: two nullable columns, one CHECK).
- Merged `develop` (12-05 #100, 12-02, 12-03, 07-07) at d2c9875: `cacheOnly` kept inside 12-05's pipeline (after the switch, as a memory miss → `original`, never claimed in flight nor sent); shop texts carry `shopAuthor(id)`, a book's summary the `unknown` author (app budget only, plan.md Decisions; 12-05's CHECK unchanged); book page price through `formatPrice(locale, …)`.
- Criterion 5: e2e with 12-05's switch off — storefront and list (`storefront-translation.e2e`), book summary (`book-summary-translation.e2e`): originals, status `disabled`, no label, no provider call. `stores.e2e` reads the switch on (its page test expects a detected language), restored after.
- Criteria evidence: 1 `storefront-translation.e2e` + `stores.test.tsx` (label, `lang`, toggle); 2 `storefront-translation.e2e` « list never calls provider » + `localize.test.ts` cacheOnly ×3; 3 `book-summary-translation.e2e` + `book-page.test.tsx` + browser `/en/books/les-impatientes`; 4 `storefront-translation.e2e` « en seller text translated for fr reader, form keeps original »; 5 above; 6 `seed-guard.e2e` « seed has fr » + DB CHECK test.
- Verify: one `binah-heavy ai-flow verify` (green) after a first run failed on `lint:deps` (`stores.e2e` imported the switch id outside `translation/public`; fixed a22cbb5).

### Rollback Notes
