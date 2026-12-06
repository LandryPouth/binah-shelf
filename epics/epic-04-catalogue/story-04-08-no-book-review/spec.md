# Story 04-08 — Plus de vérification des fiches livres

## User Value

The owner runs Binah alone and no longer reviews book sheets every day. The desk's « Fiches livres » disappears. No copy waits « En attente de vérification » and no sheet is « refusée ». Sheets that were waiting go online, and those that were refused become ordinary books or disappear (*décidé par le propriétaire le 05/12/2026*). Shop applications are still approved by the owner on the desk (epic 03, unchanged).

**Must land first:** story 04-07 (new books are created with no pending state, and the seller side no longer proposes), on `develop`.

## Requirements

- **Migration** `<timestamp>_no_reference_moderation`, one transaction, in this order:
  1. every `PENDING_REVIEW` work and edition becomes an ordinary reference. Its `PUBLISHED` copies are public at once (when in stock, in an approved shop);
  2. a `REFUSED` edition with **no copy** is deleted. A `REFUSED` edition with copies (drafts or withdrawn after 04-05) is kept as an ordinary edition with no ISBN: its `refusedIsbn` is not given back (decided on 06/12/2026, review of 04-08: a refusal often meant a wrong ISBN, and no desk is left to free one held by mistake; the shop types it again in « Modifier le livre » under 04-07's checks). Its copies keep their status, so a draft stays « Brouillon » until its shop publishes it;
  3. a `REFUSED` work left with no edition is deleted. A work whose editions were all deleted in step 2 is deleted;
  4. drop `Book.status`, `BookEdition.status`, `submittedAt`, `reviewedAt`, `reviewedById`, `reviewNote`, `refusedIsbn`, `duplicateOfEditionId`, `duplicateScore`, their indexes (`Book_unapproved_idx`, `BookEdition_unapproved_idx`, `[status, submittedAt]`) and CHECKs (`BookEdition_reviewNote_length`, `BookEdition_refused_releases_isbn`, `BookEdition_refusedIsbn_refused`), the relations on `User` and `BookEdition`, and the enum `ReferenceStatus`. `proposedByStoreId` stays (04-07: provenance).
  The past decisions' `AuditEntry` lines (`REFERENCE_*`) stay: they are history.
- **API removed:** `admin/book-references.controller.ts`, `book-reference-review.service.ts`, `book-references.dto.ts`, `reference-decision-mail.ts`; `catalog/desk-references.ts`, `edition-review.ts`, `similar-references.ts` (if still there); `listings/listing-moves.ts` (if nothing else uses it). The `catalog/public` and `listings/public` exports that only the desk used go too. `APPROVED_REFERENCE` in `catalog/in-stock-copies.ts` goes: a copy is public when published, in stock and in an approved shop. `visibleToShop` / `visibleEditionWhere` go: every reference is visible to every seller. `listing-status.ts` loses `WAITING_REVIEW`, `REFUSED`, `referenceRefused`, and the refused-reference exception of `deletable`. The `waitingReview` fields leave the DTOs.
- **Web removed:** the « Fiches livres » chip, rows and detail of the desk (`components/admin/{reference-row,reference-detail,merge-picker}.tsx`, `lib/admin-references.ts`, the « Catalogue » menu entry if it shows only this), `adminCatalog` messages. In « Mes livres »: the « En attente » and « Fiches refusées » chips and statuses, `refused-row-actions.tsx`, `PendingBadge`.
- **Boundaries:** the epic's `admin → catalog/public, listings/public` line goes from `.dependency-cruiser.cjs` and `index.md` (the admin module no longer reads them).
- **Docs:** `docs/roadmap.md` row 04 (« l'admin modère les nouvelles références » → « publié aussitôt, sans vérification des fiches »), `docs/design/README.md` row 04 (`Admin-guichet` « références » removed), `docs/project-context.md` if it names the moderation. The boards `Admin-guichet*` keep their shop part. Their « Fiches livres » part is removed in the repo and on the online canvas.
- **Seed** (`apps/api/prisma/seed.ts`): no status, no pending or refused sample.
- **Rollback** `apps/api/prisma/rollbacks/<same>.down.sql`: re-adds the columns, enum, indexes and CHECKs with every row `APPROVED`. It is lossy: refusal reasons, pending states and the deleted refused rows do not come back. It deletes the migration row.

## Acceptance Criteria

- [x] Given a pending edition with a published, in-stock copy before the migration, when it runs, then the copy is in `/search` and on its book page, and « Mes livres » shows it « En ligne ».
- [x] Given a refused edition with no copy, when the migration runs, then it is gone, and its work too when it had no other edition.
- [x] Given a refused edition with a draft copy and a `refusedIsbn`, when the migration runs, then the edition is kept with no ISBN (the refused one is not given back), and the copy is a plain « Brouillon » its shop can publish.
- [x] Given a refused edition with a withdrawn copy, when the migration runs, then it is kept with no ISBN, the other editions' ISBNs are untouched, and the migration does not fail.
- [x] Given an admin on `/admin` at 390 px and 1440 px, when the desk opens, then shop applications, shop changes and callbacks are there and no « Fiches livres » chip, row or menu is. And given `GET /v1/admin/book-references`, then 404.
- [x] Given a seller's « Mes livres », when it lists copies, then no status, chip or action names a pending or refused sheet.
- [x] Given a work another shop created a minute ago, when this shop types its title in the selling form, then it is among the suggestions.
- [x] Given the shop-review e2e suite of 03-04, when run, then it is green and unchanged.
- [x] Given the migrated test database, when the rollback script runs and then `prisma migrate deploy`, then both succeed and every reference reads `APPROVED` in between.

## Edge Cases

- A refused edition whose work is approved and has other editions → the edition is deleted (no copy) or kept (copies); the work stays.
- A pending work with two editions, one refused → the work becomes ordinary, and the refused edition follows step 2.
- A shelf item points to a listing, never to an edition: deleting an edition with no copy cannot touch a shelf.
- `PhotoUpload` rows of deleted refused copies do not exist (step 2 deletes only editions with no copy).
- Emails already sent for past decisions: nothing to undo.

## UX

Boards `Admin-guichet`, `Admin-guichet-mobile` (the « Fiches livres » part removed), `Vendeur-stock*` (no pending or refused chips). Nothing new is drawn.

## Out of Scope

- Shop applications and shop change requests (epic 03): unchanged. Whether the owner still reviews a shop's storefront changes (03-07) is a separate question, raised in the report.
- An admin tool to merge two duplicate books, or to hide a bad one (epic 10, if ever needed).
- The selling form (04-07); search and book page (04-09, 04-10).
