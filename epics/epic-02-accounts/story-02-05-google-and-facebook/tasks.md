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
- Web: `SocialButtons` (« Google » / « Facebook » side by side, or one full width, then « ou avec votre email »; nothing without keys) in the auth modal's two forms; providers read once a minute by the root layout (`lib/social-providers.ts`); `/login?social=…&social_provider=…` carried into the modal (`toAuthModal`) and said in French; `/complete-email` (ask for an address, prefilled with the provider's when it gave one, then « Confirmer mon adresse » from the link, on to `next`).
- Tests: API `test/identity/social.e2e-spec.ts` (49), `src/identity/social/social-cookies.spec.ts` (17), `social-providers.spec.ts` (23); shared `packages/shared/src/safe-next.test.ts` (12); web `__tests__/social-buttons.test.tsx` (28), `social-providers.test.ts` (3), `auth-redirect.test.ts` (+1). Run as single files on `binah_e02e_test`, green; existing `auth.e2e-spec.ts`, `password-reset.e2e-spec.ts`, auth-modal, client-messages, shell, session-wiring still green. Mutation checks: plan.md Security Questions.
- Review round 1 (independent): every finding fixed or flagged, detail in plan.md « Review findings, round 1 ».
- Review round 2 (independent security and UI reviewers): every finding fixed with a test that goes red without it, security P2-3 included, decided by the product owner on 01/12/2026 (« Confirmer sauf Gmail »); detail in plan.md « Review findings, round 2 ». Run as single files (API e2e `social`, `password-reset`; API unit `src/identity`; web `social-buttons`, `social-providers`, `auth-redirect`, `safe-next`, `overlays`, `navigation`; shared `safe-next`), tsc, oxlint, `check-tokens`, `check-messages`: green. Full suite and verify pending.
- Browser (`cdt`, API on 4105 on `binah_e02e_test` with `FRONTEND_URL=http://localhost:3105` and the keys of `apps/api/.env`, web on 3105, servers stopped after): `/login` at 1440 → auth dialog with « Google » / « Facebook » side by side (outline buttons, brand marks), then « ou avec votre email », as the Connexion board; at 390 → bottom drawer, same pair, and `?social=failed&provider=google&next=/search` shows « La connexion avec Google n’a pas abouti… » above them, buttons carrying `next=/search`. Through the web's rewrite, `/api/v1/auth/social/google` answers 302 to Google with `redirect_uri=http://localhost:3105/api/v1/auth/social/google/callback` (the clicked origin), PKCE S256 and a sealed `social_state` cookie; a callback without that cookie → `/login?social=failed&provider=google`. `/complete-email?provider=facebook` at 1440 on the Connexion backdrop. No real sign-in completed (no provider consent). Console: only the expected 400 of `GET /api/v1/auth/social/pending` on `/complete-email` with no sign-in waiting (the browser check predates round 2: that answer is now a 200, the parameter `social_provider`, the state cookie `social_state_<id>`). Screenshots in the session scratchpad, not committed.
- Review round 3 (targeted, no P1 or P2): the eight P3s fixed with a test that goes red without each, or recorded in plan.md Decisions (cross-site cancel without `state`, the wasted email round trip before « déjà relié », single use and replay of the state cookie); detail in plan.md « Review findings, round 3 ».
- Browser, round 2 (`cdt`, API on 4105 on `binah_e02e_test`, web on 3105, servers stopped after): `/complete-email?provider=facebook` with nothing waiting at 1440 → « Cette connexion / n’est plus en attente. », the title focused, no form, « Retour à la connexion », no console error (`GET …/social/pending` 200). `/login?social=cancelled&social_provider=facebook&next=/search` at 1440 → « Connexion annulée. » as a status in `ink-2`, the buttons with the `line-strong` outline, the Facebook mark a white « f » on blue, both carrying `next=/search`. At 390 → bottom drawer, `?social=failed&social_provider=google` as a danger alert; a tapped Google button shows « Un instant… », `aria-busy`, outline `#B7BFCA`. Start through the rewrite: 302 to Google, `cache-control: no-store`, `social_state_<id>` cookie (Max-Age 600, HttpOnly, Lax, path `/api/v1/auth/social`), `redirect_uri` of 3105, PKCE S256. The Gmail / non-Gmail paths were not checked in the browser (a real provider consent would be needed); they are covered by the e2e tests with the faked provider. Screenshots in the session scratchpad, not committed.
- Risk: a reader who had a password and signs in with Google for the first time (Gmail or Workspace address, or after confirming the address by link) loses that password (cleared on link, plan.md Decisions); 02-06 could offer to set one again. Facebook readers always confirm their address once by link.

### Rollback Notes

- Revert the story's commit. Data: `DROP TABLE "SocialAccount"; DROP TYPE "SocialProvider";` and delete the row of `20261130180000_social_accounts` from `_prisma_migrations`. Accounts created by Google or Facebook keep no password: after a revert they can only get one through « mot de passe oublié » once that path offers it.
- Config: none required; without keys nothing shows. A half-set pair (`GOOGLE_CLIENT_ID` without its secret) refuses to start the API (intended).
