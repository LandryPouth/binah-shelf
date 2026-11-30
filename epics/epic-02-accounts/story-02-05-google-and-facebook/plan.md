# Plan — Story 02-05

## Implementation Context

Likely files:
- `apps/api/src/identity/social/{social-auth.service,providers,social.controller}.ts`;
- Prisma: `SocialAccount`, a migration;
- `apps/api/test/identity/social.e2e-spec.ts`, with the provider HTTP faked through the injected `SOCIAL_FETCH` (no new dependency);
- `apps/web/app/(reader)/login/…` (buttons, error messages), `apps/web/app/(reader)/complete-email/page.tsx`;
- `apps/web/messages/fr.json`;
- `.env.example`.

Sources: `~/dev/saas/bethl/apps/api/src/auth/{social-auth.service,auth.controller}.ts` (`social/:provider`, `callback`, `link`) and `auth.social-link.spec.ts`.

Execution mode: `STRICT`. Scout pre-step: `no`.

Avoid: Bethl's `social/:provider/link` from a signed-in session and `providers/:id` delete (out of scope); Graph API versions without checking the current one.

Validation focus:
- `state` and PKCE;
- linking only on a verified email;
- no account switch;
- the redirect stays on site;
- hidden when not configured.

## Decisions

- **Server flow, not client SDKs.** No provider script loads on the page, tokens stay server-side, and one flow serves both providers (as in Bethl).
- **Link by email only when the provider verified it.** That closes account takeover through an unverified provider email.
- **Configured providers are discovered from the environment.** Nothing to switch on by hand: once the human adds the keys, the buttons appear.

- **The flow cookies are sealed, not stored.** `social_state` (10 min: `state`, PKCE verifier, `next`, provider) and `social_pending` (30 min: the provider id and name, `next`, then the typed address and the SHA-256 of the emailed token) are HMAC-sealed with a key derived from `JWT_SECRET`, httpOnly, SameSite=Lax, on `/api/v1/auth/social` only. No table for a half-finished sign-in. Alternative rejected: a `PendingSocialSignIn` table, or reusing `OneTimeToken` (its `userId` is required and there is no user yet).
- **The redirect URI is the web origin the reader clicked on** (`<origin>/api/v1/auth/social/<provider>/callback`), taken from `x-forwarded-host` (set by the web's rewrite from the browser's `Host`) when it is one of `FRONTEND_URL`'s origins, else the first; it is kept in the state cookie so the exchange uses the same one. The provider sends the browser back through the same-origin rewrite to the origin holding the state cookie, and the session cookies it sets are first-party.
- **The emailed link works only in the browser that started** (the token's hash sits in that browser's pending cookie). Without it, a stranger signing in with their own Facebook and typing someone else's address would get that person's account linked to their Facebook the moment the owner clicks. The email says « dans le navigateur où vous avez commencé ». Replaying the same cookie and token afterwards only signs the same person in again (the account is already linked to their provider id), so no server-side single-use record is kept.
- **Facebook's email is never treated as verified.** The Graph API gives no verification flag; the reference app trusted its presence (flagged in its own review). Here a Facebook address never links an existing account (`email_exists`: « connectez-vous d’abord comme d’habitude ») and an unknown one goes through the confirmation link before any account exists; `/complete-email` offers it in the field (read from the sealed pending cookie by `GET /v1/auth/social/pending`, never put in a URL). **This departs from spec Requirements step 3** (« a new user is created… `emailVerifiedAt` set when the provider verified it », i.e. an unverified Facebook address would create the account): it closes address squatting through a Facebook account. **Confirmed by the product owner on 30/11/2026** (« confirmer l'adresse d'abord »): a Facebook email is never treated as verified. Google's `email_verified: true` is trusted.
- **Linking an account that has a password clears it** (`passwordHash` null, `credentialsChangedAt` rounded up, every session revoked, live reset links deleted), whether or not the address was confirmed: the spec's second option of the 02-04 follow-up. Requiring the password first would need the signed-in « link » route, out of scope. The owner gets an email at once (« Votre compte s’ouvre désormais avec Google », `AccountEmails.sendPasswordRemoved`), so a stranger holding their provider account cannot do it unseen. Cost: a reader who had a password signs in with Google from then on; « mot de passe oublié » tells them so (02-04). Recorded as a risk for 02-06.
- **Social sign-ins use `AuthService.signInWithProvider`**: the same wait-out of `credentialsChangedAt` and the same share-locked re-read after the session exists as `login` (02-04 round 2). A reset racing the callback revokes the new session and the reader lands on « n'a pas abouti ».
- **One provider account per user and per provider** (`@@unique([userId, provider])`): a second Google account arriving with the same verified email is refused (`already_linked`), never switched silently.
- **Session cookie writing moved to `SessionResponses`** (one implementation for `AuthController` and `SocialController`).
- **Graph API `v27.0`** (current in Meta's docs on 2026-11-30), PKCE S256 on both providers (Facebook documents `code_verifier` on `/oauth/access_token`), `appsecret_proof` on the Graph profile call, provider access tokens sent in a header and dropped after the profile is read.
- **Brand marks are files** (`apps/web/public/providers/{google,facebook}.svg`): their colours are the providers', not Binah tokens, so they stay out of app components (`check-tokens`).

## Security Questions

- **Who may perform this action, and where is that enforced server-side?** Anyone may start a sign-in; only a configured provider answers (`SocialSignIn.client`, 404 otherwise). The callback signs in only after `state` matches the sealed cookie of this browser and provider (`SocialSignIn.callback`), the code is exchanged with the PKCE verifier, and `SocialAccounts.match` decides the account: known provider id, else a verified address, else a new account. Confirming a typed address requires this browser's pending cookie holding the token's hash (`SocialSignIn.confirmEmail`).
- **What input is hostile, and where is it validated?** The callback query (`state`, `code`, `error`: types and lengths checked, `state` compared in constant time), the cookies (HMAC, expiry, size cap: `openSealed`), the provider's JSON (`toProfile`: id required and bounded, email lowercased, ASCII local part, 254 max or dropped, name trimmed to 80), `next` (`safeNextPath`, same rules as the web's `safeNext`), the typed address (`SocialEmailDto`), the emailed token (`SocialEmailConfirmDto`).
- **What private data could leak?** No provider token is stored or logged; a provider failure logs the provider, the step and the HTTP status, never the body. The cookies are signed, not encrypted: httpOnly, they carry the PKCE verifier, `next`, the provider's name and address for this reader only, never a token of the provider; tampering is refused. The address is never put in a URL. The emailed link carries a random token only. Error redirects carry a fixed reason and the provider name.
- **What proves the boundary holds?** `test/identity/social.e2e-spec.ts` (30 tests, providers faked at the HTTP boundary) and `src/identity/social/*.spec.ts`. Mutation checks, each restored after: dropping the `emailVerified` check fails AC3 and both Facebook tests; dropping the `state` comparison fails AC4; keeping the password on link fails the squatted-account test; dropping the re-read after the session fails the racing-reset test; dropping the wait-out fails AC2, the squatted-account and after-reset tests; dropping the token-hash check fails the other-browser test; dropping the same-account check after the lock fails the concurrent first sign-ins test; ignoring the clicked origin fails the two-origin test.

