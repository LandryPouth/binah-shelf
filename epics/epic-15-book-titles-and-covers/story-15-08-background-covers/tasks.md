# Tasks — Story 15-08

## Status: done

## Pre-Implementation

- [x] Branch from `develop` (fae0117d; 15-07 merged)
- [x] Read `spec.md`, `plan.md`, the epic index (owner decisions 3, 7, 11 and 12), 15-01's `listings/covers/` and 15-07's publish path

## Implementation

- [x] Migration `cover_candidates` (enum, `CoverCandidate`) with rollback and its test
- [x] `EditionCovers.cover` read-and-queue, `PENDING` and `previewUrl` in `CoverAnswer` (red tests first)
- [x] `CoverFetcher` claim, attempt, retry, terminal states, budget (red tests first)
- [x] Preview route (red tests first)
- [x] `CoverPromotion` after commit on the three write routes; the photo rule with a pending cover (red tests first)
- [x] `CoverSweep` cron under `CRON_LOCK.COVER_FETCH = 13` (fetch, promote, drop, release)
- [x] Web: the studio's `PENDING` cover box, `useCoverLookup` polling, preview, « Réessayer »
- [x] Messages fr/en; `docs/product/business-rules.md`, `docs/product/data-sources.md`

## Validation

- [x] Commands of `plan.md` green, through `heavy ai-flow verify --story` (2026-12-14 16:22, typecheck, test, lint, lint:deps all ok on `binah_s1508_test`; coverage: evidence only, no lcov report)
- [x] Review round 1 fixes: `binah-heavy ai-flow verify --story` (2026-12-14 18:28, typecheck, test, lint, lint:deps all ok on `binah_s1508_test`; evidence `.coding-flow/runs/2026-12-14T17-28-13-138Z-verify.json`)

## Acceptance Traceability

1. apps/api/test/edition-covers.e2e-spec.ts::story 15-08 criteria 1, 2: the lookup answers PENDING at once and queues one row… (`by-isbn` carries no cover: see Decisions)
2. apps/api/test/edition-covers.e2e-spec.ts::story 15-08 criteria 1, 2: … the cover found is held, nothing uploaded, then FOUND with a previewUrl
3. apps/api/test/edition-covers.e2e-spec.ts::story 15-08 criterion 3: the held image to a seller only, with its type and Cache-Control: private; 401, 403, 404, 400
4. apps/api/test/edition-covers.e2e-spec.ts::story 15-08 criteria 4, 11: a timeout is retried 2 minutes later, then FAILED and UNKNOWN…
5. apps/api/test/edition-covers.e2e-spec.ts::story 15-08 criterion 5: two sellers asking one new ISBN at once, two workers running together: one row, one call to the source; apps/api/test/edition-covers.e2e-spec.ts::story 15-08 review round 1 (P1): a batch outliving its 2 min claim never asks the source twice for one ISBN…
6. apps/api/test/edition-covers.e2e-spec.ts::story 15-08 criterion 6: a FOUND candidate enters the catalogue once a copy keeping it is published (create, edit, draft publish)…
7. apps/api/test/edition-covers.e2e-spec.ts::story 15-08 criterion 7: published with a photo while PENDING, the cover fetched later enters the catalogue…
8. apps/api/test/edition-covers.e2e-spec.ts::story 15-08 criterion 8: PENDING, UNKNOWN or NONE is no picture to publish with; kept, whatever its state (PENDING, FAILED, NONE), it takes one of the 6 places; apps/api/src/listings/listing-pictures.spec.ts; apps/web/__tests__/listing-studio.test.tsx::story 15-08 review round 1 (P1): a copy never keeps a cover box the seller did not see
9. apps/api/test/edition-covers.e2e-spec.ts::story 15-08 criterion 9: a cover in the catalogue answers at once, nothing queued; REMOVED is NONE…
10. apps/api/test/edition-covers.e2e-spec.ts::story 15-08 criterion 10: an image held 7 days with no published copy is dropped by the sweep…
11. apps/api/test/edition-covers.e2e-spec.ts::story 15-08 criteria 4, 11: … each attempt has 60 s; apps/api/src/listings/covers/open-library-covers.spec.ts (fixed host, ISBN-13 only)
12. apps/web/__tests__/edition-cover-polling.test.tsx::useEditionCover while the cover is fetched (story 15-08); apps/web/__tests__/listing-photos.test.tsx::story 15-08: the cover on its way (PENDING)…
13. Browser check (cdt), recorded in `## Result`.

Migration: apps/api/test/migrations/cover-candidates.e2e-spec.ts::creates CoverCandidate with its CHECKs… the rollback drops it…

## Test Exemptions

Story 15-01 assertions changed because 15-08 moves the fetch out of the request and the Cloudinary copy to publish time (owner decision 13/12):

