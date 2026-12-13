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
- **Assumption (owner absent 13/12): the request cover photo is deferred.** No criterion asks for it, and the photo pipeline (`listings/photo-uploads.service.ts`) is bound to the caller's approved shop: a reader upload needs a new `listings/public` seam, its moderation and its clean-up, a story of its own. The form shows no photo field; the follow-up is in the epic's `## Follow-ups`. The migration adds no `photoId`.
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

Revert the merge, then run the rollback file in one transaction. It drops `RequestSupport` and the added columns, and deletes the migration's `_prisma_migrations` row. Request photos left in Cloudinary are removed by the daily photo cleanup once unreferenced.

## Review findings

### Round 1 — FAIL (full story diff; 2 P1)
- [ ] P1 apps/api/prisma/rollbacks/20261213200000_reader_requests.down.sql:11-14 — the UPDATE FOUND→OPEN runs before dropping `BookRequest_found_facts`: rollback aborts on any DB with a FOUND request — fix: drop the constraint first; add a FOUND row to the rollback test.
- [ ] P1 apps/api/src/requests/reader-requests.service.ts:65-72 — the 10-open cap is bypassed by concurrent posts (`lockActiveAccount` is FOR SHARE) — fix: per-reader advisory xact lock (or FOR UPDATE on User) before the count; test: 9 open, 3 parallel posts → one 201, two 409, 10 rows.
- [ ] P2 rollback:31-35 — rebuilds NotificationKind with a hard-coded list (breaks once 11-06 / epic 09 add kinds) — fix: `ADD VALUE IF NOT EXISTS` in the migration; rollback only deletes REQUEST_FOUND rows and leaves the label (commented); test checks rows, not the label list.
- [ ] P2 request-sweeps.service.ts:13-14,65-70 — found sweep re-reads the same 500 oldest, request 501+ never checked — fix: select only requests with a fitting in-stock offer in SQL (or a rotating cursor); test 501 non-fitting + 1 fitting.
- [ ] P2 spec Requirements — the request cover photo was dropped — fix: build it as plan.md prescribes (`PhotoUploads.forRequest` in listings/public), one photo per request, no real Cloudinary in tests.
- [ ] P3 request-sweeps.service.ts:109-116 — double error report — fix: report once.
- [ ] P3 request-sweeps.service.ts:105-106 — « chez 2 boutiques : 3 000 F » without « dès » — fix: « dès » form.
- [ ] P3 reader-requests.service.ts:146-153 — unsupport refused after found/closed; `/mine` lacks supported requests — fix: document, and return supported requests per spec.
- [ ] P3 11-01 answerMessage — a queued REQUEST_ANSWERED still goes out after a hide — fix: null when hidden.
- [ ] P3 requests/public/index.ts — RequestSweeps exported only for tests — fix: get it from the app in the test.
- [ ] P3 « Les plus demandés » keyset on a changing supportCount — fix: comment it.
- [ ] P3 requests-board.tsx:55 — ownIds capped at 100 / stale state after refresh — fix.
- [ ] P3 requests-board.tsx:121 — a failed « Voir la suite » hides loaded rows — fix: keep the list, error under it.
- [ ] P3 schema.prisma — unrelated reflow — fix: revert the alignment churn.
- [ ] P3 tasks.md — Validation boxes out of step — fix.
