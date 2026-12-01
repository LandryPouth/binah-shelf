# Story 02-04 — Mot de passe oublié et confirmation de l'email

## User Value

A reader who forgot their password gets back in from their inbox. A new reader confirms their email address, without being blocked meanwhile (decision of 28/11/2026).

## Requirements

- Dependency from 02-03 (review round 1): once email confirmation ships, `@Roles('ADMIN')` should require a verified email, and `admin:grant` can drop its `--unverified` override.

- Mail adapter `MailSender` in `apps/api/src/notifications/mail/` (or `common/mail`):
  - `ResendMailSender` when `RESEND_API_KEY` is set;
  - otherwise `DevMailSender`, which writes the email's subject and link to the dev log. Production refuses to start without a key.
  - Emails are plain French text plus a simple HTML version: the logo's name, one line, one button.
- `POST /v1/auth/password/forgot` {email}:
  - always answers 202, whether or not the account exists;
  - for an existing account with a password, sends a link `/reset-password?token=…`;
  - the token is random, stored hashed, single use, valid 30 minutes; a new request voids the previous one.
- `POST /v1/auth/password/reset` {token, password}:
  - sets the new password and revokes every session of the user;
  - answers 400 `RESET_TOKEN_INVALID` for an unknown, used or expired token.
- Email confirmation:
  - at sign-up (and on request, `POST /v1/auth/email/send-confirmation`), send a link `/confirm-email?token=…`, valid 48 h, single use;
  - `POST /v1/auth/email/confirm` sets `emailVerifiedAt`;
  - `GET /v1/auth/me` already exposes `emailVerified`.
- Throttling: forgot and send-confirmation allow at most 3 requests per 15 minutes per email and per IP.
- Web:
  - `/forgot-password`, `/reset-password` and `/confirm-email` pages in the style of the Connexion boards;
  - while the email is not confirmed, a quiet banner on the signed-in pages says « Confirmez votre adresse email » and offers « Renvoyer le lien ». It can be dismissed for the session.
  - The epic 07 checkout will require `emailVerified`; here it is only exposed.
- Check Resend's current free-tier limits on resend.com/pricing and record them, with the date, in `## Decisions`.

## Acceptance Criteria

- [x] Given an existing account, when the reader asks for a reset, then the API answers 202 and the mail adapter receives one email to that address with a `/reset-password?token=` link.
- [x] Given an unknown email, when a reset is asked, then the API answers the same 202 and no email is sent.
- [x] Given a valid reset token, when the reader sets a new 8-character password, then they can sign in with it, the old password fails, and every session the user had is revoked.
- [x] Given a used or 31-minute-old token, when it is submitted, then the API answers 400 `RESET_TOKEN_INVALID`.
- [x] Given a new account, when it is created, then a confirmation email is sent. Until the link is followed, `/v1/auth/me` says `emailVerified: false` and the banner shows; after it, `true` and the banner is gone.
- [x] Given four reset requests within 15 minutes for one email, when the fourth arrives, then the API answers 429.
- [x] Given no `RESEND_API_KEY` in development, when an email is sent, then its link appears in the dev log. Neither the token nor the email address appears in any log line in production mode.

## Edge Cases

- Social-only account (no password, 02-05) asking for a reset → the email offers to sign in with that provider instead.
- Resend down or erroring:
  - forgot still answers 202;
  - the failure is logged with its code;
  - sign-up still succeeds, and the banner lets the reader resend later.
- The reset link opened while signed in as someone else → the reset applies to the token's owner, and the current session is signed out.

## UX

Boards: Connexion*, for the forms' look. The banner uses the shell's quiet notice style (board Etats), not a permanent warning (RULES: no permanent warning banner). It is dismissible and shown only while relevant.

## Out of Scope

- The requirement at checkout (epic 07);
- the sending domain's DNS (epic 12);
- notification emails (epic 11).