- `edition-covers.e2e-spec.ts` › 15-01 criteria 1 and 2 (lookup FOUND with a Cloudinary URL, NONE/too small/timeout/budget in the request): replaced by the 15-08 criteria 1, 2, 4, 7 tests, which assert the same rules at their new moment (held, then copied at publish; too small at Cloudinary destroyed and NONE).
- 15-01 criterion 3: « without a contact NONE » became UNKNOWN, nothing queued (Decision in `plan.md`).
- 15-01 criteria 4, 6, 8 and 15-07 review rounds 2 and 3: the FOUND cover is seeded in the catalogue (`foundCover`) instead of being written by a lookup; answers gain `previewUrl: null`; rounds 2 and 3 expect PENDING where the lookup used to answer FOUND, the account share rule unchanged.

## Human to-do

- None required to ship (`OPEN_LIBRARY_CONTACT` is already a 15-01 deploy line).
- [ ] (before: later) Drop the private dev database `binah_s1508_dev` (a copy of `binah` made for the browser check; a hook refuses `DROP DATABASE` to agents).
- [ ] (before: later) Delete the Cloudinary dev asset `binah-shelf/covers/9781544512273` and its listing in `binah_s1508_dev` (published during the browser check), if not wanted.
- [ ] (before: later) The test sellers `test.seller.1508a@binah.local` / `test.seller.1508b@binah.local` and their shops `couverture-a` / `couverture-b` live only in `binah_s1508_dev`: they go with it.

## Result

- Tests (targeted, during the run): API e2e edition-covers 18 + migration 1; related e2e isbn-facts, drafts, per-account-limits, cron-lock (60); API units src/listings + src/common (689); web listing-photos + listing-studio (74), edition-cover-polling (6). Full verify: see Validation.
- Browser check (cdt, `binah-heavy binah-serve`, private DB `binah_s1508_dev`, real Open Library + Cloudinary dev):
  - 1440 px fr, seller A, ISBN 9781544512273: Photos step shows the PENDING box (skeleton, « Recherche de la couverture… Vous pouvez continuer. », box ticked), then the held cover through `/api/.../cover/preview` within one poll; book facts filled. Published with a price: `EditionCover` FOUND (333×500, Cloudinary `binah-shelf/covers/9781544512273`), candidate FOUND with its bytes dropped.
  - 390 px en, seller B, same ISBN: the catalogue Cloudinary cover shows at once in Photos, no source call; `/en/search?q=hurt` card shows the same Cloudinary cover.
  - 390 px en, ISBN 9780141439518: PENDING box with « Looking for the cover… You can carry on. ». Open Library answered a network error twice (retry 2 min later, then FAILED → UNKNOWN), as criterion 4 wants.
  - Found and fixed during the check: the skeleton was invisible (same `bg-mist` as its box → `bg-line`); one poll hit a dev proxy `socket hang up`, and the hook turned that into UNKNOWN and stopped polling — a failed poll now keeps PENDING and asks again (new test), and `/cover/state` answers `Cache-Control: no-store` (e2e asserts it).
  - Console: not read (the `cdt` call timed out on the last page); the API and web logs show no error besides the proxy hang-up above. Servers stopped (`done`), tab closed.
- Review round 1 recheck (2026-12-14, after the round 1 fixes; cdt, `binah-heavy binah-serve`, private DB `binah_s1508_dev`, real Open Library with a generic `OPEN_LIBRARY_CONTACT` passed in the environment, Cloudinary dev):
  - 390 px fr, seller A, ISBN 9780061120084 (« To Kill a Mockingbird »): facts « D'après Open Library »; carried on to the copy step, and at Photos the held cover already showed through `/api/.../cover/preview`, box ticked, « Elle compte pour une des 6 photos. ». Condition and price filled, published: `EditionCover` FOUND (332×500, Cloudinary), candidate FOUND with its bytes dropped.
  - 1440 px en, seller B, same ISBN: « From the Binah catalogue », the Cloudinary cover at once in Photos (« Edition cover », « Use this cover »), no source call; `/en/search?q=mockingbird` card shows that cover.
  - Console read on both pages: no error; one Chrome issue « A form field element should have an id or name attribute » (2–3 fields of the studio, not from this story), and Next dev preload warnings.
  - Noted, outside this story: in the 390 px emulation, cdt's click on « Publier sur ma vitrine » did not reach the button (a script click did, and published); `/en/seller/books/new` redirected seller B to `/fr/seller/studio/…`. Servers stopped (`done`), tab closed, no capture kept.

- Review round 2 (PASS, 0 P1): the P2 and four P3 fixed (plan.md Decisions, Review findings). New tests: studio, a change keeping its cover through a 429/500 lookup (red without the fix); draft-rules, a kept cover not found takes one of the 6 places; e2e, kick fetches only its ISBN, a queued row without contact answers UNKNOWN, the sweep's later steps read its run clock (red without the fix). develop merged (11-05 table of contents counted with `CoverCount` in `checkPictures` and `missingFor`; 10-04/10-07 auto-merged); migration `20261214235500_cover_candidates` still sorts last. Targeted e2e edition-covers, listing-photos, drafts, seller-listings, listing-removal green; final verify green (evidence `2026-12-14T18-32-41-499Z`).
- Rollback notes: revert the PR, then run the migration's rollback (`apps/api/prisma/rollbacks/20261214235500_cover_candidates.down.sql`: drops `CoverCandidate` and `CoverFetchStatus`; held images are lost, catalogue `EditionCover` rows stay). Lossy and safe: a lookup only queues again.
