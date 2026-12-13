# Plan — Story 15-08

## Implementation Context

- **Execution mode: `STANDARD`.**
  - No money, no new role, and no personal data.
  - New surfaces:
    - a worker that fetches from 15-01's fixed host;
    - a seller-only route serving stored image bytes;
    - a post-commit upload to Cloudinary;
    - a relaxed-then-tightened photo rule on the publish path.
  - 15-07 (STRICT) already guards the shared facts. This story only moves where and when the cover is fetched and copied.
  - The reviewer checks:
    - the claim and the retry (no double fetch);
    - nothing written to `EditionCover` or Cloudinary from a draft;
    - the photo rule on all three write routes;
    - the preview route's access rules.
  - TDD for: the lookup states, the worker's claim, retry and terminal states, the promotion at publish, and the photo rule.
- **Branch:** born from `story-15-07-isbn-first` (stacked; it needs 15-07's `by-isbn` and its publish path). When 15-01 … 15-07 land, merge `develop` first.
- **Targets:**
  - **Migration `cover_candidates`:**
    - enum `CoverFetchStatus` (`QUEUED`, `FOUND`, `NONE`, `FAILED`);
    - table `CoverCandidate`:
      - `isbn`: PK, CHECK 13 digits;
      - `status`;
      - `attempts`: smallint, default 0;
      - `nextAttemptAt` and `claimedAt`;
      - `sourceId`;
      - `bytes`: `bytea`, CHECK `octet_length` between 1 KB and 5 MB when set;
      - `type`: CHECK among `image/jpeg`, `image/png`, `image/webp`;
      - `width` and `height`;
      - `fetchedAt`, `checkedAt` and `updatedAt`;
      - CHECK FOUND ⇒ `bytes`, `type`, `width` and `height` are set, unless the bytes were dropped (then `bytesDroppedAt` is set);
      - index `(status, nextAttemptAt)`;
    - rollback file and its migration test.
  - **API, `listings/covers/`:**
    - `EditionCovers.cover(isbn)` becomes read-and-queue:
      - `EditionCover` first (`FOUND` → url, `REMOVED` → `NONE`);
      - then `CoverCandidate` (`FOUND` with bytes → `previewUrl`; recent `NONE` → `NONE`; `QUEUED` → `PENDING`; `FAILED` → `UNKNOWN`);
      - anything else is upserted as `QUEUED`, triggers `CoverFetcher.kick()` (not awaited) and answers `PENDING`.
      - `COVER_LOOKUP_DEADLINE_MS` goes away.
    - `CoverFetcher`:
      - `claim()`: `UPDATE … SET claimedAt = now() WHERE isbn IN (SELECT … FOR UPDATE SKIP LOCKED LIMIT n)`, for rows `QUEUED` with `nextAttemptAt <= now()` and no live claim;
      - `fetchOne(isbn)`: 15-05's budget, then 15-01's `CoverSource.find(isbn, AbortSignal.timeout(COVER_FETCH_DEADLINE_MS = 60_000))` and its checks;
      - the outcome is written with a guard: never over `EditionCover` `REMOVED`.
    - `CoverPromotion.promote(isbn)`:
      - reads the candidate;
      - calls `ImageHost.copyCover(bytes, type, isbn, …)` and checks Cloudinary's report as in 15-01;
      - upserts `EditionCover` `FOUND` (the same `WHERE status <> 'REMOVED'` guard; the copy is destroyed if it lost);
      - drops the bytes.
    - `CoverSweep`: `@Cron` every minute under `withCronLock(CRON_LOCK.COVER_FETCH = 13)`. In order:
      1. fetch the claimed queued rows (bounded per run);
      2. promote the `FOUND` candidates of ISBNs that have a published listing keeping the cover;
      3. drop bytes older than 7 days with no such listing, and candidates of `REMOVED` covers;
      4. release claims older than 2 minutes.
    - `GET /v1/seller/editions/cover/preview` streams the candidate's bytes. Role seller, `@Throttle` as the lookup.
  - **API, the publish path** (15-07's publish, `SellerListingsService`, `MyListingsService`):
    - the photo rule reads the cover's state: a kept cover counts toward the minimum only when `FOUND` (catalogue or candidate), and toward the maximum always;
    - after the transaction commits, `CoverPromotion.promote(isbn)` runs, not awaited by the response, when the listing keeps the cover and the candidate is `FOUND`.
  - **Shared:** `CoverAnswer` gains `PENDING` and `previewUrl`; the OpenAPI is regenerated.
  - **Web:**
    - the studio's cover box (`components/seller/studio/*` and 15-01's cover box): the `PENDING` state with a `Skeleton` and `aria-live`;
    - `useCoverLookup` polls every 4 s, then every 15 s, and stops at 3 min; it is aborted when the step closes or the ISBN changes;
    - the preview via `previewUrl`;
    - `UNKNOWN` « Réessayer » queues the fetch again;
    - messages `cover.pending` and `cover.later`, fr and en.
  - **Docs:**
    - `docs/product/business-rules.md`: covers enter the catalogue only when a copy is published;
    - `docs/product/data-sources.md`: Open Library is fetched in the background, at most once per ISBN, then served from our copy.

## Decisions

- **Decision (owner 13/12): the cover is fetched in the background.** The seller never waits for Open Library; the cover appears when it arrives. 60 s per attempt, one retry.
- **Decision (owner 13/12): our catalogue is the backup of the outside source.** A published book keeps its cover (a Cloudinary copy) and its facts (15-07) by ISBN, so later sellers load them from us, and only the first seller pays the outside cost.
- **Decision (owner 13/12): only a published copy writes the catalogue.** Nothing goes to Cloudinary or `EditionCover` from a lookup or a draft. The fetched image waits as a candidate in the lookup cache.
- **The candidate lives in its own table, `CoverCandidate`, not in 15-07's `IsbnFacts`.** Both are the lookup cache keyed by ISBN and are read by the same `by-isbn` route. A cover can be found while the facts are `NONE` (and the other way round), and the bytes have their own life (7-day drop). One row with two statuses would mix them.
- **The bytes are stored in Postgres (`bytea`, ≤ 5 MB), not in a temporary Cloudinary folder.** The owner's rule is « nothing to Cloudinary before publish ». A cover is ~50–300 KB, and the 7-day drop bounds the table.
- **The preview goes through our API, never through Open Library's URL.** The epic's no-go is no live call to Open Library from a browser. It also keeps the seller's address away from the outside host.
- **No queue library.** A table with a claim (`FOR UPDATE SKIP LOCKED`), an in-process kick and a cron sweep under 14-04's lock is enough at Binah's volume, and it survives restarts.
- **Assumption (unconfirmed): a pending cover does not count toward the minimum of one picture.** A copy with no photo needs a `FOUND` cover to publish, so a cover that ends `NONE` never leaves a copy with zero pictures. Recommended over « publish now, picture later ».
- **Assumption (unconfirmed): an unset `OPEN_LIBRARY_CONTACT` answers `UNKNOWN`, not `NONE`** (a change from 15-01). `UNKNOWN` is « try later » and stores nothing; `NONE` would claim nobody has the cover.
- **Assumption (unconfirmed): timings.** 60 s per attempt, one retry after 2 min, polling every 4 s then 15 s and stopping at 3 min, candidate bytes dropped after 7 days, claims released after 2 min, a sweep every minute.
- **Assumption (unconfirmed): existing `EditionCover` `FOUND` rows written by 15-01 at lookup time stay.** There is no production yet, so the rows live only in dev databases; no clean-up migration.
- **Assumption (unconfirmed): `CRON_LOCK.COVER_FETCH = 13`.** Keys 6–12 are taken by stories in flight.

## Test Plan

- **Unit:**
  - `EditionCovers.cover` in every state, with a fake clock: catalogue, candidate, queued, failed, recent and expired `NONE`, `REMOVED`.
  - `CoverFetcher`: claim and skip-locked with two workers on one ISBN; retry, `FAILED`, `NONE`; the budget spent with no attempt counted; the 60 s bound.
  - `CoverPromotion`: one upload; the `REMOVED` guard; a Cloudinary failure leaves it for the sweep.
- **API e2e:**
  - the lookup answers `PENDING` fast, with the fake source counting calls;
  - the preview route: 200, 401, 403, 404, 400;
  - publish on all three routes: promotion after commit, nothing from a draft;
  - the photo rule (`PHOTO_REQUIRED` while pending, 6 photos with the box kept);
  - a second seller gets the catalogue cover with no call.
- **Migration test:** up, rollback, up.
- **Web Vitest:** the `PENDING` skeleton and sentence; polling with fake timers turning `FOUND`; the stop at 3 min; « Réessayer »; no native element; fr/en.
- **Browser check** (cdt, 390 and 1440 px, fr and en): criterion 13, on a private copy of the dev DB, with one real Open Library fetch in the running app.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1–12 | | see `tasks.md` |
| 13 | browser check | see `tasks.md` |
