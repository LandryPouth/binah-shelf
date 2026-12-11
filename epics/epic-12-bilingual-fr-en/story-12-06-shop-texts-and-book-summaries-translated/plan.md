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

## Test Plan

- API e2e: storefront and summary translated with the fake, list `cacheOnly`, seller and admin reads original, switch off, source language written on edit.
- Web Vitest: storefront blocks with each status.
- Browser: `cdt` at 390 and 1440 px on `/en/stores/<slug>`, `/en/stores`, `/en/books/<slug>`.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | storefront translated | `apps/api/test/translation/storefront-translation.e2e-spec.ts::en reader gets tagline and about`; `apps/web/__tests__/storefront.test.tsx::translated about toggles` |
| 2 | list cacheOnly | `apps/api/test/translation/storefront-translation.e2e-spec.ts::list never calls provider` |
| 3 | summary translated | `apps/api/test/translation/book-summary-translation.e2e-spec.ts::en reader gets summary` |
| 4 | English seller read in French | `apps/api/test/translation/storefront-translation.e2e-spec.ts::en seller text translated for fr reader, form keeps original` |
| 5 | switch off | `apps/api/test/translation/storefront-translation.e2e-spec.ts::disabled serves originals` |
| 6 | seed | `apps/api/test/translation/storefront-translation.e2e-spec.ts::seed has fr` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; the migration adds two nullable columns (down migration drops them).
