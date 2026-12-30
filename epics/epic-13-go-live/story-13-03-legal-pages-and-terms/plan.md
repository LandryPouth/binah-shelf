# Plan — Story 13-03

## Implementation Context

Likely files: migration (`User.termsAcceptedAt`, `termsVersion`), `packages/shared/src/terms.ts`, `apps/api/src/identity/{sign-up,oauth,terms}.*` (+ specs), a global guard `TermsAcceptedGuard` (allow-list: acceptance, sign-out, `GET /v1/me`), `apps/api/test/terms.e2e-spec.ts`; web: `apps/web/app/[locale]/legal/*`, `components/legal/*`, the sign-up form, the acceptance dialog, the footer, `apps/web/lib/publisher.ts`, fr/en keys; `docs/legal/*`; `apps/api/src/legal-register.spec.ts`.

Execution mode: `STRICT` (sign-up for three providers, a global guard). Scout: no.

Avoid: changing the OAuth providers' flows beyond the acceptance step; the session format.

## Decisions

- One global guard rather than per-route checks, with an explicit allow-list and a test that lists every route under it (pattern of `roles-coverage.spec.ts`).
- Assumption (owner absent): the guard is in the authentication provider (`access-token.provider.ts`), not a Nest `APP_GUARD`. A global guard runs before a route's own authentication, so it would know no account. Every route that signs in goes through the provider: a new one is refused by default. Two handlers carry `@AllowWithoutTerms()`: `GET /v1/auth/me` and `POST /v1/me/terms`. Sign-out needs no exception (`POST /v1/auth/logout` does not sign in).
- Assumption (owner absent): `TERMS_VERSION` is `'1'`, dated `TERMS_DATE` 2026-12-30. The API holds its own copy (it cannot load `@binah/shared` at run time); a spec keeps them equal.
- Assumption (owner absent): the server alone writes the version; the client sends `acceptTerms: true` and no version. Accepting the same version again keeps the first date. Account deletion erases the date and the version.
- Assumption (owner absent): an ADMIN who has not accepted gets the guichet's usual 404 (its routes stay hidden), with the acceptance step over it.
- Assumption (owner absent): « reading public pages stays possible » means the step offers « Continuer à lire sans accepter » on public pages only. It never shows over `/legal/*`. On the account's own pages the page is not rendered and only accepting or signing out closes the step.
- Assumption (owner absent): « production build » is a Vercel production deployment (13-01's own notion). A site on a `.invalid` name is exempt: CI's « Production build with the example variables » job would otherwise be red until the owner fills `publisher.ts`.
- Assumption (owner absent): the texts are `next-intl` messages (`legal.*`), not MDX; the four pages are in the sitemap; the draft line stays until `PUBLISHER.lawyerReviewedOn` holds a date.
- A model of `schema.prisma` is marked `/// @personal` or listed as holding none in `legal-register.spec.ts`, so a new table cannot be forgotten.
- `Overlay` gains `dismissible={false}` (no Escape, backdrop, swipe or close button); it needs no `closeLabel` then.

## Security Questions (for the STRICT review)

- Can a Google/Facebook account act (cart, order, sell) before accepting? Is the allow-list minimal?
- Can the version be set by the client?

Answers (implementer):

- Acting before accepting: every route that signs in answers 403 `TERMS_NOT_ACCEPTED` (admin-only ones 404), enforced server-side in `access-token.provider.ts`. Proven by the sweep of every served `/v1` route in `terms.e2e-spec.ts` and by `terms-coverage.spec.ts`. Public reading and the webhooks need no session and are unchanged.
- Allow-list: two handlers, never a whole controller; both are what the step itself needs.
- Version set by the client: no. `RegisterDto` and `AcceptTermsDto` carry only `acceptTerms`, which must be the boolean `true`; the version written is the server's.

## Test Plan

Unit (terms version), e2e (three sign-up paths, version bump, guard coverage), web tests, browser 390/1440 fr/en.

## Acceptance Traceability

1. apps/web/__tests__/legal-pages.test.tsx::%s in %s shows its title, its version and date, the draft line and every section (8 cases; the 390 and 1440 px widths are a proof outside verify: browser check, tasks.md Result)
2. apps/api/test/identity/terms.e2e-spec.ts::%s: 400 TERMS_REQUIRED and no account (+ `::ticked: the version and its date are stored, and the session opens at once`; web box: apps/web/__tests__/auth-modal.test.tsx::without the box ticked, sign-up is refused under the box, without calling the API (story 13-03))
3. apps/api/test/identity/terms.e2e-spec.ts::Google: the new account is refused until it accepts, then unlocked (+ `::Facebook (its address proven by email link): the same refusal, the same acceptance`, `::every served route that needs a session refuses an account that has not accepted, but the two that open it`; apps/api/src/terms-coverage.spec.ts; the web step: apps/web/__tests__/terms-gate.test.tsx::on a private page: the step only, without the page, and Escape does not close it, `::ticked, it sends the acceptance and reads the page again; accepted, the step goes`; a real Google sign-in in a browser is not proven)
4. apps/api/test/identity/terms.e2e-spec.ts::an account that accepted an older one is asked again, and its new acceptance is stored (+ apps/api/src/identity/terms.spec.ts::only the current version counts as accepted)
5. apps/web/__tests__/publisher.test.ts::stops a production build on the placeholders, once every variable is there (+ `::a Vercel production build with placeholders fails, naming the fields`)
6. apps/web/__tests__/legal-pages.test.tsx::links the four pages in %s (fr and en)
7. apps/api/src/legal-register.spec.ts::names every model marked personal in a row (+ `::every model of the schema is marked personal or listed as holding none, never both`)

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert; the guard is removed with the code, the columns are nullable.
