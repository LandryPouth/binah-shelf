# Tasks — Story 15-01

## Status: done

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

- [ ] (before: deploy) Set `OPEN_LIBRARY_CONTACT` to the owner's contact address on the API host (`.env.example` holds the placeholder `contact@example.org`; the local `.env` holds the real one)
- [ ] (later) A lawyer's opinion on showing edition covers: later, not blocking while the sources are free and open (owner, 13/12)

## Result

- Verify (`TEST_DATABASE_URL=<binah5_test> heavy ai-flow verify --story …`): first run red (dependency rule `images-via-listings-only`: `catalog/covers` reached `common/images`), fixed in 4ce98b0; second run green (typecheck, test, lint, lint:deps). Coverage: evidence only (no lcov report). Later commits (ffbf795, e097f0c) were checked with targeted tests (API e2e covers, home, search, books: 85; web: 209) and typecheck/lint, not by a new verify.
- Browser check (`binah-heavy binah-serve` on binah5_test, cdt, 390 and 1440 px). The API ran with `CLOUDINARY_CLOUD_NAME=demo` and the covers were Cloudinary demo images (`cld-sample-5`, `sample`) seeded as FOUND: no request to Open Library or to our Cloudinary. The browser used `s1501.localhost`, because another session's cookies on 127.0.0.1 were signing it out.
  - Book page, both widths: the cover in the header, alt « Couverture de « … » », og:image the cover, « Couverture : Open Library » → openlibrary.org/isbn/9782490155000 (new tab); the offers keep their own photos. Admin with a confirmed email: « Retirer cette couverture », its dialog opened and was cancelled; the removal was not confirmed because it would call Cloudinary destroy on the demo cloud (covered by the e2e and web tests).
  - Search card, both widths: the cover. **Found and fixed:** the card still said « Photo de l'exemplaire » / « Photo » on the cover (ffbf795, `photoIsCover`).
  - Listing form: ISBN 9782266261548 → « Couverture de l'édition », « Utiliser cette couverture » checked, « Elle compte pour une des 6 photos », « Ajoutez des photos de votre exemplaire » (1440 and 390). Published with the cover alone → 201, copy PUBLISHED with `useEditionCover` and no photo. Unchecked → « Ajoutez au moins une photo de votre exemplaire. », nothing sent (checked at 1440; at 390 the clicks under touch emulation were unreliable and the servers had stopped). **Found and fixed:** the preview called the cover « Photo de l'exemplaire » (e097f0c).
  - Not checked in the browser: the 5-photo limit with the cover (it needs real uploads; covered by `listing-photos.test.tsx`).
- Review round 1 (PASS, 5 P2 + 8 P3), all fixed (4c38257, 3f11772; see plan Decisions): covers moved to `listings/covers` (gate whole, lint-deps tests, DOGFOODING row); Open Library 403/429 → UNKNOWN, hops checked by hand, 5 MB streaming cap, bytes uploaded, one 8 s deadline, 15 lookups a minute; 10 lookups a minute per seller; takedown 503 when Cloudinary cannot destroy, `publicId` journaled; `photoIsCover` / `coverIncluded` so a kept cover is never « Photo de l'exemplaire »; never stuck past 6 pictures; « Réessayer »; 24 px credit targets; order pages draw the generated cover for a removed cover (`removedCovers`); the owner's address out of committed files.
- Verify after the fixes: first run red (`.coding-flow/runs/2026-12-13T04-52-54-505Z-verify.json`: 5 e2e expectations missing the new `photoIsCover` / `coverIncluded`, fixed in 3f11772); then green (`.coding-flow/runs/2026-12-13T05-18-04-280Z-verify.json`: typecheck, test, lint, lint:deps) on the private test DB binah5_test. A browser-check copy left in binah5_test (shop `verif-1501`, an edition of `ville-cruelle` with ISBN 9782266261548) broke the search e2e's seed count; it was removed from that private DB.
- Not re-checked in the browser after round 1: the cover-named offers, « Réessayer » and the larger credit targets (web tests cover them).
- Rollback: the migration `edition_cover` has `apps/api/prisma/rollbacks/20261213120000_edition_cover.down.sql` (tested); the code reverts with the PR. Without `OPEN_LIBRARY_CONTACT` no cover is looked up (the feature is off).
- Merge of develop (#107 11-08, #108 12-06, #109, #110 16-01) in f6a190da: `orders.service` `toDto` keeps the removed-covers read and 11-08's contact rule; the book-page test keeps 12-06's summary shape plus `picture` / `coverCredit`; `openapi.json` and `schema.ts` regenerated. Verify green after the merge (`.coding-flow/runs/2026-12-13T20-43-41-156Z-verify.json`).
- Live check with the real Open Library (owner's ask, 13/12): « can't hurt me » (David Goggins), ISBN 9781544512273 (Lioncrest 2018, Open Library cover 333×500, above the 250×400 threshold). API served on `binah16_browser` (private copy of the dev DB, this branch's migrations applied to the copy only), seller `test.seller.0703@binah.local` (shop L'Escale), cdt 1440 px. **Not found:** the form answered « La couverture de l'édition n'a pas pu être cherchée pour l'instant. » twice (`{"status":"UNKNOWN"}`, 8035 ms). Cause: from this machine every hop of the chain is slow: covers.openlibrary.org 302 in ~8 s, archive.org 302 in ~18 s, ia800507.us.archive.org 200 in ~10 s; the whole chain took 17–31 s over three curl runs. That is above the one 8 s deadline (`COVER_LOOKUP_DEADLINE_MS`). The app behaved as designed (« unknown, try later », never « no cover »), but under these conditions a seller here never gets a real cover. Nothing was published and nothing was uploaded to Cloudinary. No console errors. Not checked: search card, book page, 390 px, en (they need a cover found).
