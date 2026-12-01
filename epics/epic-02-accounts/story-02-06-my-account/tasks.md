# Tasks — Story 02-06

## Status

in-progress

## Pre-Implementation

- [x] Read `RULES.md`, this story's `spec.md` and `plan.md`, the boards Compte* (`docs/design/maquette/Compte*.dc.html`; the online canvas answers a read with its loader only)

## Implementation

- [x] `/v1/me` (rename, delete), password change, sessions list and revocation
- [x] `/account` sections from the boards; « à venir » sections; no figures without data
- [x] Sign-out and delete confirmations through the shared overlays
- [x] Each private page re-checks the session next to its data (`requireSession()` in the page or the API's guard): the layout's guard alone does not re-run on a soft navigation (02-02 review)

## Validation

- [ ] Commands of `plan.md` green
- [x] `cdt` at 390 px and 1440 px
- [ ] Android emulator for the drawers and the keyboard (not run in this pass: the coordinator's slot covered `cdt` only)

## Result

- API (`apps/api/src/identity/`): `me.controller.ts` (`GET`/`PATCH`/`DELETE /v1/me`, `GET /v1/me/sessions`, `DELETE /v1/me/sessions/:id`, `POST /v1/me/sessions/revoke-others`), `me.dto.ts`, `account.service.ts` (profile, rename, password change, devices, deletion by anonymisation); `POST /v1/auth/password/change` in `auth.controller.ts`. Access tokens carry `sid` (the session), written at sign-in and at the next rotation of older sessions (`auth.service.ts`); the guard refuses a token whose session is revoked, expired or another user's (`access-token.provider.ts`). No schema change.
- Web: `app/(reader)/account/page.tsx` (re-checks the session, reads `/v1/me` and `/v1/me/sessions` with the visitor's cookies, formats dates on the server), `components/account/my-account/` (`AccountView`: header, desktop sections with the sticky table of contents, mobile tap rows and drawers; `NameOverlay`, `PasswordOverlay`, `DeleteOverlay` on the shared `Overlay`; sign-out on `AlertOverlay`), `lib/account-client.ts`; French copy in `messages/fr.json` (`myAccount`); the `account` placeholder removed.
- Tests: API `test/identity/account.e2e-spec.ts` (14, criteria 1–6 plus the sign-out-ends-the-token, forged `sid` and pre-02-06 token cases) green on `binah_e02e_test`; `test/identity/sessions.e2e-spec.ts` updated to the stricter behaviour (plan.md Decisions) and green, with `session-store`, `password-reset`, `social`, `auth`, `conventions`, `privileged-routes` e2e and the API unit tests also green as single files. Web `__tests__/account.test.tsx` (13) green; `states`, `session-wiring`, `shell` still green. `check-messages`, `check-tokens`, `check-project-name`, oxlint on the changed files: clean. Red→green: plan.md Security Questions.
- OpenAPI and client types regenerated (`pnpm generate:api`; `api:check`: no breaking change). `/account` gets its own client messages (`CLIENT_NAMESPACES.account`: `myAccount`, `auth`, `accountEmails`, `shell`), tested in `client-messages.test.ts`: the first browser run showed raw keys without it.
- Browser (`cdt`, API on 4107 on `binah_e02e_test` with `FRONTEND_URL=http://localhost:3107`, web on 3107, servers stopped after; a test account with three sessions: this Chrome, Firefox · Windows, curl): at 1440 the Compte layout (avatar, name, « membre depuis décembre 2026 », « Modifier le profil », sticky table of contents, Profil, the three « À venir » sections with their outline shelf, Données & sécurité with « Cet appareil », « Appareil inconnu », « Déconnecter les autres », Supprimer, Se déconnecter), no figure anywhere; « Se déconnecter » → centred `alertdialog` (`data-overlay-mode=alert`). Rename: 81 characters → « 80 caractères maximum. »; « Aïcha Bello » → the page title and the bar's avatar « AB » / « Mon compte, Aïcha Bello » after the save. At 390: Compte-mobile tap rows (Profil, Acheter, Préférences, Aide & sécurité), « Se déconnecter » → bottom drawer with handle, buttons stacked full width (`alert-drawer`); « Données & sécurité » → drawer with the password row, devices (« il y a 2 minutes ») and « Supprimer mon compte »; deletion with « SUPPRIMER » → back on `/`, signed out, the old password refused (401). No console error. Screenshots in the session scratchpad, not committed.
- Pending: independent `/flow-review` (STRICT), the Android emulator pass.

### Rollback Notes

- Revert the story's commit. No migration, no data to undo: deleted accounts stay anonymised (intended, irreversible by design). Sessions opened meanwhile carry a `sid` claim the previous guard ignores; their refresh tokens keep working.
- Config: none.
