# Tasks — Story 14-06

## Status: in-progress

## Pre-Implementation

- [x] Story 12-01 landed on `develop`
- [x] Read this story's `spec.md`, `plan.md`, the epic index (Porting rules) and the bethl sources

## Implementation

- [x] Port `seo.ts` and `json-ld.tsx` with their tests (red first)
- [x] `robots.ts`, `sitemap.ts` (API endpoint if needed), noindex on private layouts
- [x] Book and shop metadata, JSON-LD, alternates

## Validation

- [ ] Commands of `plan.md` green, via `flock … heavy`

## Human to-do

- [ ] (before: deploy) Set `NEXT_PUBLIC_SITE_URL` (the production address, no trailing `/`) on the production web deployment (Vercel, `VERCEL_ENV=production`): without it the production build of `/robots.txt`, `/sitemap.xml` and every book or shop page fails instead of publishing localhost addresses
- [ ] (later) Register the production domain in Google Search Console and submit `/sitemap.xml` (epic 13)

## Result

### Rollback Notes
