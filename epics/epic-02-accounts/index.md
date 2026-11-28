# Epic 02 — Comptes

## Intent

- Problem: nobody can sign in. Every later epic (shops in 03, cart and orders in 07, money in 08) needs a known reader, a seller and an admin, checked server-side. *(repo-observed: `docs/roadmap.md`; rule C3 in `docs/product/business-rules.md`)*
- Actors:
  - a reader, on a phone or a computer;
  - a seller and an admin, who are readers with a role;
  - the API's other modules, which ask « who is this, and may they? ».
- Success signal: on `/signup`, a reader creates an account with an email and a password. They stay signed in across reloads and days, and get back in with « mot de passe oublié ». On `/account` they see their identity and devices, sign out, and can delete the account. `/seller` and `/admin` answer only to their role. Google and Facebook buttons appear once their keys are in `.env`.
- Appetite: 7 stories.
- No-gos:
  - no phone number (it is asked at the first order, rule C2, epic 07);
  - no delivery addresses or Mobile Money numbers (epics 07 and 08: « à venir » states);
  - no notification preferences (epic 11);
  - no shop opening (epic 03).
- Must not change: the epic 01 API conventions (`/v1`, error body, request id, logs without personal data) and the shell.
- Assumptions:
  - (feasibility) httpOnly cookies set by the API work through a same-origin Next rewrite (`/api/v1/*` → `API_URL`), so no token is ever readable by the page. Tested by story 02-01.
  - (feasibility) the server-side OAuth flow can be built and tested with mocks before the real Google/Facebook keys exist. Tested by story 02-05.
  - (viability) Resend's free tier covers the pilot's reset and confirmation emails. Tested by story 02-04, which checks the current limits on resend.com/pricing and records them. *(assumption)*

Decisions of the human (28/11/2026), all on the recommended option:
- Resend for email, behind an adapter that writes the link to the logs in dev.
- Google and Facebook built now, shown only once the keys are set.
- `/account` covers identity and security (name, email, password, devices, sign out, delete). Addresses, Mobile Money and notifications show as full-height « à venir » states.
- Email confirmation: the link is sent but does not block. It becomes required before the first order (epic 07), and a quiet banner reminds the reader until then.
- API logs in colour in development (« mets les couleurs pour les logs de nest »), JSON in production.

## Backbone

Backbone: sign up → sign in → stay signed in → be let in by role → recover access → sign in with Google/Facebook → manage the account

```text
s1 ── s2 ── s3 ── s4 ── s5 ── s6

s7

s8
```

The chain is deliberate: stories 01–06 all touch the `identity` module (`auth.controller`, `auth.service`, the session tables), so they run one after another. Story 07 (coloured logs) touches only `common/logging` and story 08 (toasts) only the toaster and the root layout: each can run beside any of them.

## Boundaries

- allowed: `apps/api/src/identity` → `apps/api/src/prisma`, `apps/api/src/common`, `packages/shared`
- allowed: any other API module → `apps/api/src/identity/public` only (guards, `@CurrentUser`, `@Roles`, the `SessionUser` type)
- forbidden: any API module → `identity` internals (services, token code, its Prisma models)
- forbidden: `identity` → `catalog` and every other domain module
- forbidden: `apps/web` reading or storing a token. Sessions live in httpOnly cookies only; the web calls the API through `packages/openapi-client` or the same-origin rewrite.

approved by: Landry Pouth

## Stories

1. [story-02-01-sign-up-and-sign-in-with-email](story-02-01-sign-up-and-sign-in-with-email/spec.md) — a reader creates an account with email + password and is signed in, through the real cookies, API and Postgres *(STRICT)*
2. [story-02-02-stay-signed-in-and-sign-out](story-02-02-stay-signed-in-and-sign-out/spec.md) — sessions renew silently (rotating refresh), sign-out ends them, private pages send to `/login` and back *(STRICT)*
3. [story-02-03-roles](story-02-03-roles/spec.md) — reader / seller / admin checked server-side; `/seller` and `/admin` closed to the others; the first admin created by a script *(STRICT)*
4. [story-02-04-password-reset-and-email-confirmation](story-02-04-password-reset-and-email-confirmation/spec.md) — « mot de passe oublié » and the confirmation link, sent through Resend behind an adapter *(STRICT)*
5. [story-02-05-google-and-facebook](story-02-05-google-and-facebook/spec.md) — sign in with Google or Facebook (server flow), linked to an existing account by verified email, shown only when configured *(STRICT)*
6. [story-02-06-my-account](story-02-06-my-account/spec.md) — `/account`: identity, password, connected devices, sign out, delete my account, the rest « à venir » *(STANDARD)*
7. [story-02-07-coloured-dev-logs](story-02-07-coloured-dev-logs/story.md) — the API logs in colour in development, JSON in production, redaction unchanged *(QUICK)*
8. [story-02-08-brand-toasts](story-02-08-brand-toasts/story.md) — toasts with the logo in a coloured tile, blue for information *(QUICK)*

## Context Strategy

- Default execution mode: `STRICT` (auth, sessions, permissions). Story 06 is `STANDARD` (it composes what 01–05 built); story 07 is `QUICK`.
- Scout pre-step: none. The reference is Bethl's auth module, read file by file:
  - `~/dev/saas/bethl/apps/api/src/auth/{auth.service,auth.controller,refresh-token.service,password.util,social-auth.service,roles.guard,jwt.strategy,account-status}.ts` and their specs;
  - `bethl/apps/api/src/users/`.
- Shared search anchors:
  - `apps/api/src/common/{errors,logging}/`;
  - `apps/api/test/` (e2e on the real test database);
  - `apps/web/lib/{api,navigation}.ts`;
  - `packages/ui/src/components/{top-nav,overlay,states}.tsx`;
  - the boards Connexion*, Compte*.
- Areas to avoid: Bethl's agent, agency, socket and chat parts of auth (`socket-token`, agency roles); anything from the catalog beyond reading the session.

## Human prerequisites

- Before story 02-04 is shipped for real: a Resend account and API key. In dev the adapter writes links to the logs, so the story runs without it. Sending domain verified at go-live (epic 12).
- Before story 02-05 is switched on: OAuth keys for Google (Cloud Console) and Facebook (Meta app), each with the callback URL `…/api/v1/auth/social/{provider}/callback`. The story ships with the buttons hidden until then.

## Readiness

ready — the four product decisions were taken on 28/11/2026 (Resend, social built now and switched on by keys, account scope, non-blocking confirmation); boundaries approved by Landry Pouth.
