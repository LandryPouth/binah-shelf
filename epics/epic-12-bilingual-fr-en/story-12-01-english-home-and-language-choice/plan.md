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
- **Sign-up** (corrected after review 12-01 round 1, P1): the web's `submitAuth` sends the page's language as a validated `locale` field of the register body (`fr` | `en`, anything else 400); the API records the account in it, whatever the browser's `Accept-Language`. A client that sends no `locale` falls back to the site language `Accept-Language` weighs highest (`q=`, as the web reads it; round 2), else `fr`. So signing up on `/en` with a French phone stores `en` and `LocaleSync` keeps the page. Social sign-ups store null and get the page's language at their first page.
- **Pending choice per account** (review 12-01 P2, round 2): `binah:locale-pending` holds `{ userId, locale, at }`, the account the browser is lined up with when the choice was made; `LocaleSync` replays it only for that account, and sign-out / deletion (`forget`) drop it. It is dropped after 24 h, so an old offline failure cannot overwrite a newer choice made on another device after that; within the day the retry required by R5 wins (accepted trade-off). With no lined-up account nothing is kept: the choice still applies to the page and the cookie.
- **The sign-in modal's `next` follows the account** (review 12-01 round 2): `LocaleSync` turns the page into the account's language with `pageInLocale`, which also rewrites a prefixed `next` (`/fr/cart` → `/en/cart`), so the modal does not send the reader back to the old language.
- **Without localStorage** (review 12-01): the memory falls back to the visit (in memory): later pages of the same visit leave the URL alone; a full reload lines up once more (bounded, never a loop).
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
| 1 | `Accept-Language: en` → `/en`, home in English | `apps/web/__tests__/locale-routing.test.ts::accept-language en redirects to /en`; `apps/web/__tests__/client-messages.test.ts::en keys complete outside PENDING_EN_NAMESPACES`; `apps/web/__tests__/home.test.tsx::in English, no French word is left on the home`; browser check (cdt, outside verify) |
| 2 | `<html lang>`, unprefixed paths → `/fr` | `apps/web/__tests__/session-wiring.test.tsx::<html lang> is the page's language`; `apps/web/__tests__/locale-routing.test.ts::every unprefixed route redirects under /fr with its query` |
| 3 | resolution order | `apps/web/__tests__/locale-routing.test.ts::cookie beats account beats accept-language beats fr` |
| 4 | switch saves `User.locale` | `apps/web/__tests__/language-switcher.test.tsx::choosing English replaces the route and patches me`; `apps/api/test/identity/locale.e2e-spec.ts::patch locale` |
| 5 | other browser lands in English | `apps/web/__tests__/language-switcher.test.tsx::account locale sets the cookie and redirects once`; `apps/web/__tests__/language-switcher.test.tsx::the sign-in modal's next follows the account too` |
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

## Review findings

### Round 1 — FAIL (security/bypass angle), HEAD 464c86d — 1 P1

