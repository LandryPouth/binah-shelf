# Tasks — Story 02-05

## Status

in-progress

## Pre-Implementation

- [x] Read `RULES.md`, this story's `spec.md` and `plan.md`, the reference app's social auth service, controller and link spec; check the current Graph API version (`v27.0` in Meta's docs on 2026-11-30; PKCE documented on `/oauth/access_token`)

## Implementation

- [x] `SocialAccount`; Google and Facebook providers; `state` + PKCE
- [x] Find, link or create, in that order; missing-email path through the 02-04 confirmation
- [x] `GET /v1/auth/providers`; buttons only when configured; French error messages

## Validation

- [ ] Commands of `plan.md` green (`ai-flow verify`)
- [x] `/login` with keys in `cdt` at 390 px and 1440 px

## Human to-do

- [ ] (before: the first real sign-in) **Google Cloud console**, OAuth client of type « Application Web » (APIs & Services → Identifiants), consent screen with the scopes `openid`, `email`, `profile`:
  - Authorized redirect URIs: `http://localhost:3000/api/v1/auth/social/google/callback` (dev) and `https://<production web domain>/api/v1/auth/social/google/callback` (prod). Every origin of `FRONTEND_URL` a reader may click from needs its own entry (apex and `www`, a preview, or `http://localhost:3105/api/v1/auth/social/google/callback` for the agent's browser checks).
  - Authorized JavaScript origins: none needed (server flow; no Google script on the page).
  - Keys in `apps/api/.env`: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (both, or neither).
- [ ] (before: the first real sign-in) **Meta for Developers**, app with the « Facebook Login » product (permissions `email`, `public_profile`):
  - Facebook Login → Settings → Valid OAuth Redirect URIs: `http://localhost:3000/api/v1/auth/social/facebook/callback` (dev) and `https://<production web domain>/api/v1/auth/social/facebook/callback` (prod); keep « Use Strict Mode for redirect URIs » and « Enforce HTTPS » on (localhost is allowed).
  - Settings → Basic: App Domains `<production web domain>` (and `localhost` in dev), Site URL `https://<production web domain>/`.
  - Keys in `apps/api/.env`: `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET`.
- [ ] (prod) `FRONTEND_URL` lists the production web origin(s) above: the `redirect_uri` is built from the origin the reader clicked on, among those.
- [x] (decision) plan.md Decisions « Facebook's email is never treated as verified »: confirmed on 30/11/2026 (« confirmer l'adresse d'abord »).

## Result

- API (`apps/api/src/identity/social/`): `social.config.ts` (keys from the environment, both or neither), `social-providers.ts` (Google and Facebook over an injected `fetch`: PKCE S256, profile checked as hostile input, `appsecret_proof`), `social-cookies.ts` (HMAC-sealed flow cookies, `safeNextPath`), `social-accounts.service.ts` (find, link or create; password cleared and sessions revoked on link), `social-sign-in.service.ts` (start, callback, typed address, link), `social.controller.ts` (`GET /v1/auth/providers`, `GET /v1/auth/social/:provider`, `GET …/callback`, `POST /v1/auth/social/email`, `POST /v1/auth/social/email/confirm`). `SocialAccount` table + `SocialProvider` enum (migration `20261130180000_social_accounts`). `AuthService.signInWithProvider` (wait-out and re-read as `login`); `SessionResponses` (session cookies, shared with `AuthController`); `AccountEmails.sendSocialLink` and `sendPasswordRemoved`; `GET /v1/auth/social/pending`; `credentialsChangeTime` shared with the reset. OpenAPI and client types regenerated.
- Web: `SocialButtons` (« Google » / « Facebook » side by side, or one full width, then « ou avec votre email »; nothing without keys) in the auth modal's two forms; providers read once a minute by the root layout (`lib/social-providers.ts`); `/login?social=…&provider=…` carried into the modal (`toAuthModal`) and said in French; `/complete-email` (ask for an address, prefilled with the provider's when it gave one, then « Confirmer mon adresse » from the link, on to `next`).
- Tests: API `test/identity/social.e2e-spec.ts` (30), `src/identity/social/social-cookies.spec.ts` (16), `social-providers.spec.ts` (15); web `__tests__/social-buttons.test.tsx` (16), `auth-redirect.test.ts` (+1). Run as single files on `binah_e02e_test`, green; existing `auth.e2e-spec.ts`, `password-reset.e2e-spec.ts`, auth-modal, client-messages, shell, session-wiring still green. Mutation checks: plan.md Security Questions.
- Review round 1 (independent): every finding fixed or flagged, detail in plan.md « Review findings, round 1 ».
- Browser (`cdt`, API on 4105 on `binah_e02e_test` with `FRONTEND_URL=http://localhost:3105` and the keys of `apps/api/.env`, web on 3105, servers stopped after): `/login` at 1440 → auth dialog with « Google » / « Facebook » side by side (outline buttons, brand marks), then « ou avec votre email », as the Connexion board; at 390 → bottom drawer, same pair, and `?social=failed&provider=google&next=/search` shows « La connexion avec Google n’a pas abouti… » above them, buttons carrying `next=/search`. Through the web's rewrite, `/api/v1/auth/social/google` answers 302 to Google with `redirect_uri=http://localhost:3105/api/v1/auth/social/google/callback` (the clicked origin), PKCE S256 and a sealed `social_state` cookie; a callback without that cookie → `/login?social=failed&provider=google`. `/complete-email?provider=facebook` at 1440 on the Connexion backdrop. No real sign-in completed (no provider consent). Console: only the expected 400 of `GET /api/v1/auth/social/pending` on `/complete-email` with no sign-in waiting. Screenshots in the session scratchpad, not committed.
- Risk: a reader who had a password and signs in with Google for the first time loses that password (cleared on link, plan.md Decisions); 02-06 could offer to set one again. Facebook readers always confirm their address once by link.

### Rollback Notes

- Revert the story's commit. Data: `DROP TABLE "SocialAccount"; DROP TYPE "SocialProvider";` and delete the row of `20261130180000_social_accounts` from `_prisma_migrations`. Accounts created by Google or Facebook keep no password: after a revert they can only get one through « mot de passe oublié » once that path offers it.
- Config: none required; without keys nothing shows. A half-set pair (`GOOGLE_CLIENT_ID` without its secret) refuses to start the API (intended).
