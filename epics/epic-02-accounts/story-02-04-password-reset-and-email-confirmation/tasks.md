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

- [ ] (before: deploy) Create the Resend account, put `RESEND_API_KEY` in the API's production env, and verify the sending domain (epic 12)
- [ ] (before: deploy) Set `FRONTEND_URL` in the API's production env: the API now refuses to start without it outside development (it is the origin of the emailed links)
- [ ] (before: deploy) Apply the migration `20261130120000_one_time_tokens` (`prisma migrate deploy`) on each database; the developer database `binah` has not been migrated by this story
- [ ] (before: first admin) An existing ADMIN whose address is not confirmed loses the admin space: confirm it (« Renvoyer le lien » on any page while signed in), then use it again

## Result

- API: `common/mail` (`MailSender`, `ResendMailSender` over `fetch`, `DevMailSender`, `composeMail`, `MailModule`); `identity`: `OneTimeToken` table + migration, `OneTimeTokens`, `MailRequestLimits`, `AccountEmails`, routes `POST /v1/auth/password/forgot|reset`, `POST /v1/auth/email/send-confirmation|confirm`; confirmation sent after sign-up; access tokens older than a reset refused (`credentialsChangedAt`); `@Roles('ADMIN')` needs `emailVerified`; `admin:grant` has no `--unverified` any more; `FRONTEND_URL` required outside development.
- Web: `/forgot-password`, `/reset-password`, `/confirm-email` (Connexion look: serif title and italic line, fields and ink button of the sheet), the « Confirmez votre adresse email » reminder in the reader shell (resend, dismiss for the session), `requireRole` mirrors the ADMIN rule, `accountEmails` messages sent to the browser.
- Tests: `test/identity/{password-reset,email-confirmation,account-emails-logs}.e2e-spec.ts`, `src/common/mail/dev-mail-sender.spec.ts`, `identity.spec.ts` (web origin), `roles.e2e-spec.ts` (unconfirmed admin), `grant-role.spec.ts`; web `account-emails.test.tsx`, `confirm-banner.test.tsx`, `session.test.ts`, `client-messages.test.ts`; shared `accounts.test.ts`. Mutation checks: see plan.md Security Questions.
- Browser (`cdt`, API on 8300 with the test database `binah_e02d_test`, web on 3300, no Resend key so links went to the dev log): one fresh account signed up; reminder shown at 1440 and 390; « mot de passe oublié » at 390 → « regardez votre boîte mail »; the reset link from the dev log → new password at 390 → « Mot de passe changé », signed out; old password refused, new one accepted at 1440, reminder gone (the reset confirmed the address); the confirmation link → « Adresse confirmée », the same link again → « Ce lien n’est plus valable »; `/forgot-password` at 1440. No console error; the API log held neither the address nor a token outside the `[mail]` dev lines. Gap: the pages sit in the reader shell under the bar, not over the illustrated « wall » background of the Connexion board (that background belongs to the auth modal's sheet); the reminder wraps to two lines at 390.
- One real send through Resend (to Resend's sandbox address `delivered@resend.dev`, not a person): accepted.

### Rollback Notes

- Revert the story's commit. Data: the migration adds the `OneTimeToken` table, the `OneTimeTokenPurpose` enum and `User.credentialsChangedAt`; to undo on a database, by hand: `DROP TABLE "OneTimeToken"; DROP TYPE "OneTimeTokenPurpose"; ALTER TABLE "User" DROP COLUMN "credentialsChangedAt";` and delete the row of `20261130120000_one_time_tokens` from `_prisma_migrations`.
- Config: `RESEND_API_KEY` and `FRONTEND_URL` become required outside development; without the revert, a deploy missing them refuses to start (intended).
- Admins: after a revert, `admin:grant --unverified` comes back and unconfirmed admins regain access.
