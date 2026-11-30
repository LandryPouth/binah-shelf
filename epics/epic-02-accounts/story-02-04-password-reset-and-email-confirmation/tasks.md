# Tasks — Story 02-04

## Status

in-progress

## Pre-Implementation

- [x] Read `RULES.md`, this story's `spec.md` and `plan.md`; Resend SDK docs via `ctx7`; check Resend's free tier and record it

## Implementation

- [x] `MailSender`, Resend and dev implementations; production refuses to start without a key
- [x] `OneTimeToken`; forgot and reset; sessions revoked on reset
- [x] Confirmation at sign-up, resend, confirm
- [x] Web pages and the dismissible banner
- [x] `@Roles('ADMIN')` requires a confirmed address; `admin:grant` drops `--unverified` (02-03 follow-up)

## Validation

- [x] Commands of `plan.md` green
- [x] Reset round trip in `cdt` at 390 px and 1440 px, using the link from the dev log

## Human to-do

- [ ] (before: deploy) Create the Resend account, put `RESEND_API_KEY` and `EMAIL_FROM` (a sender on the verified domain, e.g. `Binah Shelf <bonjour@…>`) in the API's production env, and verify the sending domain (epic 12): the API refuses to start without either outside development
- [ ] (before: deploy) Set `FRONTEND_URL` in the API's production env: the API now refuses to start without it outside development (it is the origin of the emailed links)
- [ ] (before: deploy) Apply the migration `20261130120000_one_time_tokens` (`prisma migrate deploy`) on each database; the developer database `binah` has not been migrated by this story
- [ ] (before: deploy) Every ADMIN whose address is not confirmed loses the admin space (and admin API routes answer 403) as soon as this ships. Before deploying, list them on each database: `SELECT id, "createdAt" FROM "User" WHERE role = 'ADMIN' AND "emailVerifiedAt" IS NULL AND "deletedAt" IS NULL;` and have each confirm their address (« Renvoyer le lien » in the reminder pill while signed in, then the link); until then they see the « réservé » state with the reminder

## Result

