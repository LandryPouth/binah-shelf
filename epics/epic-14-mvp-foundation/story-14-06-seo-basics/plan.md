# Plan — Story 14-06

## Implementation Context

Bethl sources: `apps/web/lib/seo.ts`, `apps/web/components/json-ld.tsx`, `apps/web/app/sitemap.ts`, `apps/web/app/robots.ts`.

Binah targets: `apps/web/lib/seo.ts`, `apps/web/components/json-ld.tsx`, `apps/web/app/sitemap.ts`, `apps/web/app/robots.ts`, `generateMetadata` of the book and shop pages (under `app/[locale]/` after 12-01), the private groups' layouts, `apps/api/src/catalog` (sitemap endpoint if needed), `.env.example` (`NEXT_PUBLIC_SITE_URL`), regenerated OpenAPI.

Execution mode: `STANDARD`. Scout pre-step: no.

## Decisions

- **AggregateOffer from the offers the page shows** (rule P5), never a price the page does not show.
- **Preview deployments are never indexed.**
- **Two public endpoints, `GET /v1/sitemap/books` and `GET /v1/sitemap/stores`** (no list returned slugs and `updatedAt`), one per owning module (catalog, shops) so neither reads the other's tables; shared DTO in `common/sitemap`. Keyset pagination on the slug (`?cursor=` = the last slug, validated as a slug, 1 000 per page; `sitemapPaging.size` in `common/sitemap` is what the e2e lowers to walk the cursor, since a test may not reach into `shops/` internals). Answers only `slug` and `updatedAt`.
- **Which books are listed**: every book with at least one copy ever published (`status` PUBLISHED or WITHDRAWN, `publishedAt` set) in an approved shop, in stock or not (`EVER_PUBLISHED_IN_APPROVED_SHOP`, written in the catalogue's seam `in-stock-copies.ts`, the one place the catalogue reads shops: lint:deps rule `catalog-shops-seam-only`): the page still answers with « Plus aucune boutique ne l'a » and OutOfStock (edge case of the spec). A draft never published, or a book only a pending shop has, is not listed (its page answers, but nothing public points to it).
- **Cap**: 20 000 books and 2 000 shops (2 × 22 000 + 4 static < 50 000 addresses per sitemap file). Past it, `generateSitemaps`, not a bigger cap. The API down or failing midway: the static pages plus what was read, never a 500.
- **robots.txt**: everything closed unless `VERCEL_ENV === "production"` (a preview and a local server are never indexed). Private paths written per locale (`/fr/cart`, `/en/cart`), because a robots rule matches from the start of the path; `/shelf` added to the spec's list (a reader's kept books, private like the cart).
- **`NEXT_PUBLIC_SITE_URL`**: required only when `VERCEL_ENV === "production"` (throws there without it, rather than publishing localhost canonicals); elsewhere `http://localhost:3000`, so CI and local builds need nothing.
- **noindex**: `NOINDEX_METADATA` (`{ robots: { index: false, follow: false } }`, rendered `noindex, nofollow`) on the reader's private layouts (account, cart, orders, shelf), `(seller)/seller`, `(admin)/admin`, `(onboarding)`, `(connexion)` (its pages with their own metadata keep it: `{ ...NOINDEX_METADATA, referrer }`, they said only `index: false` before) and the dev gallery. `/checkout` is not in `develop` yet (story 07-04): `seo-noindex.test.ts` checks that **every** layout rendering `<PrivateSection` exports `NOINDEX_METADATA`, so the checkout layout fails the suite until it has it (whichever of 07-04 and 14-06 lands second adds it). `/login` and `/signup` only redirect to the auth modal: no metadata.
- **Book metadata**: title « {title}, {author} » (messages `seo.bookTitle`), description = the summary as one plain line ≤ 160 characters, else a sentence of the offers the page shows (`seo.bookDescription`, plural on the shops, « dès » the cheapest price), Open Graph image = the cheapest offer's first photo (the page's own header picture, already on Cloudinary), none without photo. `getBookPage` is wrapped in React `cache`: the metadata and the page share one API call.
- **Shop metadata**: alternates and Open Graph added; no Open Graph image: a shop has no banner yet (none in `PublicStoreDto`). JSON-LD `BookStore`: `streetAddress` = the address, else the district; `addressLocality` = the city's name in the page's language; `addressCountry` CM; `openingHours` = « Horaires » as the seller wrote it (free text, not schema.org's `Mo-Sa 09:00-19:00` format: kept as the spec asks, Google may ignore it).
- **Locale of a page**: read from the `[locale]` param (`params.locale`), French when absent (the existing tests render the pages without it).

## Test Plan

- Web Vitest: JSON-LD of a book and a shop (escaping), `robots()` by environment, `sitemap()` with a mocked API (normal and down), noindex on private layouts.
- API e2e if a sitemap endpoint is added: only published books and approved shops.
- Browser: view-source of a book page.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | Book JSON-LD in XAF, escaped | `apps/web/__tests__/json-ld.test.tsx::book aggregate offer` (+ `::a title containing </script> cannot close the tag`, `apps/web/__tests__/book-page.test.tsx::its structured data`) |
| 2 | sitemap content | `apps/web/__tests__/sitemap.test.ts::books and approved shops in both locales` (web, mocked API) + `apps/api/test/sitemap.e2e-spec.ts::lists the approved shops only` (the pending shop is filtered by the API) |
| 3 | sitemap with API down | `apps/web/__tests__/sitemap.test.ts::api down` (+ browser check: `/sitemap.xml` 200 with the API stopped, outside verify) |
| 4 | noindex on private pages | `apps/web/__tests__/seo-noindex.test.ts` (+ browser check of the rendered `<meta name="robots">`, outside verify) |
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

## Review findings

### Round 1 — PASS (STANDARD), HEAD ae6555c — no P0/P1: fix and close without a new reviewer

- [ ] P2 tasks.md Validation — `pnpm --filter web build` never run but ticked — fix: run `flock ~/.cache/binah-test-db.lock heavy pnpm --filter web build`, record it.
- [x] P2 apps/web/lib/sitemap.ts:43-55 — no timeout on sitemap fetches; a cold or stuck API makes /sitemap.xml (or the build prerender) hang to 504 — fix: AbortSignal.timeout / total deadline for readAll; test with a GET that never resolves.
- [~] P3 apps/web/lib/seo.ts:93 — openingHours free text is invalid schema.org — kept: the spec asks for `openingHours` when set; Google only warns on a free-text value. Structured hours (and the schema.org format) belong to a later story on shop hours.
- [x] P3 apps/web/lib/seo.ts:80-86 — AggregateOffer without lowPrice when no offer is left — fix: single Offer OutOfStock (or no offers).
- [x] P3 apps/web/lib/sitemap.ts:31-33 — sitemap alternates lack x-default — fix: add it.
- [x] P3 app/[locale]/layout.tsx — no metadataBase; relative og:image resolves on the request host — fix: metadataBase: new URL(siteUrl()).
- [x] P3 apps/api/src/common/sitemap/sitemap.dto.ts:18 — cursor MaxLength(SLUG_MAX) rejects a freeSlug of 102+ chars — fix: allow SLUG_MAX + 10 (or clamp in freeSlug).
- [x] P3 apps/web/lib/sitemap.ts:52 — a mid-way error yields a truncated 200 sitemap silently — fix: console.warn / ErrorReporter breadcrumb.
- [x] P3 apps/api/src/catalog/sitemap-books.service.ts:20 — lastModified ignores offer/price changes — fix: GREATEST(book.updatedAt, max(listing.updatedAt)).
- [~] P3 search/home canonical missing — later story: noted in docs/ideas.md (canonical + noindex for search facets).
- [x] P3 criterion 3 browser check (sitemap with API stopped) not written up — do it with cdt or write it up.
