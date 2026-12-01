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

Assumption (unconfirmed): the three decisions above, a reason required to refuse or ask for a change, the seller told by email (not WhatsApp: a business-initiated WhatsApp message other than the code needs one more approved template and costs per message). Question to the human: are these the decisions, and is email enough to tell the seller?

Assumption (unconfirmed): story 02-03 accepted that an admin access token keeps working up to 15 min after sign-out, to revisit « before real admin actions ship ». Validating a shop grants a role: this story closes the gap for `@Roles('ADMIN')` routes by checking the session is not revoked (through `identity/public`, the change made in `identity`). Question to the human: close it here, or keep it for epic 10?

## Acceptance Criteria

- [ ] Given two pending applications at 390 px and 1440 px, when an admin opens `/admin`, then the rows show oldest first with their wait and checks, matching boards Admin-guichet and Admin-guichet-mobile without the kinds that do not exist yet.
- [ ] Given an application, when the admin refuses it without a reason, then 400; with a reason, then `REFUSED`, one `AuditEntry` with the reason, and one email to the owner.
- [ ] Given an application, when the admin asks for a change with a note, then `CHANGES_REQUESTED`, the owner sees the note on `/sell/onboarding`, edits and sends again, and the row comes back to the queue.
- [ ] Given a refused application, when the owner reopens and sends it, then it is `PENDING` again and the detail shows both decisions in its history.
- [ ] Given the email provider failing, when the admin validates, then the shop is approved anyway and the failure is logged without the address.
- [ ] Given a reader or a seller, when they call any review or tick route, then 403; signed out, 401.
- [ ] Given an admin who signed out, when their old access cookie calls a review route, then 401 (pending the second question).
- [ ] Given a callback request, when the admin marks it « Fait », then it leaves the queue and the audit records who.

## Edge Cases

- Two admins deciding the same application → the second gets 409 `NOT_PENDING` and the row refreshes.
- An application whose owner deleted their account → shown « Compte supprimé », only « Refuser » offered.
- The reason contains a link or HTML → shown as text, never rendered.

## UX

Boards Admin-guichet, Admin-guichet-mobile; Overlay (drawer/dialog) for the detail; AlertOverlay to confirm « Refuser »; Toasts for the outcome.

## Out of Scope

- Suspending an approved shop, the audit page, other moderation kinds (epic 10 and the epics named above).
