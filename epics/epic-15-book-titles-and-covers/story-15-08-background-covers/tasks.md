# Tasks — Story 15-08

## Status: planned

## Pre-Implementation

- [ ] Branch from `story-15-07-isbn-first` (or `develop` once 15-01 … 15-07 landed)
- [ ] Read `spec.md`, `plan.md`, the epic index (owner decisions 3, 7, 11 and 12), 15-01's `listings/covers/` and 15-07's publish path

## Implementation

- [ ] Migration `cover_candidates` (enum, `CoverCandidate`) with rollback and its test
- [ ] `EditionCovers.cover` read-and-queue, `PENDING` and `previewUrl` in `CoverAnswer` (red tests first)
- [ ] `CoverFetcher` claim, attempt, retry, terminal states, budget (red tests first)
- [ ] Preview route (red tests first)
- [ ] `CoverPromotion` after commit on the three write routes; the photo rule with a pending cover (red tests first)
- [ ] `CoverSweep` cron under `CRON_LOCK.COVER_FETCH = 13` (fetch, promote, drop, release)
- [ ] Web: the studio's `PENDING` cover box, `useCoverLookup` polling, preview, « Réessayer »
- [ ] Messages fr/en; `docs/product/business-rules.md`, `docs/product/data-sources.md`

## Validation

- [ ] Commands of `plan.md` green, through `heavy ai-flow verify --story`

## Acceptance Traceability

1. 
2. 
3. 
4. 
5. 
6. 
7. 
8. 
9. 
10. 
11. 
12. 
13. Browser check (cdt), recorded in `## Result`.

## Human to-do

- None required to ship (`OPEN_LIBRARY_CONTACT` is already a 15-01 deploy line).

## Result
