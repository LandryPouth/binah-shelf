# Tasks — Story 10-05

## Status: in-progress

## Pre-Implementation

- [x] The owner confirmed decision 5; story 10-04 and epic 07's stories 07-02 and 07-03 landed on `develop`
- [x] Read this story's `spec.md` and `plan.md`, boards Livre, Livre-mobile, Admin-guichet

## Implementation

- [x] Failing e2e: report, duplicate, limits, refusals, grouping, remove, dismiss, roles, deletion hook
- [x] Migration + rollback file; report routes, service, DTOs; writes spec; `AUDIT_KINDS` (`REPORT_DISMISSED` already there); OpenAPI regenerated
- [x] « Signaler » on the offer row, with its overlay (not on the phone bar: see plan.md Decisions)
- [x] « Signalement » rows, chip and sentence on « À traiter »; French and English copy

## Validation

- [x] Targeted commands green (API unit, e2e on the private DB, migration e2e, web tests, typecheck, lint, lint:deps, api:check)
- [x] `cdt` at 390 px and 1440 px with existing reader and admin accounts (on a private copy of the dev DB)

## Human to-do

- [ ] (before: later) Nothing required for this story; `REPORT_ACCOUNT_LIMIT` stays unset in production (10 reports a day per account).

## Acceptance Traceability

1. apps/api/test/listing-reports.e2e-spec.ts::criterion 1: reader reports a copy once — 201, one open report; again 200 with the same id, no second row
2. apps/api/test/listing-reports.e2e-spec.ts::criterion 2: refuses a bad reason or note (400), a copy not on sale (404), the seller’s own copy (409); no row · apps/api/test/listing-reports.e2e-spec.ts::criterion 2: the 11th report of a day is 429 RATE_LIMITED (perUserReport)
3. apps/api/test/listing-reports.e2e-spec.ts::criterion 3: signed out, a post answers 401; apps/web/__tests__/report-copy.test.tsx::criterion 3: signed out opens sign-in with `next` back to the copy, nothing sent
4. apps/api/test/listing-reports.e2e-spec.ts::criterion 4: queue groups reports by copy — one row, the count, the reasons with their counts, the notes with first name and initial; apps/web/__tests__/admin-desk-reports.test.tsx::criterion 4: one row per copy — « 3 signalements », the reasons with their counts, the notes as text, the sentence counts 1 copy
5. apps/api/test/listing-reports.e2e-spec.ts::criterion 5: « Retirer » removes the copy (10-04) and closes its 3 reports REMOVED, in one go; the row leaves; apps/api/test/listing-reports.e2e-spec.ts::criterion 5: « Ignorer » closes the reports DISMISSED with one journal line; the copy stays online; a later report opens a new row
6. apps/api/test/listing-reports.e2e-spec.ts::criterion 6: reader and seller get 404 on the admin report routes (10-07), signed out too; an admin without the second factor 403
7. apps/web/__tests__/report-copy.test.tsx::on a phone it is the drawer; on /en it reads in English (plus the cdt check below)

## Result

- **API (moderation):** `ListingReport` (migration `20261215020000_listing_reports`: partial unique index on open reports, CHECKs on the note and on closing), `POST /v1/listings/:id/reports` (`perUserReport` 10/day, 201/200, 400, 404 `LISTING_NOT_FOUND`, 409 `OWN_LISTING`, 401), `GET /v1/admin/reports`, `POST /v1/admin/reports/:listingId/remove|dismiss` (404 `REPORT_NOT_FOUND` when none open). Removal through 10-04's service in one transaction (`alongside` callback); dismissal journaled `REPORT_DISMISSED`; account deletion detaches the reporter and closer. Shared `REPORT_REASONS` / `reportNoteFits` in `@binah/shared`, checked equal to the API's and Prisma's.
- **Web:** quiet « Signaler » link on each offer row → Overlay (RadioGroup, Textarea, characters left), sign-in modal with `next=…?listing=<id>` when signed out; « Signalement » rows (count, reasons ×n, notes as text with « Prénom I. » or « ancien compte », up to 3 thumbnails, « retiré par la boutique »), chip « Signalements · N » (`?kind=reports`), empty state, line « N exemplaires signalés par des lecteurs. », « Retirer » (AlertOverlay, reason prefilled with the main one) and « Ignorer ». fr/en messages.
- **Tests run (targeted):** API e2e `listing-reports` (12) and migration e2e (1) on `binah_s1005_test`; API unit `src/moderation`, throttler, errors, roles coverage (72); web `report-copy`, `admin-desk-reports`, `admin-desk`, `book-page`, `client-messages`, messages ICU/parity; `tsc` api and web; oxlint on changed files; `lint:deps`; `check-messages`, `check-native-elements`, `check-tokens`, `api:check`.
- **Browser check (cdt, 14/12, servers via `binah-heavy binah-serve` on `binah_s1005_browser` = a copy of the dev DB, migrated; scratch password on the existing admin and one existing reader of the copy only, the admin enrolled its second factor on the copy with a TOTP computed in the shell; no account created; servers stopped after):**
  - `/fr/books/ville-cruelle` 1440 signed out: « Signaler » → sign-in modal, URL `?next=/books/ville-cruelle?listing=<id>&modal=login`; signed in → back on the marked copy.
  - Reader, 1440 fr: dialog « Signaler cet exemplaire » (4 reasons, note, « Envoyer » disabled until a reason) → POST 201, toast « Merci, nous allons regarder. ». 390 en: drawer (`data-overlay-mode=drawer`) « Report this copy » → « Thank you, we will take a look. ». No console error.
  - Admin, `/fr/admin` 1440: line « 2 exemplaires signalés par des lecteurs. », chip « Signalements · 2 », two rows (thumbnail, note « — Junior D. »). **Found and fixed:** condition names showed as `book.conditions.LIKE_NEW` (admin segment lacked `book.conditions`; test now renders each segment's own messages). After the fix: « Retirer » (reason prefilled « Photos d’un autre exemplaire ») → copy REMOVED + report REMOVED + `LISTING_REMOVED`; « Ignorer » → report DISMISSED, copy still PUBLISHED, `REPORT_DISMISSED`; empty state « Aucun exemplaire n’a été signalé. ». `/en/admin?kind=reports` at 390: chips wrap, empty state in English.
  - Not watched: a populated row at 390 px (the second report from the admin's session hit dev-mode hydration lag; the row layout is the shared `rowClass`, one column on a phone).

### Rollback Notes

Revert the merge, then run `apps/api/prisma/rollbacks/20261215020000_listing_reports.down.sql` in one transaction: it drops `ListingReport` and its two enums and forgets the migration. Copies removed through a report stay REMOVED (10-04's « Remettre » restores them); `REPORT_DISMISSED` journal lines stay.
