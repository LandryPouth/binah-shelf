# Story 04-05 — Le guichet : les fiches livres

## User Value

The team keeps one clean catalogue: every proposed book is checked within a day, typos are fixed, duplicates are folded into the existing reference, junk is refused with a reason — and the seller's copies follow without them redoing anything.

**Must land first:** stories 04-01, 04-02, 04-04 on the epic branch. **Must land first (outside the epic): story 03-04 merged on `develop`** (the guichet, its filter chips, side menu and decision patterns); merge `develop` into the epic branch before starting.

## Requirements

- On `/admin` (03-04's guichet, boards Admin-guichet and Admin-guichet-mobile):
  - the morning sentence adds « N fiches livres sont à valider »; the chip « Fiches livres · N »; the side menu « Catalogue » filters this kind;
  - one row per pending edition, oldest first: kind « Fiche livre », « depuis 4 h » (since `submittedAt`), « <title> — <author> », « Créée par <shop> » and « ISBN manquant » when none, the check line « Doublon possible avec une fiche existante (N %) » when `duplicateScore` ≥ the threshold of 04-04, and thumbnails of the attached copies' main photos when there are some.
- Detail (drawer on mobile, dialog on desktop): every work and edition field, the proposing shop, the attached copies (count, conditions, photos), the possible duplicate side by side, the history (`AuditEntry`).
- Decisions, `@Roles('ADMIN')`, each in **one transaction** with an `AuditEntry` (actor, reason, before/after) (*décidé par l'humain le 02/12*):
  - **Valider**: edition (and its pending work) `APPROVED`; waiting copies go online by themselves (04-04).
  - **Corriger puis valider**: the admin edits work and edition fields (same rules as 04-04, ISBN included), then approves; before and after journaled.
  - **Fusionner** into an approved reference, at one of two levels:
    - *même édition*: into an approved edition — the attached listings move to it (`editionId` and `bookId`), the pending edition is deleted, and its work too if it was pending and is now empty;
    - *autre édition de ce livre*: into an approved work — the pending edition moves under it and is approved, its listings' `bookId` follow, the pending work is deleted.
    Only a pending reference merges into an approved one (*décidé par l'humain le 02/12*: merging two approved references is epic 10).
  - **Refuser**: a reason of 10 to 500 characters; edition (and its pending work) `REFUSED`; every attached listing back to `DRAFT`.
- The proposing shop's owner is told of a refusal or a merge by email through `MailSender` (one French template each, link to `/seller/books`); a mail failure never rolls the decision back (logged without the address, retried once). The reason is shown in « Mes livres » by story 04-06.
- Listings are moved and set back to draft only through `listings/public`, catalogue rows only through `catalog/public`; the admin service holds the transaction (epic `## Boundaries`).

## Acceptance Criteria

- [ ] Given two pending editions at 390 px and 1440 px, when an admin opens `/admin`, then « Fiches livres · 2 » and the rows appear oldest first with wait, shop, « ISBN manquant » and duplicate score as on boards Admin-guichet and Admin-guichet-mobile.
- [ ] Given a pending edition with a published copy, when the admin validates it, then the edition and work are `APPROVED`, one `AuditEntry` is written, and the copy is in the reader search.
- [ ] Given a pending edition, when the admin corrects its title and ISBN and validates, then the reference carries the new values and the `AuditEntry` holds the before and after; an invalid ISBN in the correction answers 400.
- [ ] Given a pending edition with two copies and an approved edition of the same book, when the admin merges « même édition », then both copies point at the approved edition, the pending edition and its empty pending work are gone, and the owner gets one email.
- [ ] Given a pending new work whose edition is really another edition of an approved work, when the admin merges « autre édition de ce livre », then the edition is approved under that work, its copies' `bookId` follow, and the pending work is gone.
- [ ] Given a pending edition, when the admin refuses it without a reason or with 9 characters, then 400; with a 10-character reason, then it is `REFUSED`, its copies are `DRAFT`, an `AuditEntry` holds the reason and the owner gets one email.
- [ ] Given a pending edition with an ISBN, when the admin refuses it, then its `isbn` is set to null and kept in a new `refusedIsbn` column the desk still shows, so the same ISBN may be proposed again later (a seller's proposal of it answers no longer `ISBN_REFUSED` but proposes, story 04-04 review round 1).
- [ ] Given an approved edition, when an admin tries to merge it into another approved one, or to decide on it, then 409 `NOT_PENDING`.
- [ ] Given a reader or a seller, when they call any reference decision route, then 403; signed out, 401.
- [ ] Given the email provider failing, when the admin refuses, then the refusal stands and the failure is logged without the address.
- [ ] Given a failure in the middle of a merge (forced in the test), when it happens, then nothing has moved: listings, editions and the audit are as before.

## Edge Cases

- Two admins deciding the same reference → the second gets 409 `NOT_PENDING`.
- A merge target that is itself merged away meanwhile → 409, the row refreshes.
- A copy on the pending edition that is on a reader's shelf: it keeps its id through a merge, so the shelf item survives.
- A proposing shop whose owner deleted their account: no email, the decision still applies.

## UX

Boards Admin-guichet, Admin-guichet-mobile (« Fiche livre » rows: « Fusionner / Garder séparée », « Valider / Corriger »); « Garder séparée » is « Valider » with the duplicate dismissed. Overlay for the detail, AlertOverlay to confirm « Refuser » and « Fusionner », toasts for the outcome.

## Out of Scope

Merging two approved references, editing an approved reference outside a review, suspending a listing or a photo (epic 10); « Demander une nouvelle photo » (photos are not pre-moderated: the admin writes it as a refusal reason or validates).