### Review findings, round 1 (independent reviewer, 2026-11-30)

- P2 spec step 3 (unverified Facebook address): kept, confirmed by the product owner on 30/11/2026 (above); mitigated by prefilling the address on `/complete-email`. Open: on mobile, a link opened in another app's browser is refused (the binding that stops the takeover); the page and the email say « dans ce navigateur ».
- P2 `redirect_uri` always the first origin: fixed (clicked origin, kept in the state cookie; test with two origins).
- P2 `email_exists` advice wrong for an account without a password: copy now « comme d’habitude : avec votre mot de passe, ou le service choisi à l’inscription ». Linking afterwards stays out of scope (signed-in link route).
- P2 password removed silently: the owner is emailed at once.
- P2 the modal's buttons lost the current page: `next` defaults to the page without the modal's parameters (web test).
- P3 unexpected callback failure gave a JSON 500: caught, logged (type and frames), `/login?social=failed` (test).
- P3 concurrent first sign-ins of one provider account: the loser now signs in (same provider id after the lock), test with both a new and an existing address.
- P3 `NAME_MAX` duplicated, names cut inside a surrogate pair, cookie key read outside `IDENTITY_CONFIG`: fixed.
- P3 « no readable state » overstated: Security Questions corrected (signed, not encrypted).

## Test Plan

- API: Supertest e2e with the providers' token and profile endpoints mocked, one test per criterion and edge case.
- Web: Vitest for the conditional buttons.
- Browser: `cdt` with fake keys and the mocked provider in dev, to check the rendering.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | new user from Google | `apps/api/test/identity/social.e2e-spec.ts::AC1: a verified email unknown to Binah creates an account…` |
| 2 | link to existing account | `apps/api/test/identity/social.e2e-spec.ts::AC2: an existing account with the same verified email is linked…` |
| 3 | unverified email not linked | `apps/api/test/identity/social.e2e-spec.ts::AC3: an unverified email matching an account never links…` |
| 4 | bad state | `apps/api/test/identity/social.e2e-spec.ts::AC4: a state that does not match the cookie is refused…` |
| 5 | hidden without keys | `apps/api/test/identity/social.e2e-spec.ts::AC5: lists no provider, and both routes answer 404`; `apps/web/__tests__/social-buttons.test.tsx` |
| 6 | button at both widths | `cdt` check in `## Result` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; drop `SocialAccount` with the down script (`DROP TABLE "SocialAccount"; DROP TYPE "SocialProvider";`, and the row of `20261130180000_social_accounts` in `_prisma_migrations`).
