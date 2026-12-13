# Story 10-02 — Le journal

## User Value

When something looks wrong (a shop that says it was never refused, a copy that disappeared), the owner opens « Journal » and sees who did what, when, why, and what changed. Rule D1 is written to the database today but nobody can read it.

**Must land first:** story 10-01 (the admin tabs as a list). Not 10-03 to 10-06: their actions appear here as soon as they write them.

## Requirements

- `AuditService.page({ kinds?, subjectType?, subjectId?, before?, limit })` in `audit/public`:
  - newest first, ties by id;
  - keyset pagination on `(createdAt, id)`, `limit` ≤ 50;
  - read-only. `record` is unchanged.
- `GET /v1/admin/journal?kind=&subject=&cursor=` (`@Roles('ADMIN')`, in `admin`):
  - each line: action code, its French label, actor (« Vous », « Système » for `SYSTEM_ACTOR_ID`, else first name and initial), subject (shop name, or account first name and initial), reason, `before` / `after` as a list of changed fields, date;
  - an unknown `kind` → 400 `VALIDATION`.
- Kinds, mapping the action codes: `shops` (`SHOP_*`), `callbacks` (`PHONE_CALLBACK_*`), and from later stories `moderation` (`SHOP_SUSPENDED`, `SHOP_REINSTATED`, `LISTING_REMOVED`, `LISTING_RESTORED`, `REPORT_*`) and `settings` (`COMMISSION_RATE_CHANGED`). The mapping is one table in `packages/shared` (`AUDIT_KINDS`); a code without a kind shows under « Tout » with its raw code.
- `/admin/journal` (tab « Journal »), in the guichet's row layout (board Admin-guichet):
  - filter chips « Tout · Boutiques · Rappels · Modération · Réglages »;
  - one row per line: kind in mono caps, « Vous a validé Librairie Le Baobab », the reason, « avant → après » shown on tap (`Overlay`);
  - « Plus ancien » loads the next page;
  - empty state « Rien d'enregistré pour l'instant ».
- A shop's name in a row links to its guichet detail when one exists (03-04's application detail).

### Update 13/12/2026

- The API sends the action code; the label is a message key per code in `fr.json` and `en.json` (`journal.actions.<CODE>`), never a French string from the API. « Vous », « Système » and « Compte supprimé » are message keys too; dates use the shared format module in the reader's locale.
- `AUDIT_KINDS` also maps the lines written since 11/12: the translation switch of 12-05 under « Réglages », and, once epic 15 has landed, its title and cover removals under « Modération ».

## Acceptance Criteria

- [ ] Given 3 lines (`SHOP_APPROVED` by the admin, `PHONE_CALLBACK_DONE` by the system, `SHOP_PROFILE_CHANGED` by a seller), when the owner opens « Journal », then he sees the 3 newest first with « Vous », « Système » and « Joël T. ».
- [ ] Given 60 lines, when he opens « Journal » and taps « Plus ancien », then he sees 50, then the 10 others, none twice, even if a new line is written in between.
- [ ] Given the chip « Boutiques », when applied, then only `SHOP_*` lines show. Given `?kind=nope`, then 400.
- [ ] Given a line with `before` `{ status: 'PENDING' }` and `after` `{ status: 'APPROVED' }`, when he taps the row, then the overlay reads « Statut : En attente → Validée ».
- [ ] Given a reader or a seller, when they call `GET /v1/admin/journal`, then 403.
- [ ] Given `/admin/journal` at 390 px and 1440 px, when rendered, then rows match the guichet's layout, and the overlay is a drawer on the phone and a dialog on desktop.
- [ ] Given a line whose code has no message key, when the tests run, then they fail naming the code (same check as 12-07's API codes), so a new action never shows a raw code.
- [ ] Given `/en/admin/journal`, when rendered, then the labels, chips and the overlay's field names read in English.

## Edge Cases

- A line whose subject was deleted (account anonymised) reads « Compte supprimé ».
- `before` / `after` may hold a phone number (callbacks): the journal shows it masked (`+237 6•• •• •• 12`), as the guichet's row does before « Appeler ».
- Lines are never edited or deleted from this screen.

## UX

Board: Admin-guichet (bar, rows, mono kind label). Chips and Overlay from `packages/ui`. No card.

## Out of Scope

Export, search by free text, editing a line, the journal of money movements (ledger, epic 08).
