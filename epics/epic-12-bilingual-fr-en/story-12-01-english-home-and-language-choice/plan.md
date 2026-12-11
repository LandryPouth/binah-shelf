# Plan — Story 12-01

## Implementation Context

Likely files:
- `apps/web/i18n/{routing,request,navigation}.ts` (new `routing.ts`; `createNavigation` helpers if the run adopts them for `Link` / `redirect`);
- `apps/web/app/[locale]/` (every route group moved: `(reader)`, `(seller)`, `(admin)`, `(connexion)`, `(onboarding)`, `(dev)`, `login`, `signup`, `not-found.tsx`), `apps/web/app/[locale]/layout.tsx` (`<html lang>`), `apps/web/app/layout.tsx` (reduced or removed per next-intl docs);
- `apps/web/proxy.ts` (matcher and composition), `apps/web/lib/{navigation,session,auth-redirect,safe-next,client-messages}.ts`;
- `apps/web/components/shell/{language-switcher,reader-shell,reader-navigation}.tsx`, the account menu in `components/account/my-account/*`;
- `apps/web/messages/en.json` (new), `apps/web/messages/fr.json` (`language`);
- `apps/api/prisma/schema.prisma` + a migration (`Locale` enum, `User.locale`), `apps/api/src/identity/{me.controller,me.dto,account.service,auth.service}.ts`, `identity/social/*` (sign-up locale), `apps/api/test/*me*.e2e-spec.ts`;
- regenerated OpenAPI files; `apps/web/__tests__/{language-switcher,locale-routing,client-messages}.test.ts*`.

Search anchors: `getRequestConfig`, `CLIENT_NAMESPACES`, `pickMessages`, `PATH_HEADER`, `config = { matcher`, `routes = {`, `getSessionUser`, `UpdateProfileDto`, `<html lang`.

Execution mode: `STRICT` (migration on `User`; every route moved; the guards' redirects). Scout pre-step: `yes` (route groups, guards, redirects, the API rewrite).

Avoid: editing the content of moved files beyond imports and locale-aware links (keeps git's rename detection for open branches); translating namespaces beyond R7 (12-03); the API error copy (12-02).

Validation focus: every route of `routes` served under `/fr` and `/en`, and every old unprefixed path redirected with its query (a table-driven test of `routes`); the proxy's order cookie > account > `Accept-Language` > `fr`; guards and `next` keep the locale; `User.locale` only from `identity`; no locale redirect on `/api` or `/webhooks`.

## Technical Notes

- Land fast: the folder move conflicts with any branch that adds a page. Merge `develop` right before landing and note in `## Result` the list of open branches that must merge `develop` next.
- The account → cookie sync runs where the session user is already read (root layout / `getSessionUser`), never in the proxy (no database in the edge).
- Sign-up's locale: the web's server fetches send `Accept-Language: <page locale>`; identity maps it to `fr` | `en`, else `fr`.

## Decisions

- **Both languages prefixed** (`localePrefix: "always"`, `/fr/…` and `/en/…`) — owner, 2026-12-11: nothing is in production, so no URL needs to be kept. Unprefixed paths are redirected by `proxy.ts` in the order cookie > account > `Accept-Language` > `fr`.
- **The account step in the proxy reads a `locale` claim of the access token**, not the database: the proxy runs at the edge; a stale claim (15 minutes at most) only picks a language, and the switch updates the cookie, which comes first.
- **Landing window** — owner, 2026-12-11: after 07-01 and 07-03 merge, before 11-01 starts.
- **Fallback registry instead of a full `en.json` now**: `PENDING_EN_NAMESPACES` keeps s1 small; 12-03 empties it and 12-07 forbids it from growing.
- **Locale on `User`, an enum, nullable**: null = never chosen, so the first sign-in records the page's language.

## Test Plan

- API e2e: `PATCH /v1/me` locale (valid, invalid, signed out), `GET /v1/me` returns it, sign-up stores the request's locale.
- Web Vitest: switcher (roles, names, `router.replace`, `PATCH` fire-and-forget), routing table (every route under `/fr` and `/en`, unprefixed paths redirected with query, resolution order), `next` keeps locale, messages fallback limited to the registry.
- Browser: `cdt` at 390 and 1440 px on `/`, `/fr`, `/en`, an old unprefixed path, switch while signed in, sign-in on a fresh profile.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | `Accept-Language: en` → `/en`, home in English | `apps/web/__tests__/locale-routing.test.ts::accept-language en redirects to /en`; `cdt` |
| 2 | `<html lang>`, unprefixed paths → `/fr` | `apps/web/__tests__/locale-routing.test.ts::every unprefixed route redirects under /fr with its query` |
| 2b | resolution order | `apps/web/__tests__/locale-routing.test.ts::cookie beats account beats accept-language beats fr` |
| 3 | switch saves `User.locale` | `apps/web/__tests__/language-switcher.test.tsx::choosing English replaces the route and patches me`; `apps/api/test/me.e2e-spec.ts::patch locale` |
| 4 | other browser lands in English | `apps/web/__tests__/session.test.ts::account locale sets the cookie and redirects once` |
| 5 | first sign-in records locale | `apps/api/test/me.e2e-spec.ts::sign-in without locale stores the page locale` |
| 6 | invalid locale / signed out | `apps/api/test/me.e2e-spec.ts::patch locale de is refused` |
| 7 | guard keeps locale | `apps/web/__tests__/auth-redirect.test.ts::en guard keeps /en` |
| 8 | switcher accessible | `apps/web/__tests__/language-switcher.test.tsx::radio group named Language` |
| 9 | fallback only for listed namespaces | `apps/web/__tests__/client-messages.test.ts::en keys complete outside PENDING_EN_NAMESPACES` |
| 10 | both widths | `cdt` at 390 and 1440 px |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; the migration only adds a nullable column and an enum (a down migration drops them). Branches that merged `develop` after s1 must revert the move too.
