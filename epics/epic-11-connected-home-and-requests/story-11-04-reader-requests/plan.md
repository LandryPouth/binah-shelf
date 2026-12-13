# Plan — Story 11-04

## Implementation Context

Likely files:
- a migration (request details, `RequestSupport`, photo link, `hiddenAt`) and its rollback file;
- `apps/api/src/requests/{reader-requests.controller,reader-requests.service,request-found.sweep,request-expiry.sweep,request-rules}.ts`;
- `apps/api/src/admin/requests.controller.ts` (hide, audited);
- `packages/shared/src/requests.ts`;
- `apps/api/test/reader-requests.e2e-spec.ts`;
- `apps/web/app/(reader)/requests/page.tsx`, `apps/web/components/requests/*`, `apps/web/messages/fr.json` (`requests`);
- regenerated OpenAPI files.

Search anchors: `readSearchQuery`, the 04-07 suggestion route, `hasStock`, `photo-uploads.service.ts`, `images-via-listings-only`, `audit/public`.

Execution mode: `STANDARD` (11-01's module and boundaries; public anonymous reads; one migration on own tables). Scout pre-step: `no`.

Avoid: `apps/api/src/requests/seller-*` and `/seller/requests` (11-05 runs in parallel); `notifications` internals.

Validation focus:
- anonymity of public lists;
- « found » matching (city, condition, budget, in stock);
- one notification per person;
- `listings` never imports `requests`.

## Decisions

- **Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 11)**: decision 7: published at once, 10 open at most, 60 days, hidden afterwards by the owner (audited).
- **Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 11)**: Every new text exists in French and English (`fr.json` and `en.json`): the owner wants the app bilingual.
- **« Found » by sweep, not by an event from `listings`**: the boundary stays one-way (`requests` reads `catalog/public`). Ten minutes of delay is fine for a book someone waited weeks for.
- **The request photo:** if `listings/public` does not export an upload for other modules, this story exports a narrow `PhotoUploads.forRequest` there rather than giving `requests` the Cloudinary secret (rule `images-via-listings-only`). Recorded in `## Decisions` when done.
- Owner decision 7 (recommended answer): published at once, 10 open per reader, 60 days, hidden by the owner after the fact.
- **The request cover photo (review round 1, replaces the deferral):** the listings' pipeline serves readers too. `PhotoUpload` gains `userId` (a shop's or a reader's, CHECK `PhotoUpload_one_owner`; `storeId` nullable; the reader's account deletion leaves it ownerless, then the cleanup destroys it). Readers sign, confirm and remove at `/v1/request-photos` (`listings`, `JwtAuthGuard`), limits 10 an hour, 20 a day, 3 on no request. `requests` takes the upload in its post's transaction through `RequestPhotos` (`listings/public`, locked `FOR UPDATE`, 400 `PHOTO_NOT_AVAILABLE`), and stores `photoUploadId` (unique, RESTRICT) and `photoUrl` (CHECK both or neither). Closing (60 days) and hiding let the cover go; the daily photo cleanup (on no listing and no request) destroys it. Moderation as listing photos: types, size and sides checked on Cloudinary's report; the owner's hide removes it.
- **Assumption (owner absent 13/12): « Occasion » (`USED`) means second-hand only** — any condition but `NEW`; « Neuf seulement » (`NEW_ONLY`) is `NEW`; « Peu importe » (`ANY`) all. One rule, `conditionFits` in `request-rules.ts`, unit-tested.
- **Assumption (owner absent 13/12): the found line is a snapshot** taken when the request turns `FOUND` (`foundShops`, `foundPriceXaf`, and for one shop its name and copy's condition), kept by a CHECK. « Voir l'offre → » opens the book page (`/books/{slug}`), where every offer shows (rule P5); a request whose book is gone shows the line without the link.
- **Assumption (owner absent 13/12): linking to a book is by slug.** The shared suggestion route (`/v1/search/suggest`) answers book cards by slug, so `POST /v1/requests` takes `bookSlug` (validated, `BOOK_NOT_FOUND` when unknown) and stores the book's id. The suggestions only list books in stock, so a suggestion always reads « Il est déjà en vente : voir »; « Le demander quand même » links the request anyway (the stock may be in another city, condition or above the budget), and the sweep finds it when an offer fits.
- **« vous aussi » without auth on the public list:** `GET /v1/requests` stays anonymous for everyone (no optional auth, one cacheable answer); `GET /v1/requests/mine` adds `supportedIds`, and the page marks those rows. The reader's own rows show their count, never the button (`OWN_REQUEST` 409 server-side).
- **Hidden requests leave every list**, the shops' included: 11-04 adds `hiddenAt IS NULL` to `seller-requests.service.ts` (list and answer), the one-line exception to « avoid seller-* » — criterion 5 says « every list ». « Mes demandes » leaves them out too, and they no longer count in the reader's 10.
- **Sweeps:** expiry daily at 02:00 UTC (lock key 8), found every 10 minutes (lock key 9; key 7 is 15-05's). Found reads the book's offers through a new `catalog/public` `inStockOffersOf` (the book page's own `bookOffers` rule); the update is guarded `WHERE status = 'OPEN' AND hiddenAt IS NULL`, so a request is found and notified once, the requester and each supporter one `REQUEST_FOUND` each, delivered after the commit. Notification kind: `REQUEST_FOUND`, template `request_found` (`WHATSAPP_TEMPLATE_REQUEST_FOUND`).
- **Admin hide** lives in `admin/requests.controller.ts`, journaled through `audit/public` in the hide's transaction (hidden twice: one line). `requests/public` exports `RequestModerationModule` (no controller), so the admin module never registers the readers' or shops' routes (`roles-coverage.spec.ts`).
- **Paging:** keyset on `(supportCount, createdAt, id)` for « Les plus demandés », `(createdAt, id)` for « Récentes », `(foundAt, id)` for « Trouvés », 20 a page, cursor checked part by part (`INVALID_CURSOR`).
- **Assumption (owner absent 13/12): no seeded requests.** A request needs a reader account and the seed creates none (never test accounts); the browser check uses existing accounts on a private copy of the dev database.
- **Assumption (owner absent 13/12): the WhatsApp line of the form is hidden** until 11-03 lands (the spec's own fallback).
- **Rows as rows:** the board's request blocks are drawn as rows with a hairline (UX « Rows, not cards », RULES « no cards »); the form panel is a flat `bg-mist` surface without the board's gradient (flat art, tokens only).
- **Found requests close too (review round 2):** a FOUND request leaves « Trouvés » 60 days after `foundAt` and the daily expiry sweep closes it (found facts cleared, as `BookRequest_found_facts` wants; cover let go). The spec was silent; without it « Trouvés » grows for ever and covers are kept.
- **Hiding discards the cover (review round 2):** the upload is marked DISCARDED in the hide transaction, so `RequestPhotos.take` refuses it on a new request; the daily cleanup destroys it.
- **Preferences by `PREFERENCE_KIND_OF` (review round 2):** `REQUEST_FOUND` → `REQUEST_ANSWERED` (« Réponses à mes demandes »), exported by `notifications/public` for 11-03; written in the epic Boundaries and 11-03's Decisions.
- **Reader photo metadata (review round 2):** not stripped in code — the signed upload uses the shops' preset (04-03), and an incoming transformation would change the signed parameters for every upload and cannot be proven without a real Cloudinary call. Every delivered URL is transformed (`c_limit…/f_auto,q_auto`, metadata dropped); the original stays reachable only if the account allows untransformed delivery. Closed by a Human to-do: « Strict transformations » on the Cloudinary accounts.
- **Rollback keeps the moderation (review round 2):** a hidden request is CLOSED before `hiddenAt` goes (OPEN or FOUND), so it never comes back on the shops' list.

## Test Plan

- TDD: e2e for anonymity, the limit, supports, found matching (in and out of budget, city, condition), expiry, hide and its audit, roles.
- Web Vitest: the form, the tabs and counts, the rows' states.
- Browser: `cdt` at 390 and 1440 px with existing test accounts.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | anonymous list, limit | `apps/api/test/reader-requests.e2e-spec.ts::public list is anonymous; ten open max` |
| 2 | moi aussi | `apps/api/test/reader-requests.e2e-spec.ts::support is idempotent, not on own` |
| 3 | found | `apps/api/test/reader-requests.e2e-spec.ts::found when an offer fits; notifies each once` |
| 4 | expiry | `apps/api/test/reader-requests.e2e-spec.ts::closed after 60 days` |
| 5 | hide | `apps/api/test/reader-requests.e2e-spec.ts::owner hides, audited; reader 403` |
| 6 | boards | `apps/web/__tests__/requests-page.test.tsx::tabs and rows`; `cdt` at 390 and 1440 px |
| 7 | contact guard | `apps/api/test/reader-requests.e2e-spec.ts::details with contact refused, no row` |
| 8 | lock | `apps/api/test/reader-requests.e2e-spec.ts::two expiry sweeps at once: one runs, the other skips` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then run the rollback file in one transaction. It drops `RequestSupport` and the added columns, and deletes the migration's `_prisma_migrations` row. It also deletes the readers' cover uploads and makes `PhotoUpload.storeId` required again: run the daily photo cleanup first (after closing the requests) so their assets at Cloudinary are destroyed, or remove them by hand after.

## Review findings

### Round 1 — FAIL (full story diff; 2 P1)
- [x] P1 apps/api/prisma/rollbacks/20261213200000_reader_requests.down.sql:11-14 — the UPDATE FOUND→OPEN runs before dropping `BookRequest_found_facts`: rollback aborts on any DB with a FOUND request — fix: drop the constraint first; add a FOUND row to the rollback test.
- [x] P1 apps/api/src/requests/reader-requests.service.ts:65-72 — the 10-open cap is bypassed by concurrent posts (`lockActiveAccount` is FOR SHARE) — fix: per-reader advisory xact lock (or FOR UPDATE on User) before the count; test: 9 open, 3 parallel posts → one 201, two 409, 10 rows.
- [x] P2 rollback:31-35 — rebuilds NotificationKind with a hard-coded list (breaks once 11-06 / epic 09 add kinds) — fix: `ADD VALUE IF NOT EXISTS` in the migration; rollback only deletes REQUEST_FOUND rows and leaves the label (commented); test checks rows, not the label list.
- [x] P2 request-sweeps.service.ts:13-14,65-70 — found sweep re-reads the same 500 oldest, request 501+ never checked — fix: select only requests with a fitting in-stock offer in SQL (or a rotating cursor); test 501 non-fitting + 1 fitting.
- [x] P2 spec Requirements — the request cover photo was dropped — fix: build it as plan.md prescribes (`PhotoUploads.forRequest` in listings/public), one photo per request, no real Cloudinary in tests.
- [x] P3 request-sweeps.service.ts:109-116 — double error report — fix: report once.
- [x] P3 request-sweeps.service.ts:105-106 — « chez 2 boutiques : 3 000 F » without « dès » — fix: « dès » form.
- [x] P3 reader-requests.service.ts:146-153 — unsupport refused after found/closed; `/mine` lacks supported requests — fix: document, and return supported requests per spec.
- [x] P3 11-01 answerMessage — a queued REQUEST_ANSWERED still goes out after a hide — fix: null when hidden.
- [x] P3 requests/public/index.ts — RequestSweeps exported only for tests — fix: get it from the app in the test.
- [x] P3 « Les plus demandés » keyset on a changing supportCount — fix: comment it.
- [x] P3 requests-board.tsx:55 — ownIds capped at 100 / stale state after refresh — fix.
- [x] P3 requests-board.tsx:121 — a failed « Voir la suite » hides loaded rows — fix: keep the list, error under it.
- [x] P3 schema.prisma — unrelated reflow — fix: revert the alignment churn.
- [x] P3 tasks.md — Validation boxes out of step — fix.

Round 1 fixes (fixer, 13/12): rollback drops the found CHECK before reopening FOUND rows and keeps the `REQUEST_FOUND` label (migration `ADD VALUE IF NOT EXISTS`; test with a FOUND row); posts serialised per reader by an advisory xact lock (test: 9 open, 3 at once → 201, 409, 409, ten rows); the found sweep pages through every candidate by `(createdAt, id)` (test: 501 non-fitting + 1); request cover built (below); cron errors reported once by `withCronLock`; « dès » / « from » for several shops in `request_found`; `/mine` answers `supported` (any status) and `ownOpenIds`, a support of a found or closed request stays (`unsupport` 404, documented); `answerMessage` null once hidden (notifications e2e); `RequestSweeps` and `FOUND_BATCH` stay in `requests/public` as `PhotoCleanup` is in `listings/public` (tests may import only a module's public seam, `lint:deps`), documented there; the moving-count keyset commented; the board keeps loaded rows on a failed « Voir la suite », re-syncs its ids after a refresh and reads own ids from `ownOpenIds`; the schema's alignment churn reverted.

### Round 2 — PASS (security / bypass; 0 P1)
- [x] P2 apps/api/prisma/rollbacks/20261213200000_reader_requests.down.sql:25-38 — rollback drops `hiddenAt` but hidden rows stay OPEN, so moderated requests reappear to shops — fix: `UPDATE "BookRequest" SET "status"='CLOSED' WHERE "hiddenAt" IS NOT NULL AND "status"='OPEN'` before the drop, say so in the header; migration e2e with a hidden OPEN row expected CLOSED
- [x] P2 REQUEST_FOUND preference mapping unrecorded — spec says the kind uses REQUEST_ANSWERED's preference, 11-03 keys on four kinds only — fix: `preferenceKindOf(kind)` table in notifications (REQUEST_FOUND → REQUEST_ANSWERED) consumed by 11-03, and a line in the epic index Boundaries
- [x] P3 request-moderation.service.ts:24 — hiding releases the cover but the upload stays READY, so it can be reused on a new request — fix: set the upload DISCARDED in the hide transaction; hide e2e
- [x] P3 reader photo originals may keep EXIF/GPS (public id visible in photoUrl) — fix: strip metadata at upload or confirm strict transformations; record in Decisions
- [x] P3 tasks.md:24 Human to-do — add fr+en template, the half-configured startup refusal when only one of the two WhatsApp template vars is set, optional REQUEST_SUPPORT_ACCOUNT_LIMIT on Render
- [x] P3 rollback test — add a reader PhotoUpload attached to a request; assert PhotoUpload.userId gone and storeId NOT NULL again
- [x] P3 untested rules — reader upload limits 10/h and 20/day; hide releases the cover; markFound never moves a hidden request
- [x] P3 FOUND requests never close (cover kept, « Trouvés » grows) — fix: record as a decision or follow-up (closing FOUND after 60 days like OPEN is the recommended option)

Round 2 fixes (fixer, 13/12): rollback CLOSES hidden requests (OPEN and FOUND) before dropping `hiddenAt`, tested with a hidden OPEN and a hidden FOUND row, plus a reader cover (upload deleted, `userId` gone, `storeId` NOT NULL again); `PREFERENCE_KIND_OF` in `notifications/public` (spec `preference-kind.spec.ts`), epic Boundaries and 11-03 Decisions; hide marks the cover DISCARDED (e2e: reuse refused, cleanup destroys it); reader upload limits 10/h and 20/day tested; a hidden request never turns FOUND (e2e); FOUND closes 60 days after `foundAt` (e2e: off « Trouvés » at once, closed by the sweep); EXIF closed by a Cloudinary Human to-do (see Decisions); Human to-do completed (fr+en, both template vars together, `REQUEST_SUPPORT_ACCOUNT_LIMIT`).
