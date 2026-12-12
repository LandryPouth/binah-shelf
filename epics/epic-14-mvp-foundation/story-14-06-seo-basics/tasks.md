# Tasks — Story 14-06

## Status: done

## Pre-Implementation

- [x] Story 12-01 landed on `develop`
- [x] Read this story's `spec.md`, `plan.md`, the epic index (Porting rules) and the bethl sources

## Implementation

- [x] Port `seo.ts` and `json-ld.tsx` with their tests (red first)
- [x] `robots.ts`, `sitemap.ts` (API endpoint if needed), noindex on private layouts
- [x] Book and shop metadata, JSON-LD, alternates

## Validation

- [x] Commands of `plan.md` green, via `flock … heavy` (verify 2026-12-12T01-08-35-970Z: typecheck, test, lint, lint:deps)

## Human to-do

- [ ] (before: deploy) Set `NEXT_PUBLIC_SITE_URL` (the production address, no trailing `/`) on the production web deployment (Vercel, `VERCEL_ENV=production`): without it the production build of `/robots.txt`, `/sitemap.xml` and every book or shop page fails instead of publishing localhost addresses
- [ ] (later) Register the production domain in Google Search Console and submit `/sitemap.xml` (epic 13)

## Result

- API: `GET /v1/sitemap/books` (every book an approved shop ever published: in stock, sold out or withdrawn; never a draft, never a pending shop's only book) and `GET /v1/sitemap/stores` (approved shops), paged by slug cursor, slug and `updatedAt` only.
- Web: `/sitemap.xml` (home, search, books, shops, in fr and en with alternates; the static pages when the API is down or errors midway), `/robots.txt` by deployment (preview/local: `Disallow: /`; production: private paths in both locales + sitemap; production without `NEXT_PUBLIC_SITE_URL` fails loudly), noindex on every private layout (a spec fails if a new gated layout forgets it), canonical + hreflang (fr, en, x-default) + Open Graph on book and shop pages, `Book`/`BookStore` JSON-LD escaped against `</script>`.
- Verify green on the final tree (typecheck, test, lint, lint:deps). Targeted: web SEO tests 75/75, `sitemap.e2e-spec.ts` 4/4.
- Browser check (cdt, new page, servers inside one `heavy`, then stopped and the page closed; local dev, `NEXT_PUBLIC_SITE_URL` unset so addresses use `http://localhost:3000`):
  - `/robots.txt`: `User-Agent: *` / `Disallow: /` (not production, as intended).
  - `/sitemap.xml`: 76 `<url>`, 152 hreflang alternates; home, search, books (`une-vie-de-boy` listed) and shops in both locales.
  - `/fr/books/une-vie-de-boy`: title « Une vie de boy, Ferdinand Oyono », canonical `/fr/books/une-vie-de-boy`, hreflang fr / en / x-default (= fr), no robots meta, og title/description/url/image/type=book, one JSON-LD: `Book`, `AggregateOffer` XAF 2000–4500, offerCount 3, InStock. No console error.
  - `/fr/forgot-password`: `noindex, nofollow`. `/fr/stores/feuillets`: no robots meta, canonical, JSON-LD `BookStore`, no console error. `/en/cart` signed out: 307 to `/en/login?next=%2Fen%2Fcart`.
- Criterion 3 in the browser (review round 1; cdt, new page, web server alone inside one `heavy`, `API_URL` on a port nothing listens on, then stopped and the page closed): `/sitemap.xml` answers 200 in 8 s with the 4 static addresses (`/fr`, `/en`, `/fr/search`, `/en/search`) and their 12 alternates (fr, en, x-default); the server log shows the « sitemap: … cut short » warnings. Console: only Chrome's own XML viewer / extension noise (`getContext is not a function`, a 404 favicon), nothing from the app.
- Closure (after merging develop e92ff30, 07-04 checkout: its new `/checkout` layout gets the noindex metadata): verify green on the merged tree (`2026-12-12T12-51-40-651Z`, typecheck, test, lint, lint:deps); `pnpm --filter web build` green (first try). The suite's one red on the way was `my-books.e2e-spec.ts` cleanup (editions a test store proposed on a book outside its prefix), fixed in 6bc7767, test-only.
- Review round 1 (PASS, STANDARD): sitemap reads stop at an 8 s deadline (a stuck API no longer hangs the route or the build), a cut-short list is logged, sitemap alternates carry x-default, a book with no offer left gives one `Offer` OutOfStock (no `AggregateOffer` without `lowPrice`), `metadataBase` = the site's address, the cursor takes a numbered 100-character slug, a book's `lastModified` follows its latest published copy. `openingHours` kept (spec), search canonical → docs/ideas.md.
- Commits: 81fc403 (feature), 0841b92 (typecheck of `SeoEnv` and the JSON-LD test; comment reworded so the pre-commit marker check never fires).

### Rollback Notes
