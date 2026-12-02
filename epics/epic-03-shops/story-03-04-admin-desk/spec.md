# Story 03-04 — Le guichet : valider, refuser ou faire compléter une boutique

## User Value

An admin opens the guichet, sees the shops waiting and since when, opens one application with everything the seller entered and what is already checked, and decides: validate, refuse, or ask for a change. Each decision is journaled with its reason, and the seller learns it by email and on their onboarding page.

**Must land first:** stories 03-01, 02, 03.

## Requirements

- `/admin` becomes the guichet of boards Admin-guichet and Admin-guichet-mobile, limited to what exists:
  - the morning sentence: « Ce matin : N boutiques attendent leur vérification. » (other kinds — fiches livres, litiges, versements — come with epics 04, 09, 08 and are not shown);
  - the filter chips « Tout · N », « Boutiques · N » only; the side menu shows « À traiter » and « Boutiques », the others not rendered;
  - one row per pending application, oldest first: kind « Boutique », « depuis 31 h » (the wait since `submittedAt`), « <name> · <district> », « <activity type> », the checks line (« Numéro WhatsApp vérifié ✓ » and, from the admin's ticks, « Pièce d'identité vue ✓ », « RCCM vu ✓ »);
  - callback requests from 03-02 (« Être rappelé par l'équipe ») appear as rows « Rappel demandé · <masked number> » with « Appeler » (a `tel:` link showing the full number to the admin) and « Fait ».
- Application detail (a drawer on mobile, a dialog on desktop): every field of 03-03, the owner's name and email, the full phone, the history of decisions (from `AuditEntry`), the ticks « Pièce d'identité vue », « RCCM vu » (librairie avec local), « Photo du stand vue » (stand), each recorded with who and when.
- Decisions, `@Roles('ADMIN')`, each in one transaction with an `AuditEntry` (actor, reason, before/after status):
  - « Valider » (03-01's approval, now with an optional note);
  - « Refuser » → `REFUSED`, reason required (10–500 characters);
  - « Demander un complément » → `CHANGES_REQUESTED`, note required; the owner edits and sends again (03-03).
- The seller is told by email through `MailSender` (02-04), one French template per decision, with a link to `/sell/onboarding`; a mail failure never rolls the decision back (logged, retried once).
- A refused owner can apply again: « Modifier ma demande » reopens the draft (`REFUSED → DRAFT`), and the history stays.

Decision (human, 01/12/2026): **three decisions** — validate, refuse, ask for a change; a reason is required to refuse or to ask for a change; the seller is told **by email and on their onboarding page** (no WhatsApp message for decisions).

Decision (coordinator, 01/12/2026): 02-03's accepted risk is closed by story 02-06, which adds the session (`sid`) check to the access-token guard: a revoked session is refused on every route, admin routes included. This story changes nothing in `identity`; it only proves it on a desk route (criterion 7).

**Must land first (outside the epic):** story 02-06 merged on `develop`.

## Acceptance Criteria

- [x] Given two pending applications at 390 px and 1440 px, when an admin opens `/admin`, then the rows show oldest first with their wait and checks, matching boards Admin-guichet and Admin-guichet-mobile without the kinds that do not exist yet.
- [x] Given an application, when the admin refuses it without a reason, then 400; with a reason, then `REFUSED`, one `AuditEntry` with the reason, and one email to the owner.
- [x] Given an application, when the admin asks for a change with a note, then `CHANGES_REQUESTED`, the owner sees the note on `/sell/onboarding`, edits and sends again, and the row comes back to the queue.
- [x] Given a refused application, when the owner reopens and sends it, then it is `PENDING` again and the detail shows both decisions in its history.
- [x] Given the email provider failing, when the admin validates, then the shop is approved anyway and the failure is logged without the address.
- [x] Given a reader or a seller, when they call any review or tick route, then 403; signed out, 401.
- [x] Given an admin who signed out, when their old access cookie calls a review route, then 401 (the guard of 02-06).
- [x] Given a callback request, when the admin marks it « Fait », then it leaves the queue and the audit records who.

## Edge Cases

- Two admins deciding the same application → the second gets 409 `NOT_PENDING` and the row refreshes.
- An application whose owner deletes their account → refused by the platform (« Compte supprimé », no email), its number and address cleared; it leaves the queue (décidé par l'humain le 02/12). One written before that rule shows « Compte supprimé », only « Refuser » offered.
- The reason contains a link or HTML → shown as text, never rendered.

## UX

Boards Admin-guichet, Admin-guichet-mobile; Overlay (drawer/dialog) for the detail; AlertOverlay to confirm « Refuser »; Toasts for the outcome.

## Out of Scope

- Suspending an approved shop, the audit page, other moderation kinds (epic 10 and the epics named above).
- What an approved shop becomes when its owner deletes their account: it stays as it is (décidé par l'humain le 02/12).
- An admin approving their own shop through a second account: not detected here; a check for epic 10 (décidé par l'humain le 02/12).
