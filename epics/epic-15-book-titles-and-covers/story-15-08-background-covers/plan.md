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

### Decisions taken during the run (15-08)

- **Branch from `develop` (fae0117d), not stacked**: 15-07 was merged first.
- **`by-isbn` carries no cover**: 15-07 kept the cover on its own route (`GET /v1/seller/editions/cover`), so criterion 1's « or by-isbn » needs nothing there; the studio asks both routes.
- **One service, `CoverCandidates`, instead of `CoverFetcher` + `CoverPromotion`**: queue, claim, fetch, promote and sweep share the claim (`claimedAt`) and the SQL guard on a published keeper; split, the two would read each other's internals (deep module, rule of three).
- **A kept cover counts toward the maximum of 6 whatever its state, toward the minimum of 1 only when FOUND** (criterion 8; corrected in review round 1, P1: the earlier premise that a hidden box is never ticked was wrong, the draft defaults to `useEditionCover: true`). `coverCountOfIsbn` answers `FOUND`, `KEPT` (an ISBN with a kept box whose cover is queued, failed, none or taken down) or `NONE` (no ISBN); `checkPictures(publish, photos, cover: 'FOUND' | 'KEPT' | 'NONE')`. So a cover found later is never promoted onto a copy that already has 6 photos.
- **The studio unticks a box the seller never saw before « Publier »** (review round 1, P1): no ISBN, or the cover answered `NONE` or `UNKNOWN` → `useEditionCover: false` is saved first (`coverBoxHidden`). While still `LOADING` the choice is left as it is: a catalogue cover answers at once, and unticking it would drop a cover the seller is about to see; the server rule above still bounds it to 6.
- **FAILED answers UNKNOWN once, and that lookup queues it again** (« Réessayer » re-queues): the next lookup reads PENDING.
- **`OPEN_LIBRARY_CONTACT` unset: UNKNOWN and nothing queued** (15-01 said NONE), as planned.
- **The studio shows the box and its checkbox while PENDING** (a `Skeleton` in the cover's place), so the seller decides now; kept, the client counts it toward the 6 (« Ajouter une photo » stops at 5), never toward the 1 (publish waits for a photo or FOUND).
- **A polling route of its own, `GET /v1/seller/editions/cover/state`**: the same answer as the lookup but it never queues nor spends the account's Open Library share, with its own limit (`perUserCoverState`, 30 a minute; the studio polls 15 a minute with the step open). The preview route shares that limit. New env override `COVER_STATE_ACCOUNT_LIMIT` (dev and test only, as the others).
- **`type` stored as `jpeg` / `png` / `webp`** (the source's `CoverImageType`, what `copyCover` takes), not the MIME the plan named; the preview answers `image/<type>` with `X-Content-Type-Options: nosniff`.
- **The promotion runs after the commit through `afterPublishOf(listingId)`** on all four writes (POST, PATCH, « Publier », draft publish): it re-reads the copy and promotes only a PUBLISHED copy that keeps the box. A cover fetched after the publish is promoted by the worker itself (it checks for a published keeper), and the minute sweep catches the rest (a Cloudinary failure).
- **Lookups are not awaited by the request (`kick`)**; tests settle the background work with `CoverCandidates.idle()`.
- **Breaking API change accepted**: `EditionCoverStatus` gains `PENDING`, `EditionCover` gains `previewUrl`; the web is updated in the same change (`generate:api` run, `openapi.json` and the client committed).
- **New error code `COVER_NOT_FOUND`** (404 of the preview), fr and en texts.
- **Open Library's adapter default timeout raised from 8 s to 60 s** (`DEFAULT_TIMEOUT_MS`), the worker's bound; the request never waits on it any more.
- **Each row is claimed again just before its attempt** (review round 1, P1): a batch of 10 attempts of up to 60 s outlives the 2 min claim, so `fetchDue` renews the row's `claimedAt` (`UPDATE … WHERE "claimedAt" = <claim>`) right before asking the source, skips it if another run took it, and settles with the fresh claim. The claim time follows the run's own clock (`now` plus the real time spent).
- **A retry comes 2 minutes after the failed attempt ends** (review round 1, P3): `nextAttemptAt = claim + time spent + 2 min`, not claim + 2 min.
- **Cloudinary refusing the image for good is NONE** (review round 1, P3): a 4xx other than 401, 403, 408 and 429 (`refusedForGood`) ends the candidate `NONE`, never uploaded again; a 5xx, a network error or those four leave it `FOUND` for the next sweep.
- **A copy published with only its held cover, which Cloudinary then finds too small, keeps no picture** (review round 1, P3): the candidate ends `NONE` and the copy shows the generated cover, as a copy published while the cover is `NONE`. Accepted rather than unpublishing a copy the seller already sees on sale; covered by an e2e.
- **The minute sweep re-fetches an image dropped at 7 days while a copy keeping it was being published** (review round 1, P3): a `FOUND` candidate with no bytes, a published keeper and no `EditionCover` goes back to `QUEUED`, so the race repairs itself within a minute.
- **Migration renamed `20261214235500_cover_candidates`** (review round 1, P3: hour 24 does not exist), rollback and migration test with it; it had only been applied on the story's private databases, whose `_prisma_migrations` row was renamed in place.

- Review round 2 (P2): « Publier » unticks a box the seller never saw on no ISBN or NONE; on UNKNOWN (a 429, a 5xx, offline: not an answer) only for a new copy. A change of a published copy keeps its cover through a passing lookup failure; the server still counts a kept cover toward the 6 whatever its state, so nothing can push it past 6. Rejected: a second lookup before publishing (one more request against the shared 10 a minute, for the same outcome).
- Review round 2 (P3): the draft's `missing` reads the same `CoverCount` as `checkPictures` (a kept cover toward the 6 whatever its state, toward the 1 only FOUND). The `before` escape of a copy already past 6 stays publish-only: its change draft may say PICTURES while « Publier » still goes through; accepted (legacy copies at 7 only).
- Review round 2 (P3): `kick(isbn)` fetches only the ISBN its lookup queued; the batch of due rows is the minute sweep's. The sweep reads its own run clock (`now` plus time spent) for each promotion claim and for the 7-day drop. A queued row with no contact set answers UNKNOWN (lookup and polling), never PENDING for ever.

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
| 1 | Lookup answers PENDING at once, one row queued | apps/api/test/edition-covers.e2e-spec.ts::story 15-08 criteria 1, 2 |
| 2 | The worker fetches, holds the image, nothing uploaded, then FOUND with a previewUrl | apps/api/test/edition-covers.e2e-spec.ts::story 15-08 criteria 1, 2 |
| 3 | Preview: the held bytes to a seller only, private cache; 401/403/404/400 | apps/api/test/edition-covers.e2e-spec.ts::story 15-08 criterion 3 |
| 4 | A timeout retried 2 min after the attempt, then FAILED → UNKNOWN | apps/api/test/edition-covers.e2e-spec.ts::story 15-08 criteria 4, 11; apps/api/test/edition-covers.e2e-spec.ts::story 15-08 review round 1 (P3): the retry comes 2 minutes after the failed attempt ends |
| 5 | One row and one source call per ISBN, whatever the workers | apps/api/test/edition-covers.e2e-spec.ts::story 15-08 criterion 5; apps/api/test/edition-covers.e2e-spec.ts::story 15-08 review round 1 (P1): a batch outliving its 2 min claim never asks the source twice |
| 6 | A FOUND candidate enters the catalogue once a keeping copy is published | apps/api/test/edition-covers.e2e-spec.ts::story 15-08 criterion 6; apps/api/test/edition-covers.e2e-spec.ts::story 15-08 review round 1 (P3): Cloudinary refusing the image for good; apps/api/test/edition-covers.e2e-spec.ts::story 15-08 review round 1 (P3): an image dropped at 7 days while a copy keeping it was being published |
| 7 | Published while PENDING, the cover found later enters the catalogue | apps/api/test/edition-covers.e2e-spec.ts::story 15-08 criterion 7; apps/api/test/edition-covers.e2e-spec.ts::story 15-08 review round 1 (P3): published with only its held cover, which Cloudinary then finds too small |
| 8 | No picture to publish with unless FOUND; kept, it takes one of the 6 whatever its state | apps/api/test/edition-covers.e2e-spec.ts::story 15-08 criterion 8; apps/api/src/listings/listing-pictures.spec.ts; apps/web/__tests__/listing-studio.test.tsx::story 15-08 review round 1 (P1) |
| 9 | A catalogue cover answers at once, nothing queued; REMOVED is NONE | apps/api/test/edition-covers.e2e-spec.ts::story 15-08 criterion 9 |
| 10 | Held 7 days with no published copy: dropped by the sweep | apps/api/test/edition-covers.e2e-spec.ts::story 15-08 criterion 10 |
| 11 | ISBN-13 only, fixed host, 60 s per attempt, budget | apps/api/test/edition-covers.e2e-spec.ts::story 15-08 criteria 4, 11; apps/api/src/listings/covers/open-library-covers.spec.ts; apps/api/test/per-account-limits.e2e-spec.ts::cover state and preview across IPs |
| 12 | Studio: skeleton and sentence while PENDING, polling until FOUND | apps/web/__tests__/edition-cover-polling.test.tsx; apps/web/__tests__/listing-photos.test.tsx::story 15-08 |
| 13 | fr/en, shadcn only, browser check 390 and 1440 | Browser check (cdt) recorded in `tasks.md` `## Result` (round 1 recheck: 390 fr, 1440 en, console read) |

## Review findings

### Round 1 — FAIL (sécurité/spec) — 2 P1
- [x] P1 apps/api/src/listings/covers/cover-candidates.service.ts:118-137,123,287 — réservation de 2 min plus courte qu'un lot de 10 récupérations (jusqu'à 60 s chacune) : la réservation expire en plein lot, le cron (`sweep`) ou un `kick` reprend la ligne et Open Library est appelée deux fois pour le même ISBN (critère 5, « two workers never fetch the same ISBN ») — fix: re-réserver chaque ligne juste avant `fetchOne` (`UPDATE … SET "claimedAt"=$fresh WHERE "isbn"=$1 AND "claimedAt"=$claim RETURNING`, sauter si 0 ligne, passer `$fresh` à `settle`) ; e2e de régression : `fetchDue` sur 3 lignes, la première bloquée (`holdNext`), second `fetchDue` à T0+2 min+1 s → un seul appel par ISBN.
- [x] P1 apps/api/src/listings/listing-photos.ts (`pictureCount`), edition-covers.service.ts:196, apps/web/lib/listing-drafts.ts:85 — critère 8 non tenu : une couverture gardée en NONE/FAILED ne compte pas dans le maximum de 6, et le studio envoie `useEditionCover: true` même boîte cachée ; une couverture trouvée plus tard est promue sur un exemplaire à 6 photos (7 images, couverture jamais vue par le vendeur) — fix: côté web, `useEditionCover=false` quand la boîte n'est pas affichée (NONE/UNKNOWN au moment d'écrire) ; côté serveur, la couverture gardée compte dans le maximum quel que soit l'état (spec) ; ne jamais promouvoir sur un exemplaire dont le vendeur n'a pas vu la boîte ; test du critère 8 étendu à FAILED et NONE avec 6 photos ; Decisions corrigé (la prémisse « jamais cochée » était fausse).
- [x] P3 cover-candidates.service.ts:187 — `nextAttemptAt = claim + 2 min` : le réessai part 1 min après l'échec si la tentative a duré 60 s — fix: `done + COVER_RETRY_DELAY_MS`, test.
- [x] P3 cover-candidates.service.ts:239-246 (`promote`) — toute erreur Cloudinary (4xx compris) est `ImageHostUnavailable` : une image refusée pour de bon est ré-uploadée à chaque cron sans fin — fix: distinguer les 4xx (refus définitif → NONE, image gardée détruite) ou borner les tentatives ; test.
- [x] P3 cover-candidates.service.ts:247-254 — exemplaire publié avec la seule couverture en attente, que Cloudinary juge ensuite trop petite : il finit sans image (couverture générée) — fix: documenter dans Decisions et ajouter un test du cas.
- [x] P3 cron d'effacement à 7 jours pendant une publication pas encore validée (course qui se répare au balayage suivant) — fix: le noter dans Decisions (ou relire `PUBLISHED_KEEPER` dans la même transaction si simple).
- [x] P3 apps/api/test/per-account-limits.e2e-spec.ts — `COVER_STATE_ACCOUNT_LIMIT` absent de `LIMIT_VARIABLES` : aucun e2e ne fait jouer la vraie limite 30/min — fix: l'ajouter (31e = 429), comme les autres limites.
- [x] P3 apps/api/prisma/migrations/20261214240000_* — l'heure 24 n'existe pas — fix: renommer en `20261214235500_…` (migration jamais appliquée hors des bases privées de la story ; mettre à jour toute référence, rollback compris).
- [x] P3 critère 13 (navigateur) — vérif faite en 1440 fr et 390 en seulement, console non lue, corrections de 836805f1 non revérifiées — fix: revérifier via `binah-heavy binah-serve` + cdt en 390 fr et 1440 en, console lue, après les corrections ; consigner dans `## Result`.

