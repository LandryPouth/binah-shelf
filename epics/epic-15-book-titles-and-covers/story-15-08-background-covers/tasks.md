# Tasks — Story 15-08

## Status: in-progress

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

- [ ] Commands of `plan.md` green, through `heavy ai-flow verify --story`

## Acceptance Traceability

1. apps/api/test/edition-covers.e2e-spec.ts::story 15-08 criteria 1, 2: the lookup answers PENDING at once and queues one row… (`by-isbn` carries no cover: see Decisions)
2. apps/api/test/edition-covers.e2e-spec.ts::story 15-08 criteria 1, 2: … the cover found is held, nothing uploaded, then FOUND with a previewUrl
3. apps/api/test/edition-covers.e2e-spec.ts::story 15-08 criterion 3: the held image to a seller only, with its type and Cache-Control: private; 401, 403, 404, 400
4. apps/api/test/edition-covers.e2e-spec.ts::story 15-08 criteria 4, 11: a timeout is retried 2 minutes later, then FAILED and UNKNOWN…
5. apps/api/test/edition-covers.e2e-spec.ts::story 15-08 criterion 5: two sellers asking one new ISBN at once, two workers running together: one row, one call to the source
6. apps/api/test/edition-covers.e2e-spec.ts::story 15-08 criterion 6: a FOUND candidate enters the catalogue once a copy keeping it is published (create, edit, draft publish)…
7. apps/api/test/edition-covers.e2e-spec.ts::story 15-08 criterion 7: published with a photo while PENDING, the cover fetched later enters the catalogue…
8. apps/api/test/edition-covers.e2e-spec.ts::story 15-08 criterion 8: PENDING, UNKNOWN or NONE is no picture to publish with…; apps/api/src/listings/listing-pictures.spec.ts::a PENDING cover counts toward the 6, never toward the 1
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

## Result
