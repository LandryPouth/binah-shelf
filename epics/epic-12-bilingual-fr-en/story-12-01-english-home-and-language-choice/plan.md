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
- **Started before 07-03 landed** (orchestrator, 2026-12-11): the owner's window is about *landing* (after 07-01 and 07-03, before 11-01); the story was built from `develop` f400d90 and lands only after 07-03, with `develop` merged in first. Every move is a `git mv` so 07-02 / 07-03 merge with rename detection.
- **Our own `Link` / `useRouter` / `usePathname` (`i18n/navigation.tsx`) instead of next-intl's `createNavigation`**: the URL language comes from a `UrlLocaleProvider` set by `app/[locale]/layout.tsx`; a path that already has a prefix (`next` from the guards) is left alone, and outside a `[locale]` page nothing is prefixed. `routes` of `lib/navigation.ts` stay unprefixed, `usePathname` answers without the prefix so the tab matching is unchanged, and the 30-odd tests that mock `next/navigation` keep working. `createNavigation` would double-prefix a `next` that already carries its language.
- **The proxy redirects unprefixed paths itself** (`lib/locale.ts` `pickLocale`), then hands prefixed pages to next-intl's middleware: next-intl's own detection has no "account" step. The account step reads the access token's `locale` claim **without checking its signature**: it only picks a language for a redirect, and a forged claim changes only the forger's language; the API checks the token on every call.
- **`locale` claim**: set at sign-in and refreshed at every rotation (one extra `select locale` per refresh); no language yet, no claim.
- **Account → cookie at sign-in, without a "signed-in" event**: `LocaleSync` (rendered by the root layout for a signed-in reader) compares the account with `binah:locale-synced` in `localStorage`. The first page after a sign-in in a browser follows the account (cookie, and the same page in its language, once); later pages leave the URL alone, so a shared `/fr` link stays French. Sign-out and deletion forget the marker. This covers password, Google, Facebook and emailed-link sign-ins alike. An account without a language gets the page's (PATCH), whatever the sign-in.
- **A failed PATCH is retried from `binah:locale-pending`** at the next page load, not from "cookie differs from account": next-intl's cookie follows the last page opened, so a shared `/fr` link would otherwise rewrite an English account.
- **Sign-up**: the browser's `submitAuth` is unchanged (it sends the browser's own `Accept-Language`); the API maps the first tag to `fr` / `en`, else `fr`; `LocaleSync` then aligns it with the page if needed. Social sign-ups store null and get the page's language at their first page.
- **`PATCH /v1/me`**: `name` and `locale` both optional, at least one (`ValidateIf` on `name`): an empty body is 400 `VALIDATION_FAILED`. The handler is renamed `update` (OpenAPI `MeController_update`).
- **`safeNext`** (shared and the API's copy) also refuses `/fr/login`, `/en/signup`: a sign-in page is never a `next`, in either language.
- **The switcher is shadcn `ToggleGroup` with `role="radiogroup"`** (two options, segmented), each option named in its own language with `lang`; in the footer's bottom line (`SiteFooter` gets a `colophonEnd` slot) and as the « Langue » row of `/account` (profile on desktop, « Préférences » on mobile).
- **`PERMANENT_REDIRECTS`** gain `/:locale(fr|en)/seller/stock` → `/:locale/seller/books`.
- **Vitest inlines `next-intl`**: its ESM imports `next/server` without an extension, which Node cannot resolve.
- **Not redirected by the proxy**: a path with a dot (`/icon.svg`), `_next`, `/api` (the `/api/v1` rewrite still names the visitor), `/webhooks`. A page slug with a dot would not be redirected (none today).

## Test Plan

- API e2e: `PATCH /v1/me` locale (valid, invalid, signed out), `GET /v1/me` returns it, sign-up stores the request's locale.
- Web Vitest: switcher (roles, names, `router.replace`, `PATCH` fire-and-forget), routing table (every route under `/fr` and `/en`, unprefixed paths redirected with query, resolution order), `next` keeps locale, messages fallback limited to the registry.
- Browser: `cdt` at 390 and 1440 px on `/`, `/fr`, `/en`, an old unprefixed path, switch while signed in, sign-in on a fresh profile.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | `Accept-Language: en` → `/en`, home in English | `apps/web/__tests__/locale-routing.test.ts::accept-language en redirects to /en`; `apps/web/__tests__/client-messages.test.ts::en keys complete outside PENDING_EN_NAMESPACES`; browser check (cdt, outside verify) |
| 2 | `<html lang>`, unprefixed paths → `/fr` | `apps/web/__tests__/session-wiring.test.tsx::<html lang> is the page's language`; `apps/web/__tests__/locale-routing.test.ts::every unprefixed route redirects under /fr with its query` |
| 3 | resolution order | `apps/web/__tests__/locale-routing.test.ts::cookie beats account beats accept-language beats fr` |
| 4 | switch saves `User.locale` | `apps/web/__tests__/language-switcher.test.tsx::choosing English replaces the route and patches me`; `apps/api/test/identity/locale.e2e-spec.ts::patch locale` |
| 5 | other browser lands in English | `apps/web/__tests__/language-switcher.test.tsx::account locale sets the cookie and redirects once` |
| 6 | first sign-in records locale | `apps/web/__tests__/language-switcher.test.tsx::an account without a language gets the page's`; `apps/api/test/identity/locale.e2e-spec.ts::sign-in without locale stores the page locale` |
| 7 | invalid locale / signed out | `apps/api/test/identity/locale.e2e-spec.ts::patch locale de is refused` |
| 8 | guard keeps locale | `apps/web/__tests__/session.test.ts::en guard keeps /en`; `apps/web/__tests__/auth-redirect.test.ts::in a language` |
| 9 | switcher accessible | `apps/web/__tests__/language-switcher.test.tsx::radio group named Language` |
| 10 | fallback only for listed namespaces | `apps/web/__tests__/client-messages.test.ts::an /en page lays French only under the pending namespaces`; `apps/web/__tests__/client-messages.test.ts::en keys complete outside PENDING_EN_NAMESPACES` |
| 11 | both widths | browser check (cdt at 390 and 1440 px, outside verify) |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; the migration only adds a nullable column and an enum (a down migration drops them). Branches that merged `develop` after s1 must revert the move too.
