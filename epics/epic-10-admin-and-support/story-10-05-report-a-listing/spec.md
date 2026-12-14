# Story 10-05 — Signaler un exemplaire

## User Value

The owner cannot look at every copy. A reader who sees photos of another copy, a false condition or a pirated edition reports it in two taps. The owner finds one « Signalement » row per copy on « À traiter », looks, and either withdraws the copy (10-04) or dismisses the report. Problems surface without him searching.

**Must land first:** story 10-04 (removal), and epic 07's stories 07-02 and 07-03, which both edit the book page's offer row and mobile bar.

## Requirements

- Migration `ListingReport`:
  - `id`, `listingId`, `reporterId?` (nulled on account deletion), `reason` (`OTHER_COPY_PHOTOS` | `MISLEADING_CONDITION` | `PIRATED` | `OTHER`), `note?` (≤ 300, required for `OTHER`);
  - `createdAt`, `closedAt?`, `closedBy?`, `outcome?` (`REMOVED` | `DISMISSED`);
  - unique open report per `(listingId, reporterId)`.
- Reader route (`moderation`, signed-in): `POST /v1/listings/{id}/reports` `{ reason, note? }` → 201.
  - A second open report by the same reader on the same copy → 200 with the existing one, no new row.
  - At most 10 reports a day per account → 429 `REPORT_LIMIT`.
  - A copy that is not public (draft, withdrawn, removed, shop not approved) → 404 `LISTING_NOT_FOUND`.
  - A seller reporting their own copy → 409 `OWN_LISTING`.
- Admin routes (`@Roles('ADMIN')`):
  - `GET /v1/admin/reports` → open reports grouped by copy: title, shop, reasons with counts, notes, first and last date, the copy's first photo;
  - `POST /v1/admin/reports/{listingId}/remove` `{ reason }` → calls 10-04's `removeListing` and closes every open report of the copy (`REMOVED`) in one transaction;
  - `POST /v1/admin/reports/{listingId}/dismiss` → closes them (`DISMISSED`).
  - Journal lines `REPORT_DISMISSED` and, through removal, `LISTING_REMOVED`.
- Book page (boards Livre, Livre-mobile): each offer row gains « Signaler » as a quiet link under the description.
  - It opens an `Overlay` « Signaler cet exemplaire » with the 4 reasons (shadcn `RadioGroup`), the note, and « Envoyer ».
  - Signed out, it opens the sign-in modal with `next` back to the copy.
  - Sent, the toast reads « Merci, nous allons regarder. ».
  - The reader is never told the outcome.
- Guichet « À traiter »:
  - a new kind « Signalement » (chip « Signalements · N ») beside « Boutique » and « Rappel demandé »;
  - one row per copy: kind label, « 3 signalements · depuis 6 h », « Ville cruelle · Feuillets · 4 300 F », reasons « Photos d'un autre exemplaire ×2 · État trompeur », thumbnails;
  - actions « Retirer » (reason overlay, prefilled with the main reason) and « Ignorer »;
  - the morning sentence counts them (« … et 1 exemplaire signalé »).
- `AccountDeletionHooks`: the reporter is detached, the report stays.
- `AUDIT_KINDS` gains `REPORT_DISMISSED` under `moderation`. A spec checks that only `moderation` writes `ListingReport`.

Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 10): decision 5 confirmed: readers report a copy with the 4 reasons, once per reader per copy, one « Signalement » row per copy on the guichet.

### Update 13/12/2026

- Must land first: 10-04 only (07-02 and 07-03 have landed).
- The 10-a-day cap is a 14-03 per-account limit (`perUserReport`, variable `REPORT_ACCOUNT_LIMIT`); `REPORT_LIMIT` becomes its message key.
- The 4 reasons, the overlay, the toast and the guichet row are message keys in fr and en; the reader's note is shown as typed.
- « Signaler » sits on each offer row of the book page as it is after epic 15 (main photo, gallery of 1 to 6 images); it reports the copy, never the book's cover or title.

## Acceptance Criteria

- [x] Given Aïcha signed in on « Ville cruelle », when she reports Feuillets' copy for « Photos d'un autre exemplaire », then one open report exists and the toast reads « Merci, nous allons regarder. ». When she reports it again, then no second row.
- [x] Given `OTHER` without a note, an 11th report in a day, a draft or removed copy, or a seller's own copy, when reported, then 400, 429, 404 or 409 respectively, and no row.
- [x] Given a signed-out visitor, when they tap « Signaler », then the sign-in modal opens with `next` back to the copy. A direct post answers 401.
- [x] Given 3 open reports on one copy from 3 readers, when the owner opens « À traiter », then he sees one « Signalement » row with « 3 signalements » and the reasons with their counts, and the sentence counts 1 copy.
- [x] Given that row, when the owner taps « Retirer » with a reason, then the copy is `REMOVED` (10-04), the 3 reports are closed `REMOVED`, and the row leaves the queue. When he taps « Ignorer » on another copy, then its reports close `DISMISSED` with one journal line, and the copy stays online.
- [x] Given a reader or a seller, when they call the admin report routes, then 403.
  - Update 2026-12-14 (review round 1, contract of story 10-07): a reader, a seller or a signed-out visitor gets 404 on the admin report routes (they do not exist for them); an admin without the second factor gets 403 `SECOND_FACTOR_REQUIRED`. Nothing is closed in either case.
- [x] Given the book page and « À traiter » at 390 px and 1440 px, when rendered, then « Signaler », its drawer (phone) or dialog (desktop) and the row match boards Livre, Livre-mobile and Admin-guichet.

## Edge Cases

- A copy reported then withdrawn by its seller: the row stays until the owner closes it, with « retiré par la boutique » in mono.
- A dismissed copy reported again later opens a new row.
- The note is shown as text only, never rendered as HTML.
- The reporter's identity is shown to the admin as first name and initial, never to the seller.

## UX

Boards: Livre, Livre-mobile (offer row), Admin-guichet (queue row with thumbnails, as its « Litige » row). Overlay, RadioGroup, Textarea, Toast from `packages/ui`. No card.

## Out of Scope

Reporting a shop or a book sheet, telling the reporter the outcome, automatic withdrawal after N reports, notifying the seller of a report.
