# Plan — Story 14-06

## Implementation Context

Bethl sources: `apps/web/lib/seo.ts`, `apps/web/components/json-ld.tsx`, `apps/web/app/sitemap.ts`, `apps/web/app/robots.ts`.

Binah targets: `apps/web/lib/seo.ts`, `apps/web/components/json-ld.tsx`, `apps/web/app/sitemap.ts`, `apps/web/app/robots.ts`, `generateMetadata` of the book and shop pages (under `app/[locale]/` after 12-01), the private groups' layouts, `apps/api/src/catalog` (sitemap endpoint if needed), `.env.example` (`NEXT_PUBLIC_SITE_URL`), regenerated OpenAPI.

Execution mode: `STANDARD`. Scout pre-step: no.

## Decisions

- **AggregateOffer from the offers the page shows** (rule P5), never a price the page does not show.
- **Preview deployments are never indexed.**

## Test Plan

- Web Vitest: JSON-LD of a book and a shop (escaping), `robots()` by environment, `sitemap()` with a mocked API (normal and down), noindex on private layouts.
- API e2e if a sitemap endpoint is added: only published books and approved shops.
- Browser: view-source of a book page.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | Book JSON-LD in XAF, escaped | `apps/web/__tests__/json-ld.test.tsx::book aggregate offer` |
| 2 | sitemap content | `apps/web/__tests__/sitemap.test.ts::books and approved shops in both locales` |
| 3 | sitemap with API down | `apps/web/__tests__/sitemap.test.ts::api down` |
| 4 | noindex on private pages | `apps/web/__tests__/seo-noindex.test.ts` |
| 5 | robots by environment | `apps/web/__tests__/robots.test.ts` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
pnpm --filter web build
```

## Rollback

Revert the merge. No migration.
