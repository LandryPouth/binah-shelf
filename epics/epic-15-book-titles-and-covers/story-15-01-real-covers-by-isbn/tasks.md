# Tasks — Story 15-01

## Status: in-progress

## Pre-Implementation

- [x] Epic 12 landed on `develop` (12-07's checks run on the new messages)
- [x] Read `spec.md`, `plan.md`, the epic index (owner decisions 3 and 4), `docs/product/business-rules.md` P4–P5

## Implementation

- [x] Migration `edition_cover` (table `EditionCover` keyed by ISBN-13, `Listing.useEditionCover`; see plan Decisions) with rollback and its test
- [x] Cover port, Open Library adapter, fake, budget (red tests first)
- [x] `GET /v1/seller/editions/cover` and the relaxed publish rule (`PHOTO_REQUIRED` unless a kept `FOUND` cover)
- [x] The card picture rule in one function, used by `bookCards` and the search CTEs
- [x] Web: listing form, card, offer image order, book page header, attribution, Open Graph
- [x] Admin « Retirer cette couverture » with audit
- [x] `docs/product/business-rules.md` P4 and `docs/product/data-sources.md`

## Validation

- [x] Commands of `plan.md` green, through `binah-heavy ai-flow verify --story`

## Human to-do

- [ ] (before: deploy) Set `OPEN_LIBRARY_CONTACT=landryp.dev@gmail.com` on the API host (the run sets it in `.env.example` and the local `.env`)
- [ ] (later) A lawyer's opinion on showing edition covers: later, not blocking while the sources are free and open (owner, 13/12)

## Result

- Verify (`TEST_DATABASE_URL=<binah5_test> heavy ai-flow verify --story …`): first run red (dependency rule `images-via-listings-only`: `catalog/covers` reached `common/images`), fixed in 4ce98b0; second run green (typecheck, test, lint, lint:deps). Coverage: evidence only (no lcov report). Later commits (ffbf795, e097f0c) were checked with targeted tests (API e2e covers, home, search, books: 85; web: 209) and typecheck/lint, not by a new verify.
- Browser check (`binah-heavy binah-serve` on binah5_test, cdt, 390 and 1440 px). The API ran with `CLOUDINARY_CLOUD_NAME=demo` and the covers were Cloudinary demo images (`cld-sample-5`, `sample`) seeded as FOUND: no request to Open Library or to our Cloudinary. The browser used `s1501.localhost`, because another session's cookies on 127.0.0.1 were signing it out.
  - Book page, both widths: the cover in the header, alt « Couverture de « … » », og:image the cover, « Couverture : Open Library » → openlibrary.org/isbn/9782490155000 (new tab); the offers keep their own photos. Admin with a confirmed email: « Retirer cette couverture », its dialog opened and was cancelled; the removal was not confirmed because it would call Cloudinary destroy on the demo cloud (covered by the e2e and web tests).
  - Search card, both widths: the cover. **Found and fixed:** the card still said « Photo de l'exemplaire » / « Photo » on the cover (ffbf795, `photoIsCover`).
  - Listing form: ISBN 9782266261548 → « Couverture de l'édition », « Utiliser cette couverture » checked, « Elle compte pour une des 6 photos », « Ajoutez des photos de votre exemplaire » (1440 and 390). Published with the cover alone → 201, copy PUBLISHED with `useEditionCover` and no photo. Unchecked → « Ajoutez au moins une photo de votre exemplaire. », nothing sent (checked at 1440; at 390 the clicks under touch emulation were unreliable and the servers had stopped). **Found and fixed:** the preview called the cover « Photo de l'exemplaire » (e097f0c).
  - Not checked in the browser: the 5-photo limit with the cover (it needs real uploads; covered by `listing-photos.test.tsx`).

