# Story 02-06 — Mon compte

## User Value

The reader sees who they are on Binah Shelf and keeps control: they change their name and password, see the devices signed in and sign any of them out, sign out, and delete their account.

## Requirements

- `/account` from the boards Compte, Compte-mobile and Compte-deconnexion-mobile:
  - header: avatar initial and name;
  - the board's sentence of figures (books, shops, second-hand books, total spent) is shown only when it has real figures. Until orders exist (epic 07) it is left out, never shown as zeros or fake data (vault rule *ui-no-fake-data*);
  - the sticky table of contents on desktop.
- Sections:
  - **Profil**: name (editable, `PATCH /v1/me` {name}); email shown, with its confirmation status and « Renvoyer le lien » (02-04); the linked providers, read-only (02-05).
  - **Mot de passe**: `POST /v1/auth/password/change` {current, new}. It revokes every other session and keeps this one. A social-only account sets a first password from here.
  - **Appareils connectés**: `GET /v1/me/sessions` lists each session's device label (from the user agent), last use and « cet appareil ». `DELETE /v1/me/sessions/:id` signs one out; `POST /v1/me/sessions/revoke-others` signs out all the others.
  - **Se déconnecter**: a confirmation, as a bottom drawer on mobile (board Compte-deconnexion-mobile) and a centred AlertDialog on desktop (RULES: one overlay component).
  - **Supprimer mon compte**: a confirmation that requires typing « SUPPRIMER »; `DELETE /v1/me`:
    - name and email are anonymised, the password and social links removed, `deletedAt` set;
    - every session is revoked;
    - the reader lands on `/` signed out.
    - Orders and ledger rows of later epics keep their own snapshots, so deletion never breaks money history.
  - **Adresses de livraison**, **Numéros Mobile Money**, **Ce qu'on vous envoie**: full-height « à venir » states naming their epic, inside the page's layout, not empty boxes.
- A reader can only read and change their own account: every `/v1/me*` route is keyed on the session, never on an id from the request.

## Acceptance Criteria

- [ ] Given a signed-in reader, when they change their name, then `/account` and the bar's avatar show the new name after the save, and a name of 81 characters is refused with a French message.
- [ ] Given the right current password, when the reader sets a new one, then they stay signed in on this device, and the other devices' sessions are revoked.
- [ ] Given a wrong current password, when submitted, then the API answers 400 `INVALID_CREDENTIALS` and nothing changes.
- [ ] Given three devices signed in, when the reader opens « Appareils connectés », then three rows appear with « cet appareil » on the current one. Signing out one row revokes only that session; « Déconnecter les autres » leaves only the current one.
- [ ] Given a session id belonging to another user, when `DELETE /v1/me/sessions/:id` is called with it, then the API answers 404 and nothing is revoked.
- [ ] Given the reader confirms deletion by typing « SUPPRIMER », when it completes, then they land on `/` signed out. Their old email can sign up again as a new account, and no guard accepts their old tokens.
- [ ] Given `/account` at 390 px, when « Se déconnecter » is tapped, then the confirmation is a bottom drawer; at 1440 px, a centred dialog.
- [ ] Given `/account` at 390 px and 1440 px, when rendered, then it matches the Compte boards, the three « à venir » sections fill their place at full height, and no figure is invented.

## Edge Cases

- Deleting while other devices are signed in → they fail at their next request and land signed out.
- Changing the name to only spaces → refused.
- The user agent cannot be parsed → « Appareil inconnu ».

## UX

Boards: Compte, Compte-mobile, Compte-deconnexion-mobile (and Compte-notifs-mobile only as the « à venir » state's place). Confirmations use the shared Overlay / AlertOverlay of epic 01.

## Out of Scope

- Addresses (07), Mobile Money (08), notification preferences (11);
- « Télécharger mes données » (not chosen for this epic);
- unlinking a social provider.