- [x] P1 apps/api/src/identity/auth.controller.ts:69-73, apps/api/src/identity/locale.ts:12-16, apps/web/lib/auth-client.ts:54-59 — sign-up stores the browser's `Accept-Language` (first tag, else `fr`), the web never sends the page's locale; `planLocaleSync({accountLocale:"fr", pageLocale:"en", …})` → goTo `fr`: a reader with a French (or German) phone signing up on `/en` gets a `fr` account and is sent to `/fr` (breaks R4 / criterion 1). The API e2e sets the header itself, which the web never does — fix: the web sends the page's locale on register (validated `locale` field in the body, or `accept-language: <page locale>`); web test: sign-up on `/en` with `navigator.language = fr` stores `en` and causes no redirect; fix the stale comment at auth.controller.ts:72 and the plan Decision that claimed LocaleSync aligns the account to the page — **fixed**: `submitAuth` sends `locale` (the page's, `useLocale`) in the register body; `RegisterDto.locale` (`@IsIn`, null/other 400); controller `dto.locale ?? localeOfAcceptLanguage(...)`; comments and the Decision corrected. Tests: `apps/web/__tests__/auth-modal.test.tsx::signing up on /en with a French browser records the account in English` (red before: body had no locale), `apps/api/test/identity/locale.e2e-spec.ts::sign-up as the web sends it` (red with the old controller line, green after), `…::a sign-up locale that is not fr or en is refused`, and `language-switcher.test.tsx::the plan` (account `en` on `/en` → no goTo)
- [x] P2 apps/web/lib/locale-client.ts:13 — `PENDING_KEY` is not tied to a user and `forget()` (sign-out, account deletion: account-view.tsx:101, :168) does not clear it: A's failed switch to `fr` is saved onto B's account at B's next sign-in on the same browser; a stale pending also overwrites a newer choice from another device — fix: store `{ userId, locale }`, replay only when the user matches, clear it in `forget()`; test: A's pending never reaches B — **fixed**: pending stored as `{ userId, locale }` (the synced account), `pending(userId)` returns only that account's, `forget()` clears it, `settle()` drops it once saved. Test `language-switcher.test.tsx::a choice left pending by one account never reaches the next one on this browser` (red before: A's `fr` returned for B)
- [x] P3 proxy matcher — dot paths (`/fr/seller/books/a.b`) skip the proxy, so a forged `x-binah-path` is not replaced there (effect limited by `safeNext`/`pagePath`) — fix: drop or overwrite any incoming `x-binah-path` where the proxy does not set it (or read the path from params); test on a dot path — **fixed**: matcher skips a dotted path only outside `/fr/` and `/en/` (files of `public/`), so `/fr/seller/books/a.b` goes through the proxy and its `x-binah-path` is replaced; tests in `edge.test.ts::a page whose address holds a dot…`
- [x] P3 apps/api/src/identity/me.dto.ts — `PATCH /v1/me {"locale": null}` passes and writes null — fix: `ValidateIf(d => d.locale !== undefined)` + `@IsIn`, test null → 400 — **fixed**: `ValidateIf(locale !== undefined)` + `@IsIn`; `locale.e2e-spec.ts::patch locale de is refused` now also sends null → 400
- [x] P3 locale-client without localStorage — `markSynced` fails silently, every load redirects to the account's language, a shared `/fr` link never stays French — fix: fall back to an in-memory or cookie marker; test with a throwing localStorage — **fixed**: read/write fall back to an in-memory map for the visit; test `language-switcher.test.tsx::without localStorage, a later page of the same visit leaves the URL alone`
- [~] P3 cookies — `NEXT_LOCALE` and `setLocaleCookie` have no `Secure` in production; `binah:locale-synced` keeps a user id after the session ends — fix: `Secure` when served over https; clear the marker when the session is gone — **fixed** for `Secure` (`setLocaleCookie` adds it on https, next-intl's `localeCookie.secure` in production); `[~]` for the marker after the session ends: it holds an opaque account id only, is replaced at the next sign-in and cleared at sign-out; clearing it on expiry would need a client component on every signed-out page — kept as is
- [x] P3 proxy matcher `(?!api|…|webhooks…)` also skips `/apiary`, `/webhooksx` — fix: anchor as `api/` and `webhooks/`; matcher test — **fixed**: anchored as `api/`, `webhooks/`, `_next/`, `_vercel/`; test `edge.test.ts::only the folders /api/ and /webhooks/ are skipped…`
- [x] P3 tasks.md — `### Rollback Notes` twice — fix: merge — **fixed**: the empty second heading removed

### Round 2 — PASS (tests/spec angle), HEAD 6b64dae — 0 P1
- [x] P3 spec.md R3 — says sync on each session load; shipped behaviour (Decision) is first page after a sign-in — fix: rewrite R3 to match the Decision. — **fixed**: R3 now says the first page after a sign-in in a browser follows the account (its `next` too); later pages leave the URL alone
- [x] P3 apps/web/lib/locale-client.ts planLocaleSync (pending branch) — a stale failed pending choice overwrites a newer choice made on another device — fix: timestamp the pending choice and drop it after a short window, or record as accepted trade-off in Decisions. — **fixed**: the pending choice carries `at` and is dropped after 24 h (`PENDING_MAX_AGE_MS`); within the day the R5 retry wins, recorded as an accepted trade-off in Decisions. Test: `language-switcher.test.tsx::a failed choice older than a day is dropped…` (red before: still `en` after 25 h)
- [x] P3 apps/web/components/auth/auth-modal.tsx goOn — `next` keeps its old prefix (/fr/cart) while LocaleSync moves to the account's language: reader ends on /fr/cart and stays French (criterion 5 with a `next`) — fix: rebuild `next` with withLocale(next, accountLocale) (or LocaleSync rewrites the next param), with a failing-first test. — **fixed** in `LocaleSync` rather than the modal: `pageInLocale` rewrites a prefixed `next` with the target language, so whichever of the modal and `LocaleSync` navigates first, the reader ends on `/en/cart`. Test: `language-switcher.test.tsx::the sign-in modal's next follows the account too` (red before: `next=%2Ffr%2Fcart`)
- [x] P3 criterion 1 proof indirect — fix: render test of Home with en.json asserting no French string ([éèàç]) outside data. — **fixed, and it found a real gap**: the new test `home.test.tsx::in English, no French word is left on the home` (rendered with `messagesFor("en", …)` as the app does) failed on « dès » and « boutiques »: the home's book cards use `search.card`, a pending namespace laid with French. `search.card` is now translated in `en.json`; `client-messages.test.ts` checks the rest of `search` stays French and `card` is complete in English
- [x] P3 apps/web/proxy.ts matcher — public/fr or public/en would go through the proxy — fix: test that fails if public/fr or public/en exists. — **fixed**: `edge.test.ts::no public file lives under /fr/ or /en/` (red with a `public/en` folder created, green without)
- [x] P3 setPending with userId null is never re-sent and lingers — fix: drop it (or don't store) when no owner is known. — **fixed**: with no lined-up account nothing is kept (`setPending`); test `language-switcher.test.tsx::a choice made before this browser knows any account is not kept with no owner` (red before)
- [x] P3 submitAuth(mode, values, send, locale) argument order — fix: options object. API localeOfAcceptLanguage ignores q= — fix: weigh q= like the web's. — **fixed**: `submitAuth(mode, values, { locale, send })`; the API `localeOfAcceptLanguage` now weighs `q=` like the web (`apps/api/src/identity/locale.spec.ts`, red before on `de-DE, en;q=0.8` → `fr`)
- [x] P3 next build not proven locally on the [locale] move — fix: run `flock ~/.cache/binah-test-db.lock heavy pnpm --filter web build` once before closing. — **fixed**: `pnpm --filter web build` green (31 routes under `/[locale]`, `/_not-found`); a first run failed only on fetching Google Fonts (network), the rerun passed

### Round 3 — PASS (security/bypass angle), HEAD c583a62 — 0 P1 (second consecutive PASS: review loop closed)
- [x] P3 apps/web/proxy.ts:37 — when next-intl's decodePathname throws (malformed %-encoding) it returns a bare NextResponse.next() and the forged x-binah-path is forwarded — fix: if the response has no x-middleware-override-headers, return NextResponse.next({ request: { headers } }) (or strip PATH_HEADER before handing off); edge.test.ts case with a malformed path. — done: when next-intl answers with a bare next() (no override headers), the proxy returns NextResponse.next({ request: { headers } }) with the proxy's x-binah-path, keeping next-intl's other headers; edge.test.ts « a page with a broken %-encoding… » red then green.
- [x] P3 apps/web/proxy.ts:27-35 — the language redirect has no Cache-Control/Vary although it depends on cookie, token and Accept-Language — fix: `Cache-Control: private, no-store` (or Vary: Cookie, Accept-Language), asserted in locale-routing.test.ts. — done: the redirect carries `Cache-Control: private, no-store` and `Vary: Cookie, Accept-Language`; locale-routing.test.ts « the language redirect is never kept by a shared cache… » red then green.
- [x] P3 apps/web/components/shell/language-switcher.tsx:25 — uses withLocale, so a prefixed `next` keeps the old language when switching with the sign-in modal open — fix: pageInLocale in choose(), with a test. — done: choose() uses pageInLocale; language-switcher.test.tsx « switching with the sign-in modal open moves its next too… » red (next=%2Ffr%2Fcart) then green.
- [~] P3 apps/web/lib/locale-client.ts:94-97 — setPending tags the choice with SYNCED_KEY's account, not the account the PATCH goes to (stale tab after another sign-in) — fix: pass the rendering layout's user id to saveLocale, or record as accepted edge case. — accepted edge case: the account a PATCH reaches is known only to the server (the browser's cookies), not to the tab. SYNCED_KEY is shared by every tab and set by LocaleSync on the newest signed-in page, so it already names that account; the stale tab's own layout id (A) would be the wrong one. Only a failed retry can be misfiled, nothing of A leaks, and the 24 h expiry drops it.