### Round 2 — PASS (adversarial, relecteur neuf) — 0 P1

- [x] P2 apps/web/components/seller/studio/listing-studio.tsx:359 + edition-cover.tsx:72 + lib/edition-covers.ts:23,32 — un échec de recherche (429, 5xx, hors ligne) donne UNKNOWN, qui décoche la couverture d'une copie déjà FOUND au catalogue (couverture perdue, ou PHOTO_REQUIRED) — fix: décocher seulement sur NONE ou sans ISBN, garder le choix sur UNKNOWN ; test studio (lookup 429/500, « Publier » n'envoie pas useEditionCover:false)
- [x] P3 apps/api/src/listings/drafts/draft-rules.ts:125,133 + drafts.service.ts:410 — `missingFor` ne compte la couverture que FOUND, `checkPictures` la compte KEPT — fix: passer un CoverCount à missingFor, pictureCount pour le maximum
- [x] P3 apps/api/src/listings/covers/cover-candidates.service.ts:336,342 — promote réclame avec un `now` périmé après fetchDue (jusqu'à 10 min) : double envoi possible — fix: horloge fraîche pour chaque promote et pour la purge 7 jours
- [x] P3 cover-candidates.service.ts:124-135 — `kick` prend 10 ISBN d'autres vendeurs, blocage en tête de file — fix: kick ne cherche que l'ISBN qu'il vient de mettre en file, le lot reste au balayage
- [x] P3 cover-candidates.service.ts fetchOne + edition-covers.service.ts cover() — sans OPEN_LIBRARY_CONTACT, une ligne QUEUED reste PENDING pour toujours — fix: répondre UNKNOWN quand la source n'est pas configurée, avant de lire le candidat
