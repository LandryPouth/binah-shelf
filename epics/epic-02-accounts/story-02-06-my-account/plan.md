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
- **The guard refuses an access token whose session is revoked, expired or someone else's.** With `sid`, signing a device out (« Déconnecter », « Déconnecter les autres », the device's own sign-out, a password change elsewhere) ends its access token at once instead of after its 15 minutes. Cost: one more primary-key read of `Session` (`id` is its primary key, `select` of three columns) on every request that carries an access cookie, run in parallel with the user read the guard already did, so it adds no round trip of latency, only one indexed query of load per request. Kept by the coordinator on 01/12/2026, for the reviewers to weigh; a cache would bring back a revocation delay. This supersedes the 02-02 trade-off « the access cookie lives out its 15 minutes after sign-out »; `sessions.e2e-spec.ts` « logout clears cookies and revokes » now asserts the stricter 401, and its grace-window count reads 3 token rows (the sign-in's spent one). A token without `sid` (issued before this deploy) is accepted for its remaining 15 minutes; `revoke-others` answers it 401 so the browser refreshes into a token that names its session.
- **Password change lives at `POST /v1/auth/password/change`, not under `/v1/me`.** Only `/api/v1/auth/*` receives the refresh cookie: the change sets `credentialsChangedAt` (as the 02-04 reset, so every earlier access token dies), revokes every other session, then renews this device's session from its cookie, after waiting out the second (`afterCredentialsChange`). No refresh cookie, or one of another account: every session is revoked and the cookies cleared. Wrong current passwords count in the sign-in limiter (five a minute per address and email): the route cannot be used to guess a password from a stolen session.
- **A social-only account sets its first password without a current one.** As the story says; whoever holds the session could already act as the reader. The other sessions are revoked as for a change.
- **Deletion requires `{ confirmation: "SUPPRIMER" }` server-side too**, not only in the form. Anonymised row: name « Compte supprimé », email `deleted-<id>@deleted.invalid` (RFC 2606, can never receive mail nor collide), password, `emailVerifiedAt`, social links and emailed links removed, `deletedAt` and `credentialsChangedAt` set, every session revoked. The guard, refresh and sign-in already refuse `deletedAt` accounts. No re-authentication asked: not in the story (STRICT note for the review).
- **No new user-agent dependency.** `device-label.ts` (02-02) already reduces the header to « Chrome · Android » at sign-in; the web shows « Appareil inconnu » for `null`.
- **« À venir » sections name what brings them, not an epic number** (« Elles arrivent avec la commande. »), in the reader's words: addresses (07), Mobile Money (08), notifications (11). Desktop: each is the board's section with the `EmptyState` (label « À venir », outline shelf) in its place; mobile: a `TapRow` opening the same state in an Overlay drawer (Compte-notifs-mobile's place).
- **Layout departures from the boards, by the story's scope.** Not built: the figures sentence and the mobile stats row (no orders), « Mes commandes », « Mes goûts », « Télécharger mes données », « Ouvrir ma boutique ». Added: a « Profil » section (name, email and its confirmation, linked providers) the story asks for, and « Se déconnecter » at the end of « Données & sécurité » on desktop. Mobile groups the password, devices and deletion in the « Données & sécurité » drawer as the board does; the password and deletion forms open as their own Overlay.
- **Dates are formatted on the server** (`getFormatter`, `Africa/Douala`): « membre depuis mars 2026 », « il y a 3 jours », « maintenant » under two minutes. The client never formats a date, so no time-zone mismatch at hydration.

## Security Questions

- **Who may act, enforced where?** Every `/v1/me*` route carries `JwtAuthGuard` at the controller and reads only `@CurrentUser()` and the token's `sid`; no route takes a user id. `DELETE /v1/me/sessions/:id` updates `WHERE id AND userId AND revokedAt IS NULL`: another reader's id is a 404 and revokes nothing (`account.e2e-spec.ts::foreign session 404`). Password change is guarded the same way and checks the current password server-side.
- **Hostile input, validated where?** DTOs with `whitelist` + `forbidNonWhitelisted`: name trimmed, 1–80 (`UpdateProfileDto`; an extra `id` field is a 400), passwords 1–128 / 8–128 (`ChangePasswordDto`), `confirmation` must equal `SUPPRIMER` (`DeleteAccountDto`). The session id parameter only feeds a parameterised `updateMany`.
- **What could leak?** `AccountDto` and `DeviceSessionDto` carry no hash, token or raw user agent (`profile` and `devices` tests assert no `hash|token`). Session ids are the family ids, opaque, the reader's own only. The deleted account's email is replaced, not kept.
- **What proves the boundary?** `apps/api/test/identity/account.e2e-spec.ts` (14 tests). Red→green: dropping `userId` from `signOutDevice`'s filter fails « foreign session 404 » and « list, revoke one »; dropping the guard's session check fails « a sign-out ends the access token at once », « an access token naming a session that is not its own » and « list, revoke one, revoke others ». Web: dropping the `SUPPRIMER` check in `lib/account-client.ts` fails both deletion tests of `__tests__/account.test.tsx`.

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
