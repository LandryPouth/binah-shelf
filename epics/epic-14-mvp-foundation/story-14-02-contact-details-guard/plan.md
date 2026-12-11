# Plan — Story 14-02

## Implementation Context

Bethl sources: `apps/api/src/common/text-guard/{text-guard,text-guard.cases}.ts`, `text-guard.spec.ts`; `apps/web/lib/plain-text-guard.ts`.

Binah targets: `apps/api/src/common/text-guard/*`, `apps/api/src/common/validation/*` (decorator), `apps/api/src/listings/seller-listings.dto.ts`, `apps/api/src/shops/storefront.dto.ts`, `apps/api/src/common/errors/api-error.ts` (codes), `packages/shared/src/text-guard-cases.ts` (if shared), `apps/web/lib/plain-text-guard.ts`, the seller listing and storefront form components, `apps/web/messages/{fr,en}.json` (`contactGuard`), regenerated OpenAPI.

Execution mode: `STRICT` (refuses seller input: a false positive blocks an honest seller). Scout pre-step: no.

## Decisions

- **The API decides, the web warns**, as in bethl.
- **ISBN, edition years, page counts and prices are allowed**: books are described with numbers; each gets a case.
- **`address` and `district` are not guarded**: a street address legitimately carries numbers.

## Test Plan

- TDD: port bethl's cases first (red on the empty module), then add binah cases (ISBN-10/13, « 352 pages », « 12 000 F », +237 forms, wa.me).
- e2e: listing create/update and storefront save refuse each reason, accept the book-numbers text.
- Web Vitest: the field warning in fr and en; same verdicts as the API on the shared cases.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | phone refused on listing | `apps/api/test/contact-guard.e2e-spec.ts::listing description with a phone` |
| 2 | each reason on storefront | `apps/api/test/contact-guard.e2e-spec.ts::storefront texts` |
| 3 | book numbers allowed | `apps/api/src/common/text-guard/text-guard.spec.ts::isbn, years, pages, prices` |
| 4 | same verdicts | `apps/web/__tests__/plain-text-guard.test.ts::shared cases` |
| 5 | live warning fr/en | `apps/web/__tests__/listing-form-guard.test.tsx`; browser at 390 px |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge. No migration; saved texts untouched.
