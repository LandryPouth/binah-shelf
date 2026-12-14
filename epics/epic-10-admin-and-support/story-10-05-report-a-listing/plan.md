# Plan — Story 10-05

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` + a migration (`ListingReport`, its enums, the partial unique index on open reports) and its rollback file;
- `apps/api/src/moderation/{reports.controller,admin-reports.controller,reports.service,reports.dto,report-deletion.hook,report-writes.spec}.ts`;
- `packages/shared/src/reports.ts` (`REPORT_REASONS`, limits), `packages/shared/src/audit.ts`;
- `apps/api/test/listing-reports.e2e-spec.ts`;
- `apps/web/components/catalog/report-copy.tsx`, the book page's offer row and mobile bar (`apps/web/app/(reader)/books/[slug]/*`, `apps/web/components/catalog/*`), `apps/web/components/admin/{desk,desk-row}.tsx`, `apps/web/app/(admin)/admin/page.tsx`, `apps/web/lib/reports.ts`, `apps/web/messages/fr.json` (`reports`, `adminDesk.reports`);
- `apps/web/__tests__/report-copy.test.tsx`, `apps/web/__tests__/admin-desk-reports.test.tsx`;
- regenerated OpenAPI files.

Search anchors: `keep-heart.tsx` (sign-in modal from a signed-out action), `Desk`, `DeskRow`, `brief.morning`, `removeListing`, `AccountDeletionHooks`.

Execution mode: `STRICT` (new public write endpoint on user content, admin action over other users' copies, migration). Scout pre-step: `no`.

Avoid: `apps/api/src/{cart,orders}/**`. Edit the book page only after 07-02 and 07-03 have landed, and merge `develop` first.

Validation focus:
- one open report per reader and copy, under concurrency;
- only public copies are reportable;
- « Retirer » removes and closes in one transaction;
- the reporter's identity stays with the admin.

## Technical Notes

- Partial unique index `ON "ListingReport"("listingId", "reporterId") WHERE "closedAt" IS NULL`, written in the migration's SQL. Prisma cannot express it, so it is commented in `schema.prisma`. A conflict answers the existing row.
- The daily limit is counted in Africa/Douala days, under an advisory lock per account (same as 10-01).
- « Retirer » runs `removeListing` and closes the reports in one transaction, the copy's row locked first.

## Decisions

- Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 10): decision 5 confirmed: readers report a copy with the 4 reasons, once per reader per copy, one « Signalement » row per copy on the guichet.

- **Reports live in `moderation`**, next to the removal they end in. The public write route is the module's only non-admin route.
- **One row per copy on the guichet, not per report**: three readers on one bad copy are one decision for the owner (solo owner).
- **No automatic withdrawal**: a competitor could otherwise take down a shop's copy with a few accounts.
- **Implementation decisions (10-05 run, 14/12/2026, owner absent: recommendations taken):**
  - Non-admins get **404** on the admin report routes, not the 403 of criterion 6: the 10-07 contract (admin routes answer the unknown route's 404 to anyone but a confirmed ADMIN; 403 `SECOND_FACTOR_REQUIRED` without the second factor).
  - Daily cap = `PER_USER_LIMITS.perUserReport` (10 / 24 h, `REPORT_ACCOUNT_LIMIT` raises it in dev/test only): every attempt counts, as every per-account limit; no home-made counter. 429 `RATE_LIMITED` with `details.limit = perUserReport`; the web says « 10 signalements aujourd’hui ».
  - Reportable = `PUBLISHED` in an `APPROVED` shop (stock not required); anything else is 404 `LISTING_NOT_FOUND`, the same for every case. The shop's owner gets 409 `OWN_LISTING` (new code).
  - Duplicate open report: partial unique index `("listingId","reporterId") WHERE "closedAt" IS NULL` and `INSERT … ON CONFLICT DO NOTHING`: 201 new, 200 with the open report's id (concurrent posts make one row). A closed report lets the same reader report again (new row).
  - « Retirer » reuses 10-04's `ListingModerationService.remove` with a new optional `alongside(tx)` callback run after the copy's row lock, which closes the reports `REMOVED` in the same transaction; no open report → 404 `REPORT_NOT_FOUND` (new code) and the whole transaction rolls back (copy untouched). « Ignorer » closes them `DISMISSED` and writes one `REPORT_DISMISSED` line (`subjectType: Listing`, `after: {reports: n}`).
  - Copy facts and reportability are read through `listings/public` (`reportableCopy`, `reportedCopies`); `moderation-boundaries` now also allows `audit/public/` and `prisma/` (moderation owns `ListingReport`; `report-writes.spec.ts` proves no other module writes it).
  - Account deletion hook (registered in `ModerationModule.onModuleInit`): `reporterId` and `closedById` set to null; the report stays and the guichet shows « ancien compte ».
  - The queue lists at most 200 copies, oldest first. A copy withdrawn by its shop stays with « retiré par la boutique » in mono.
  - « Signaler » is a quiet link under the description of each offer row; not added to the phone's bottom bar (it would compete with « Ajouter au panier »; the row is one scroll away). The guichet's sentence is a line under the title (« 1 exemplaire signalé par des lecteurs. »), like 15-07's « fiches signalées », rather than a clause inside the morning sentence.
  - The admin segment's client messages gain `book.conditions` (found by the browser check: the nested provider replaces the root messages).

## Security Questions (for the STRICT review)

- Who may act: a signed-in account, on a public copy that is not its own. `ADMIN` only for the queue and its actions.
- Hostile input: reason (enum), note (≤ 300, text only), ids. Spam: daily limit, unique open report.
- Private data: the seller never learns who reported. The admin sees first name and initial.
- Proof: criteria 1–6 as e2e on the real test database, two readers, the copy's seller, an admin, a concurrent double report.

## Test Plan

- Unit: `REPORT_REASONS` shared ↔ API; `report-writes.spec.ts`.
- e2e `listing-reports.e2e-spec.ts`: report, duplicate (sequential and concurrent), limits, refusals, queue grouping, remove and dismiss, roles, deletion hook.
- Web: report overlay (signed in and out), desk row.
- Browser (`cdt`): 390 px and 1440 px.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | report once | `apps/api/test/listing-reports.e2e-spec.ts::criterion 1: reader reports a copy once — 201, one open report; again 200 with the same id, no second row`; `apps/api/test/listing-reports.e2e-spec.ts::criterion 1: two reports at once by one reader make one row`; `apps/web/__tests__/report-copy.test.tsx::criterion 1: the overlay's 4 reasons, « Envoyer » once a reason is chosen, the thank-you toast` |
| 2 | refusals | `apps/api/test/listing-reports.e2e-spec.ts::criterion 2: refuses a bad reason or note (400), a copy not on sale (404), the seller’s own copy (409); no row`; `apps/api/test/listing-reports.e2e-spec.ts::criterion 2: the 11th report of a day is 429 RATE_LIMITED (perUserReport)`; `apps/web/__tests__/report-copy.test.tsx::criterion 2: « Autre chose » needs a note; the daily cap and one's own copy are said` |
| 3 | signed out | `apps/api/test/listing-reports.e2e-spec.ts::criterion 3: signed out, a post answers 401`; `apps/web/__tests__/report-copy.test.tsx::criterion 3: signed out opens sign-in with `next` back to the copy, nothing sent` |
| 4 | grouped row | `apps/api/test/listing-reports.e2e-spec.ts::criterion 4: queue groups reports by copy — one row, the count, the reasons with their counts, the notes with first name and initial`; `apps/web/__tests__/admin-desk-reports.test.tsx::criterion 4: one row per copy — « 3 signalements », the reasons with their counts, the notes as text, the sentence counts 1 copy` |
| 5 | remove, dismiss | `apps/api/test/listing-reports.e2e-spec.ts::criterion 5: « Retirer » removes the copy (10-04) and closes its 3 reports REMOVED, in one go; the row leaves`; `apps/api/test/listing-reports.e2e-spec.ts::criterion 5: « Ignorer » closes the reports DISMISSED with one journal line; the copy stays online; a later report opens a new row`; `apps/web/__tests__/admin-desk-reports.test.tsx::criterion 5: « Retirer » asks the reason, prefilled with the main one, then removes and refreshes` |
| 6 | non-admin refused | `apps/api/test/listing-reports.e2e-spec.ts::criterion 6: reader and seller get 404 on the admin report routes (10-07), signed out too; an admin without the second factor 403` |
| 7 | both widths | `apps/web/__tests__/report-copy.test.tsx::on a phone it is the drawer; on /en it reads in English`; browser check with `cdt` at 390 px and 1440 px (tasks.md Result) |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then the rollback file in one transaction (`psql -1`): it drops `ListingReport` and its enums and deletes the migration's `_prisma_migrations` row. Open reports are lost. Copies already removed stay removed (10-04).

## Review findings

### Round 1 — PASS (security / bypass), 0 P1
- [x] P3 apps/api/src/listings/listing-moderation.service.ts `remove()` — « Retirer » on a copy already REMOVED closes its reports with 200 but writes no journal line and drops the typed reason — fix: write one journal line for that closure (outcome REMOVED) with the reason, and test it
- [x] P3 spec.md criterion 6 — still says 403 while code and e2e give 404 (10-07 contract) — fix: amend the criterion with a dated update line
- [x] P3 admin-shops.controller/dto, admin-listings.controller/dto, listing-moderation.service.ts — ~500 lines of formatting-only churn hide the real `alongside` change — fix: revert the formatting-only hunks in a new commit, keep only the functional change
- [x] Observation: `reportableCopy` accepts a PUBLISHED copy out of stock — decision (owner absent, recommendation taken): keep it, a buyer may report a misleading condition after receiving the book; recorded here.

Round 1 fixes: `remove()`'s `alongside` is told the status it found; on a copy already REMOVED, `ReportsService.remove` writes one `REPORT_CLOSED_REMOVED` line (moderation kind, reason kept, `after: { reports }`) — e2e `listing-reports.e2e-spec.ts` « review round 1 (P3) ». Criterion 6 amended in spec.md (dated update). The four moderation admin files are back to their base text, and `listing-moderation.service.ts` is the base plus the `alongside` change only.

### Round 2 — PASS (tests / spec), 0 P1 — STRICT: two consecutive PASSes reached
- [x] P3 apps/api/src/common/throttler/per-user-limits.ts — ~90 lines of formatting-only re-wrap hide the new `perUserReport` entry — fix: restore the base text, add only `perUserReport` and `REPORT_ACCOUNT_LIMIT`
- [x] P3 apps/web/app/[locale]/(reader)/books/[slug]/page.tsx:279 / offer-row.tsx:186 — no test proves « Signaler » is wired into the book page — fix: book-page test asserts each offer row has the « Signaler l'exemplaire de … » button
- [x] P3 apps/api/src/moderation/reports.service.ts ~186 — `count()` is dead; the sentence and chip use `reports.length` capped at 200 — fix: expose the count and use it for sentence and chip (like facts/callbacks), or delete it
- [x] P3 tasks.md:29 — traceability line 2 omits the 429 test — fix: cite `criterion 2: the 11th report of a day is 429 RATE_LIMITED (perUserReport)`
- Fixed: per-user-limits.ts is the base text plus the `perUserReport` entry and `REPORT_ACCOUNT_LIMIT`; `GET /v1/admin/reports` carries `total` (every copy with open reports, `count()` now private and used), the sentence, the chip and « Tout » count it (web test with 230 copies, e2e checks `total` against the open rows); book-page test asserts each offer row's « Signaler l’exemplaire de … » button; traceability line 2 cites the 429 test.
