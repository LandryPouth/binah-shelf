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

- **The flow cookies are sealed, not stored.** `social_state_<first 16 characters of state>` (one per sign-in started, so two tabs do not overwrite each other; 10 min: `state`, PKCE verifier, `next`, provider) and `social_pending` (30 min from the callback, never renewed by asking again: the provider id and name, `next`, then the typed address and the SHA-256 of the emailed token) are HMAC-sealed with a key derived from `JWT_SECRET`, httpOnly, SameSite=Lax, on `/api/v1/auth/social` only. No table for a half-finished sign-in. Alternative rejected: a `PendingSocialSignIn` table, or reusing `OneTimeToken` (its `userId` is required and there is no user yet).
- **The redirect URI is the web origin the reader clicked on** (`<origin>/api/v1/auth/social/<provider>/callback`), taken from `x-forwarded-host` (set by the web's rewrite from the browser's `Host`) when it is one of `FRONTEND_URL`'s origins, else the first; it is kept in the state cookie so the exchange uses the same one. The provider sends the browser back through the same-origin rewrite to the origin holding the state cookie, and the session cookies it sets are first-party.
- **The emailed link works only in the browser that started** (the token's hash sits in that browser's pending cookie). Without it, a stranger signing in with their own Facebook and typing someone else's address would get that person's account linked to their Facebook the moment the owner clicks. The email says « dans le navigateur où vous avez commencé ». Replaying the same cookie and token afterwards only signs the same person in again (the account is already linked to their provider id), so no server-side single-use record is kept.
- **Facebook's email is never treated as verified.** The Graph API gives no verification flag; the reference app trusted its presence (flagged in its own review). Here a Facebook address never links an existing account (`email_exists`: « connectez-vous comme d’habitude ») and an unknown one goes through the confirmation link before any account exists; `/complete-email` offers it in the field (read from the sealed pending cookie by `GET /v1/auth/social/pending`, never put in a URL). **This departs from spec Requirements step 3** (« a new user is created… `emailVerifiedAt` set when the provider verified it », i.e. an unverified Facebook address would create the account): it closes address squatting through a Facebook account. **Confirmed by the product owner on 30/11/2026** (« confirmer l'adresse d'abord »): a Facebook email is never treated as verified. Google's `email_verified: true` is trusted to create an account; to link an existing one, see the next decision.
- **Google links an existing account directly only for an address it is the authority for** (« Confirmer sauf Gmail », **confirmé par l'humain le 01/12/2026**): `email_verified: true` and the address is `@gmail.com`, or the profile's Workspace `hd` is the address's domain (`SocialProfile.emailAuthoritative`). Any other verified address of an existing account goes through the confirmation flow, as Facebook's: `/complete-email` with the address offered, a link to the inbox, followed in the same browser; nothing on the account changes until then. Reason: Google keeps `email_verified` for an address it checked once, so a former holder of it (an old employer, a lapsed domain) could otherwise take the account and clear its password. Creating a new account still trusts `email_verified`. `@googlemail.com` counts as `@gmail.com` (Google's own consumer domain, the same accounts), following that decision; the domain is the part after the last `@`.
- **A state cookie is single use because the callback clears it**, whatever the outcome; the server keeps no record of it (stateless). A browser that saved the cookie and replays it with a fresh code is bounded by the provider: a code is single use and bound to the PKCE verifier sealed in that cookie, so a replay can only finish that same person's own sign-in. A start keeps the newest 3 state cookies of the browser and expires the others, and a `next` over 512 characters goes home in this flow, so repeated taps never push the `Cookie` header past Node's 16 KB.
- **Accepted: a cross-site cancel without `state`.** A link from another site to `…/facebook/callback?error=access_denied` carries the Lax cookies and consumes the reader's in-flight Facebook sign-in, whose real callback then fails (« n'a pas abouti »). Nothing signs in on that path; the reader starts again. Accepted to read Meta's documented cancel URL, which carries no `state`, as « Connexion annulée ».
- **Accepted: a wasted email round trip.** A Google sign-in whose address Google is not the authority for, on an account that already has another Google account, goes through the emailed link and only then gets « déjà relié » (409). Refusing earlier would tell an unproven visitor something about that account.
- **Linking an account that has a password clears it** (`passwordHash` null, `credentialsChangedAt` rounded up, every session revoked, live reset links deleted), whether or not the address was confirmed: the spec's second option of the 02-04 follow-up. Requiring the password first would need the signed-in « link » route, out of scope. The owner gets an email at once (« Votre compte s’ouvre désormais avec Google », `AccountEmails.sendPasswordRemoved`), so a stranger holding their provider account cannot do it unseen. Cost: a reader who had a password signs in with Google from then on; « mot de passe oublié » tells them so (02-04). Recorded as a risk for 02-06.
- **Social sign-ins use `AuthService.signInWithProvider`**: the same wait-out of `credentialsChangedAt` and the same share-locked re-read after the session exists as `login` (02-04 round 2). A reset racing the callback revokes the new session and the reader lands on « n'a pas abouti ».
- **One provider account per user and per provider** (`@@unique([userId, provider])`): a second Google account arriving with the same verified email is refused (`already_linked`), never switched silently.
- **Session cookie writing moved to `SessionResponses`** (one implementation for `AuthController` and `SocialController`). Every social answer that sets a flow or session cookie is `Cache-Control: no-store`. A social sign-in revokes the refresh session the browser already held before setting its own.
- **One open-redirect rule** (`safeNext`, `packages/shared/src/safe-next.ts`), used by the web. The API's build cannot load `@binah/shared` at run time (TypeScript sources outside `rootDir`, as `ACCOUNT_RULES`), so `safeNextPath` is its copy, held equal by a parity test over the shared `SAFE_NEXT_CASES`. A repeated `next` now counts by its first value on both sides.
- **The modal's parameters are namespaced**: `/login?social=<reason>&social_provider=<provider>`, so closing the modal never clears a page's own `?provider=`.
- **A cancel without `state`** (Meta's documented cancel URL carries only `error`, `error_reason`, `error_description`) is « Connexion annulée » when this browser holds a live state cookie of that provider; nothing signs in on that path. With a `state` that does not match, any `error` is « failed ».
- **Graph API `v27.0`** (current in Meta's docs on 2026-11-30), PKCE S256 on both providers (Facebook documents `code_verifier` on `/oauth/access_token`), `appsecret_proof` on the Graph profile call, provider access tokens sent in a header and dropped after the profile is read.
- **Brand marks are files** (`apps/web/public/providers/{google,facebook}.svg`): their colours are the providers', not Binah tokens, so they stay out of app components (`check-tokens`).

## Security Questions

- **Who may perform this action, and where is that enforced server-side?** Anyone may start a sign-in; only a configured provider answers (`SocialSignIn.client`, 404 otherwise). The callback signs in only after `state` matches the sealed cookie of this browser and provider (`SocialSignIn.callback`), the code is exchanged with the PKCE verifier, and `SocialAccounts.match` decides the account: known provider id, else a verified address, else a new account. Confirming a typed address requires this browser's pending cookie holding the token's hash (`SocialSignIn.confirmEmail`).
- **What input is hostile, and where is it validated?** The callback query (`state`, `code`, `error`: types and lengths checked, `state` compared in constant time), the cookies (HMAC, expiry, size cap: `openSealed`), the provider's JSON (`toProfile`: id required and bounded, email lowercased, ASCII local part, 254 max or dropped, name trimmed to 80), `next` (`safeNextPath`, same rules as the web's `safeNext`), the typed address (`SocialEmailDto`), the emailed token (`SocialEmailConfirmDto`).
- **What private data could leak?** No provider token is stored or logged; a provider failure logs the provider, the step and the HTTP status, never the body. The cookies are signed, not encrypted: httpOnly, they carry the PKCE verifier, `next`, the provider's name and address for this reader only, never a token of the provider; tampering is refused. The address is never put in a URL. The emailed link carries a random token only. Error redirects carry a fixed reason and the provider name.
- **What proves the boundary holds?** `test/identity/social.e2e-spec.ts` (49 tests, providers faked at the HTTP boundary) and `src/identity/social/*.spec.ts`. Mutation checks, each restored after: dropping the `emailVerified` check fails AC3 and both Facebook tests; dropping the `state` comparison fails AC4; keeping the password on link fails the squatted-account test; dropping the re-read after the session fails the racing-reset test; dropping the wait-out fails AC2, the squatted-account and after-reset tests; dropping the token-hash check fails the other-browser test; dropping the same-account check after the lock fails the concurrent first sign-ins test; ignoring the clicked origin fails the two-origin test. Round 2: sending the notice only after a successful sign-in fails the notice-race test; dropping `details.provider` fails the 409 test; renewing the pending expiry fails the never-extends test; one state cookie name fails the two-tabs test; checking `error` before `state` fails the forged-error test; dropping `no-store` fails the no-store test; dropping the cancel without `state` fails the Facebook cancel test; dropping the revoke of the previous session fails the replace-session test; a diverging `safeNextPath` fails the parity test; dropping the authority check fails the non-Gmail test, the Gmail rule fails AC2 and the squatted-account tests, the `hd` rule the Workspace test, and an unproven confirm the confirm-path tests. Round 3: dropping the pruning of state cookies, the cap on `next`, the best-effort revoke, the modifier-key check, the offered-address copy, or taking the domain after the first `@` each fails its test.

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

### Review findings, round 2 (independent security and UI reviewers, 2026-12-01)

Security:
- P2-1 the « password removed » notice was lost when the sign-in failed after the link committed: now sent as soon as `match` reports `passwordCleared`, whatever follows (e2e: reset racing the session after a link of a password account, the email still goes).
- P2-2 the confirm path was untested on existing accounts: e2e for an existing password account (linked, password null, login 401, the squatter's refresh 401, notice sent), for an account with another Facebook (409 `SOCIAL_ALREADY_LINKED`, `details.provider`), for a deleted account (400).
- P2-3 Google `email_verified` alone linked an existing account: decided by the product owner on 01/12/2026, « Confirmer sauf Gmail » (Decisions). Direct link only for `@gmail.com` or a matching `hd`; otherwise the emailed link first (unit tests on `emailAuthoritative`; e2e: Gmail direct link, `hd` direct link, a non-Gmail verified address with an existing account goes to `/complete-email` with password, sessions and links untouched until the link is confirmed, a new account elsewhere still created directly).
- P3-1 asking again renewed the pending cookie: it keeps its first expiry (`openSealedUntil`, `Max-Age` = what is left) (e2e).
- P3-2 two tabs overwrote one state cookie: one cookie per sign-in, named after its `state` (e2e: two tabs both succeed).
- P3-3 a forged `error` with a wrong `state`: e2e, « failed ».
- P3-4 `Cache-Control: no-store` on start, callback, pending, the typed-address request and the confirm (e2e).

UI and architecture:
- P2-1 `/complete-email` with nothing waiting: « Cette connexion / n’est plus en attente. » on arrival (from `GET …/pending`) or after a refused request, the title focused, no form, « Retour à la connexion » (web tests).
- P2-2 the 409 of the link: e2e (above) and a web test; the page names the provider (`details.provider`) and says « Connectez-vous comme d’habitude : avec votre mot de passe, ou le service choisi à l’inscription ».
- P2-3 `safeNext` moved to `packages/shared` (one rule, parity test for the API's copy); `social.dto.ts` and `account-emails.dto.ts` reuse `normaliseEmail` of `auth.dto.ts`.
- P3-1 the tapped button says « Un instant… » (`aria-busy`, muted, a second tap sends nothing), ready again on `pageshow` (web test).
- P3-2 « Connexion annulée » is a `status` in `ink-2`; the other notices stay danger alerts (web tests).
- P3-3 « d’abord » dropped from `email_exists`; `already_linked` carries the same advice.
- P3-4 the Facebook mark is a white « f » on the blue circle.
- P3-5 new tokens `line-strong` (`#B7BFCA`, the board's `--line-2`) and `shadow-line-strong` (`.btn-line`), in `tokens.css` and `tokens.md`; the buttons use it.
- P3-6 tests added: buttons in the drawer at 390, `getSocialProviders` (unknown names dropped, API error or down → none), Facebook's cancel URL, an expired pending cookie on both POSTs, the 429 on `/complete-email`, a replayed callback (the fake provider now refuses a spent code, as Google and Facebook do; the state cookie is cleared on every callback).
- P3-7 a cancel without `state`: « cancelled » with this browser's live cookie of the provider (Decisions).
- P3-8 `GET /v1/auth/social/pending` answers 200 `{ provider: null, email: null }` when nothing waits; OpenAPI and client regenerated.
- P3-9 `social_provider` instead of `provider` in the modal's parameters (Decisions).
- P3-10 unused `routes.completeEmail` removed.
- P3-11 a provider sign-in over an existing session revokes that session first (e2e).

### Review findings, round 3 (targeted review of the round 2 fixes, 2026-12-01)

No P1 or P2. Every P3 fixed or recorded:
- P3-1 state cookies piling up: a start expires all but the newest 3, and caps `next` at 512 (e2e for both).
- P3-2 the replay test tested the provider: renamed to say so; single use and replay recorded in Decisions.
- P3-3 a failing revoke of the previous session gave a JSON 500: best effort, logged, the sign-in still redirects (e2e).
- P3-4 cross-site cancel without `state`: accepted (Decisions).
- P3-5 `/complete-email` said no address was given when one is prefilled: its own copy, `accountEmails.social.introOffered` (web test).
- P3-6 the wasted email round trip before « déjà relié »: accepted (Decisions).
- P3-7 a Ctrl/Cmd/Shift or middle click left the button on « Un instant… »: ignored (web tests).
- P3-8 domain after the last `@`, and `@googlemail.com` counts as Gmail (unit tests).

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