- API: `common/mail` (`MailSender`, `ResendMailSender` over `fetch`, `DevMailSender`, `composeMail`, `MailModule`); `identity`: `OneTimeToken` table + migration, `OneTimeTokens`, `MailRequestLimits`, `AccountEmails`, routes `POST /v1/auth/password/forgot|reset`, `POST /v1/auth/email/send-confirmation|confirm`; confirmation sent after sign-up; access tokens older than a reset refused (`credentialsChangedAt`); `@Roles('ADMIN')` needs `emailVerified`; `admin:grant` has no `--unverified` any more; `FRONTEND_URL` required outside development.
- Web: `/forgot-password`, `/reset-password`, `/confirm-email` (Connexion look: serif title and italic line, fields and ink button of the sheet), the « Confirmez votre adresse email » reminder in the reader shell (resend, dismiss for the session), `requireRole` mirrors the ADMIN rule, `accountEmails` messages sent to the browser.
- Tests: `test/identity/{password-reset,email-confirmation,account-emails-logs}.e2e-spec.ts`, `src/common/mail/dev-mail-sender.spec.ts`, `identity.spec.ts` (web origin), `roles.e2e-spec.ts` (unconfirmed admin), `grant-role.spec.ts`; web `account-emails.test.tsx`, `confirm-banner.test.tsx`, `session.test.ts`, `client-messages.test.ts`; shared `accounts.test.ts`. Mutation checks: see plan.md Security Questions.
- Browser (`cdt`, API on 8300 with the test database `binah_e02d_test`, web on 3300, no Resend key so links went to the dev log): one fresh account signed up; reminder shown at 1440 and 390; « mot de passe oublié » at 390 → « regardez votre boîte mail »; the reset link from the dev log → new password at 390 → « Mot de passe changé », signed out; old password refused, new one accepted at 1440, reminder gone (the reset confirmed the address); the confirmation link → « Adresse confirmée », the same link again → « Ce lien n’est plus valable »; `/forgot-password` at 1440. No console error; the API log held neither the address nor a token outside the `[mail]` dev lines. Gap: the pages sit in the reader shell under the bar, not over the illustrated « wall » background of the Connexion board (that background belongs to the auth modal's sheet); the reminder wraps to two lines at 390.
- One real send through Resend (to Resend's sandbox address `delivered@resend.dev`, not a person): accepted.

### Review round 1 (2026-11-30)

- Every finding fixed, none parked (detail and mutation checks: plan.md Review findings, Round 1). API: `credentialsChangedAt` rounded up and login waits out that second; reset checks the token before hashing (`OneTimeTokens.isLive`); `issue` behind an advisory lock; `EMAIL_FROM` required outside development; the confirmation email says « Si vous n’avez pas créé ce compte, ignorez cet email ». Web: `/confirm-email` confirms on « Confirmer mon adresse » only (one POST per click, `failed` retry state); `/reset-password` without a token shows the invalid-link state; `?token` dropped from the address bar; the three pages moved to `app/(connexion)/`, full pages of the Connexion board (`ConnexionBackdrop`, glass sheet, 46 px title, tokens `radius-sheet`, `radius-wall-spine`); the reminder is the Etats pill (`NoticePill` in `packages/ui`, shared with `OfflineState`; `ShellNotices` stacks it with the offline pill) in the reader, seller and admin frames and on the « réservé » state (`RoleSection` passes the user to the shell); focus moves to new titles, to the close button after « Renvoyer », to the page after closing; errors cleared on edit and re-announced. Docs: 02-03 tasks.md no longer mentions `--unverified`; 02-05 spec Edge Cases carries the social-linking follow-up.
- Tests added: API `password-reset.e2e-spec.ts` (same-second token, hash after lookup, concurrent links), `email-confirmation.e2e-spec.ts` (the « ignorez » line), `dev-mail-sender.spec.ts` (`EMAIL_FROM`); web `account-emails.test.tsx` (no confirm on arrival, one POST per click under StrictMode, failed retry, empty tokens, token dropped, focus, alerts), `confirm-banner.test.tsx` (pill, focus, reader layout wiring, seller frame, « réservé » state, Connexion layout), `role-gate.test.tsx`, `client-messages.test.ts` (seller gets `accountEmails`).
- Browser (`cdt`, API 8300 on `binah_e02d_test`, web 3300, servers stopped after): sign-up → reminder pill at 390 (message on two lines inside the pill, beside « Renvoyer le lien » and the close button) and 1440 (one line); confirmation link at 390 → Connexion page, no request on arrival, `?token` gone from the address, « Confirmer mon adresse » → one `POST /email/confirm` 204 → « Adresse confirmée »; `/forgot-password` at 1440 → « Regardez votre boîte mail », focus on the title; reset link at 1440 → Connexion page, token dropped, new password saved, old password 401, new 200; `/reset-password` without a token at 390 → « Ce lien n’est plus valable » + « Demander un nouveau lien ». No console error. Note: on `/confirm-email` the bar said « Continuer sans compte » although just signed up, because `/me` answered 401 there: the shared browser's `localhost` cookies (cookies ignore the port) were overwritten by another local app; the signed-in label is covered by `confirm-banner.test.tsx`. Screenshots in the session scratchpad, not committed.

### Review round 2 (2026-11-30)

- P1 fixed: `AuthService.login` re-reads the user under `FOR SHARE` after creating the session and revokes it (401) if a reset changed the credentials meanwhile; the sign-in rehash writes only over the hash it checked. P3 fixed: `useLinkToken` drops `?token` with a non-Next history state and keeps the token in memory, so `router.refresh()` no longer writes it back and the done screens survive the refresh. Detail, red output and mutation: plan.md Review findings, Round 2.
- Tests added: API `password-reset.e2e-spec.ts` (two login/reset interleavings); web `account-emails.test.tsx` (token not back after refresh, done screen kept, another link starts over).

### Rollback Notes

- Revert the story's commit. Data: the migration adds the `OneTimeToken` table, the `OneTimeTokenPurpose` enum and `User.credentialsChangedAt`; to undo on a database, by hand: `DROP TABLE "OneTimeToken"; DROP TYPE "OneTimeTokenPurpose"; ALTER TABLE "User" DROP COLUMN "credentialsChangedAt";` and delete the row of `20261130120000_one_time_tokens` from `_prisma_migrations`.
- Config: `RESEND_API_KEY` and `FRONTEND_URL` become required outside development; without the revert, a deploy missing them refuses to start (intended).
- Admins: after a revert, `admin:grant --unverified` comes back and unconfirmed admins regain access.
