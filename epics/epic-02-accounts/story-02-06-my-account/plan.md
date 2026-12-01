# Plan — Story 02-06

## Implementation Context

Likely files:
- `apps/api/src/identity/{me.controller,account.service}.ts`;
- `apps/api/test/identity/account.e2e-spec.ts`;
- `apps/web/app/(reader)/account/{page,sections/*}.tsx`;
- `packages/ui` (the overlays and states are reused, nothing new expected);
- `apps/web/messages/fr.json`;
- the user-agent label: `apps/api/src/identity/device-label.ts`, already there since 02-02 (no new dependency).

Sources: `~/dev/saas/bethl/apps/api/src/users/` (profile update), `bethl/apps/web/app/[locale]/settings/` (security section).

Execution mode: `STRICT` (see Decisions: the diff touches the guard, password change and deletion). Scout pre-step: `no`.

Avoid: the stats sentence with fake numbers; any address or payment field.

Validation focus:
- ownership of `/v1/me*` (no id from the request);
- deletion anonymises and revokes;
- mobile drawer vs desktop dialog;
- no fake figures.

## Decisions

- **Delete = anonymise + `deletedAt`, not a hard delete.** Later epics' orders reference the user, and money rows must keep their history (business rules on the ledger). The email is freed for a new sign-up.
- **The figures sentence is hidden until it has real data.** No zeros, no placeholder figures.
- **Execution mode: STRICT, not STANDARD.** The diff decides: session revocation, password change and deletion touch `apps/api/src/identity` (auth decisions, credentials). Security Questions answered below; an independent `/flow-review` is required before done.
- **Every access token names its session (`sid` claim = the refresh-token family id).** Needed for « cet appareil » and « Déconnecter les autres » on `/v1/me*` routes, which never receive the refresh cookie (path `/api/v1/auth`). The library draws the family id inside `TokenService.issue`, so `AuthService.signIn` spends the fresh refresh token once with a claims mapper that writes `sid` (one extra token row per sign-in, never seen by the browser); a family opened before this story gets `sid` at its next rotation. Alternatives rejected: a `Session.sid` column (a migration for the same information), re-signing the access token by hand (duplicates the library's signer), reading the refresh cookie (moving the routes under `/auth`).
- **The guard refuses an access token whose session is revoked, expired or someone else's.** With `sid`, signing a device out (« Déconnecter », « Déconnecter les autres », the device's own sign-out, a password change elsewhere) ends its access token at once instead of after its 15 minutes. Cost: the guard reads the account and the session in one query (`User LEFT JOIN Session` on its primary key, review round 1: one pooled connection per request, not two), on every request that carries an access cookie. Kept by the coordinator on 01/12/2026; a cache would bring back a revocation delay. This supersedes the 02-02 trade-off « the access cookie lives out its 15 minutes after sign-out »; `sessions.e2e-spec.ts` « logout clears cookies and revokes » now asserts the stricter 401, and its grace-window count reads 3 token rows (the sign-in's spent one). A token without `sid` is accepted only when signed before `SID_REQUIRED_AFTER` (identity.config.ts, 2026-12-01T00:00Z, review round 1): a future path that forgot `sid` is refused instead of escaping revocation; a `sid` that is not a string is refused. `GET /v1/me/sessions` and `revoke-others` answer a token without `sid` 401, so the browser refreshes into one that names its session and « Déconnecter » is never offered on this device unmarked.
- **Password change lives at `POST /v1/auth/password/change`, not under `/v1/me`.** Only `/api/v1/auth/*` receives the refresh cookie: the change sets `credentialsChangedAt` (as the 02-04 reset, so every earlier access token dies), revokes every other session, then renews this device's session from its cookie, after waiting out the second (`afterCredentialsChange`). No refresh cookie, or one of another account: every session is revoked and the cookies cleared. Wrong current passwords count in the sign-in limiter (five a minute per address and email): the route cannot be used to guess a password from a stolen session.
- **A social-only account sets its first password without a current one, within 10 minutes of a sign-in (review round 1, P1, coordinator's decision).** A session is bounded and revocable, a password is neither: a stolen 15-minute cookie must not become a lasting credential. The session the token names (`sid`) must have been created less than `REAUTH_WINDOW_MS` (10 min) ago and be live; otherwise 403 `REAUTH_REQUIRED`, a token without `sid` included. The web shows « Pour des raisons de sécurité, reconnectez-vous avec {services liés}, puis recommencez. » (only the linked service(s), review round 2; the API message stays generic) with a « Se reconnecter avec Google / Facebook » button that restarts the social sign-in with `next=/account` (a new session, so a fresh `createdAt`). The other sessions are revoked as for a change.
- **Every password set or change sends a notice email** (« Votre mot de passe a été modifié », with « Mot de passe oublié » as the way out), through `AccountEmails` after the answer, as the 02-04 emails. The answer of `POST /v1/auth/password/change` is now `200 { staysSignedIn }` (was 204): the web says « Tous vos appareils sont déconnectés : reconnectez-vous. » when no session could be kept instead of « celui-ci reste connecté ».
- **The kept session is the token's own (`record.familyId === sid`), and its renewal is signed after the change** (review round 1, P3-2/P3-3): a refresh cookie of another session keeps nothing; a renewal answered from the grace window with a pair signed before `credentialsChangedAt` is rotated once more.
- **Deletion requires `{ confirmation: "SUPPRIMER" }` server-side too**, not only in the form. Anonymised row: name « Compte supprimé », email `deleted-<id>@deleted.invalid` (RFC 2606, can never receive mail nor collide), password, `emailVerifiedAt`, social links and emailed links removed, `deletedAt` and `credentialsChangedAt` set, every session deleted (review round 1, P3-6: its device label goes with it; the refresh tokens cascade, and the guard and refresh refuse a missing session). The guard, refresh and sign-in already refuse `deletedAt` accounts. **The reader proves who they are first (review round 1, P2-1, coordinator's decision):** the current password for an account that has one (a wrong or missing one is 400 `INVALID_CREDENTIALS` and counts in the sign-in limiter), the same 10-minute recent sign-in as above for a social-only account (403 `REAUTH_REQUIRED`). The dialog/drawer has a « Mot de passe actuel » field (shown only with a password) and keeps « SUPPRIMER », with no placeholder. A notice email goes to the old address once the anonymisation committed (« Votre compte Binah Shelf est supprimé »): it says the account and its data cannot be restored and, if it was not them, to change their mailbox password and create a new account if they wish; no reply is offered (the sender has no monitored reply-to, review round 2).
- **No new user-agent dependency.** `device-label.ts` (02-02) already reduces the header to « Chrome · Android » at sign-in; the web shows « Appareil inconnu » for `null`.
- **« À venir » sections name what brings them, not an epic number** (« Elles arrivent avec la commande. »), in the reader's words: addresses (07), Mobile Money (08), notifications (11). Desktop: each is the board's section, its 32 px heading first like every `.grp h2`, then the label « À venir », the outline shelf and the sentence (review round 1); mobile: a `TapRow` opening the same state in an Overlay drawer (Compte-notifs-mobile's place).
- **Layout departures from the boards, by the story's scope.** Not built: the figures sentence and the mobile stats row (no orders), « Mes commandes », « Mes goûts », « Télécharger mes données », « Ouvrir ma boutique ». Added: a « Profil » section (name, email and its confirmation, linked providers) the story asks for, and « Se déconnecter » at the end of « Données & sécurité » on desktop. Mobile groups the password, devices and deletion in the « Données & sécurité » drawer as the board does; the password and deletion forms open as their own Overlay.
- **One field component for the account screens** (`components/auth/fields.tsx`, review round 1): `TextField` and `PasswordField` (« Afficher / Masquer ») shared by sign-in/up, reset and « Mon compte »; the name and password rules are those of sign-up (`signupSchema.shape.name`, `checkNewPassword`), not copies. zod 4.6 counts code points, as `Array.from` did: the reviewer's 41-emoji case does not differ, so this is a de-duplication with no behaviour change, held by an equivalence test.
- **Per-section states** (review round 1): `/v1/me/sessions` failing (not a 401) leaves the page with the device list's own `ErrorState` and « Réessayer » (`router.refresh()`); `/v1/me` failing is still the page's error. `loading.tsx` draws the header and rows as `Skeleton`s. « Cet appareil » reads « maintenant » (its `lastUsedAt` only moves on rotation).
- **Breakpoint token `wide` (≥ 901 px)** for the Compte board's wide layout: side table of contents and the 96 px avatar (72 px from 701 to 900 px). Documented in `docs/design/tokens.md`.
- **A drawer opened from « Données & sécurité » hands back to it** (mobile): put away without success, the security drawer opens again with focus on the row that opened the form. `SignOutButton` (02-02), unused since the page's own confirmation, is removed; its two cases are covered by the drawer/dialog sign-out test of `account.test.tsx`.
- **One page view makes three guarded calls** (`/v1/auth/me` in the layout, `/v1/me`, `/v1/me/sessions`), each one guard query: accepted, `/v1/me` adds `providers`, `hasPassword` and `memberSince` the shell does not need.
- **Two extra writes per sign-in** (`signIn` spends its first refresh token once to write `sid`: one more token row kept for the session's life, and the library's `saveRefreshToken` cleanup of expired sessions runs twice): accepted for the sign-in rate, recorded at review (P3-5).
- **Dates are formatted on the server** (`getFormatter`, `Africa/Douala`): « membre depuis mars 2026 », « il y a 3 jours », « maintenant » under two minutes. The client never formats a date, so no time-zone mismatch at hydration.

## Security Questions

- **Who may act, enforced where?** Every `/v1/me*` route carries `JwtAuthGuard` at the controller and reads only `@CurrentUser()` and the token's `sid`; no route takes a user id. `DELETE /v1/me/sessions/:id` updates `WHERE id AND userId AND revokedAt IS NULL`: another reader's id is a 404 and revokes nothing (`account.e2e-spec.ts::foreign session 404`). Password change is guarded the same way and checks the current password server-side.
- **Hostile input, validated where?** DTOs with `whitelist` + `forbidNonWhitelisted`: name trimmed, 1–80 (`UpdateProfileDto`; an extra `id` field is a 400), passwords 1–128 / 8–128 (`ChangePasswordDto`), `confirmation` must equal `SUPPRIMER` (`DeleteAccountDto`). The session id parameter only feeds a parameterised `updateMany`.
- **What could leak?** `AccountDto` and `DeviceSessionDto` carry no hash, token or raw user agent (`profile` and `devices` tests assert no `hash|token`). Session ids are the family ids, opaque, the reader's own only. The deleted account's email is replaced, not kept.
- **Who can make a session lasting?** Setting a first password or deleting the account needs the current password, or a sign-in of less than 10 minutes on the token's own session; both send a notice email to the owner.
- **What proves the boundary?** `apps/api/test/identity/account.e2e-spec.ts` (25 tests after review round 1; mutations listed in tasks.md Result). Red→green: dropping `userId` from `signOutDevice`'s filter fails « foreign session 404 » and « list, revoke one »; dropping the guard's session check fails « a sign-out ends the access token at once », « an access token naming a session that is not its own » and « list, revoke one, revoke others ». Web: dropping the `SUPPRIMER` check in `lib/account-client.ts` fails both deletion tests of `__tests__/account.test.tsx`.

## Test Plan

- API: Supertest e2e for criteria 1–6.
- Web: Vitest for the sections and the deletion confirmation.
- Browser: `cdt` at 390 and 1440 px for criteria 7–8, then the Android emulator for the drawers and the keyboard, closed afterwards.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | rename | `apps/api/test/identity/account.e2e-spec.ts::rename and 81 chars refused`; `cdt` |
| 2 | password change keeps this session | `apps/api/test/identity/account.e2e-spec.ts::change password revokes the others`; social-only first password |
| 3 | wrong current password | `apps/api/test/identity/account.e2e-spec.ts::wrong current password` |
| 4 | devices | `apps/api/test/identity/account.e2e-spec.ts::list, revoke one, revoke others` |
| 5 | not another user's session | `apps/api/test/identity/account.e2e-spec.ts::foreign session 404` |
| 6 | delete | `apps/api/test/identity/account.e2e-spec.ts::delete anonymises, frees the email, revokes` |
| 7 | drawer vs dialog | `apps/web/__tests__/account.test.tsx`; `cdt` + emulator |
| 8 | boards, « à venir », no fake figures | `apps/web/__tests__/account.test.tsx::no figures without orders`, `::three « à venir » sections`; `cdt` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; no schema change. Sessions opened meanwhile keep a `sid` claim the old guard ignores.
