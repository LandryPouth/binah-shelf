# Story 02-05 — Se connecter avec Google ou Facebook

## User Value

A reader signs in with one tap through Google or Facebook, as on Bethl (rule C1), and lands on the same account they would have with their email.

## Requirements

- Server flow, as in Bethl:
  - `GET /v1/auth/social/:provider` (`google` | `facebook`) redirects to the provider with `state` (random, in a short-lived httpOnly cookie) and PKCE where the provider supports it;
  - `GET /v1/auth/social/:provider/callback` checks `state`, exchanges the code, and reads the profile (id, email, name, whether the email is verified).
- `SocialAccount` (provider, providerUserId unique per provider, userId), one migration. After the callback, the account is found or created in this order:
  1. a known `(provider, providerUserId)` signs that user in;
  2. otherwise, an existing user with the same email is linked, **only if the provider says the email is verified**; directly only when Google is the authority for the address (`@gmail.com`, or a Workspace `hd` matching its domain), else after the confirmation link below (decision of 01/12/2026, plan.md);
  3. otherwise a new user is created (no password, its address verified). An address the provider does not vouch for (Facebook's, always) is first confirmed through the link below (decision of 30/11/2026, plan.md).
- Then the same cookies as 02-01, and a redirect to the `next` kept in the state (same-site paths only).
- A provider without an email (Facebook allows that) → a page asks for an email, then confirms it through the 02-04 link before linking.
- Configuration:
  - `GOOGLE_CLIENT_ID/SECRET` and `FACEBOOK_APP_ID/SECRET` in `.env`;
  - `GET /v1/auth/providers` lists the configured ones;
  - the Connexion page shows a button only for a configured provider. With no keys (today), there are no buttons and no layout gap.
- Errors (denied consent, provider error, bad state) → back to `/login` with a French message, never a raw error page.

## Acceptance Criteria

- [x] Given Google configured and a mocked provider returning a verified email unknown to Binah, when the callback completes, then a user is created without a password, signed in with the session cookies, and redirected to `next`.
- [x] Given an existing email account and a mocked Google profile with the same verified email (a Gmail address, or a Workspace one with its `hd`; any other address is confirmed by link first, decision of 01/12/2026), when the callback completes, then the `SocialAccount` is linked to that user (no second user) and they are signed in.
- [x] Given a mocked profile whose email is **not** verified and matches an existing account, when the callback completes, then no link is made: the reader is asked to sign in with their password first.
- [x] Given a callback whose `state` does not match the cookie, when it arrives, then the API refuses it and the reader lands on `/login` with « La connexion avec Google n'a pas abouti ».
- [x] Given no provider keys in `.env`, when `/login` renders, then no social button is shown and `GET /v1/auth/social/google` answers 404.
- [x] Given Google configured, when `/login` renders at 390 px and 1440 px, then the « Continuer avec Google » button matches the Connexion boards.

## Edge Cases

- The user cancels at the provider → `/login`, no message beyond « Connexion annulée ».
- A social-only account asks for a password reset → handled in 02-04 (it is offered the provider).
- Facebook with no email → ask for an email (above); it is never stored unverified as the account's email.
- A provider id already linked to another user → refused (no silent account switch).
- Linking a provider to an existing account that has a password (follow-up of 02-04 review round 1) → a password set by someone else must not survive: whoever pre-registered the address (an unconfirmed sign-up, before the owner) would otherwise keep a way in. Either require that password (sign in with it, then link), or, when linking by the provider's verified email, clear the password (`passwordHash` null, `credentialsChangedAt` set) and revoke every session of the account before signing in with the provider. A new sign-in path also waits out `credentialsChangedAt` as `AuthService.login` does (`afterCredentialsChange`), or its first token is refused.

## UX

Boards: Connexion*, for the button pair « Continuer avec Google » / « Continuer avec Facebook » above the « ou » separator.

## Out of Scope

- Unlinking a provider from the account page. 02-06 lists linked providers read-only; unlinking can be added later if asked.
