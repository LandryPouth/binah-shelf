# Story 12-01 — English home and the language choice that sticks

## User Value

An English-speaking reader opens `/en` and reads the home and the whole shell (top bar, tab bar, footer, live search, sign-in modal, states) in English. They choose « English » once; it applies at once, is saved on their account, and comes back on another device at sign-in. The page declares its language to screen readers and search engines. French pages live under `/fr`; any old unprefixed link still arrives, redirected to the visitor's language.

Walking skeleton of epic 12: `/` → `proxy.ts` (picks `/fr` or `/en`) → (next-intl routing) → `app/[locale]/` layout (`<html lang>`) → switcher → `PATCH /v1/me` → `User.locale` → the home rendered in English from `en.json`.

## Requirements

- R1 — Routing (next-intl 4, read with ctx7 first): `apps/web/i18n/routing.ts` with `locales: ["fr", "en"]`, `defaultLocale: "fr"`, `localePrefix: "always"` (owner, 2026-12-11); every route group moves under `apps/web/app/[locale]/` (`git mv`, contents untouched except imports); `app/api/*` stays outside; `i18n/request.ts` loads `messages/<locale>.json`; `generateStaticParams` / `setRequestLocale` where pages are static today.
- R2 — `proxy.ts` composes next-intl's middleware with the existing `/api/v1` header forwarding and `x-binah-path` guard header; the matcher covers every page (not only private ones); `lib/navigation.ts` links and `lib/session.ts`'s `next` redirects keep the visitor's locale (`/en/account` → `/en/login?next=/en/account`).
- R3 — Locale resolution: a prefixed URL wins for the page shown. A bare `/` or an unprefixed path (`/books/x`, `/account`, an old emailed link) is redirected by `proxy.ts`, keeping path and query, to the locale picked in this order: `NEXT_LOCALE` cookie > the signed-in account's `User.locale` (read in the proxy from the session's access token, which carries a `locale` claim — no database in the proxy) > `Accept-Language` > `fr`. The account's language reaches the cookie on the first page after a sign-in in a browser (password, Google, Facebook, emailed link alike): the web sets the cookie and, when the page's language differs, redirects once to the same page in the account's language (its `next` too); later pages of that browser leave the URL alone, so a shared `/fr` link stays French and a choice made on another device reaches this one at its next sign-in. A signed-in user without `locale` gets the current page's language saved.
- R4 — API (`identity`): migration `User.locale` (`Locale` enum `fr` | `en`, nullable); `PATCH /v1/me` accepts `{ locale }` (alone or with `name`), validated by the enum; `GET /v1/me` and the session user return it; sign-up stores the locale of the page that signed up (`Accept-Language` sent by the web from the URL locale).
- R5 — One switcher, `components/shell/language-switcher.tsx`, built from `packages/ui` (shadcn `ToggleGroup` or `RadioGroup`): a radio group named « Langue » / « Language », options « Français » / « English » (never « FR » / a flag), `aria-checked`. It sits in the account menu (board Compte « Langue » if drawn) and in the footer. Choosing a language changes the page at once (`router.replace` to the same path in the other locale), sets the cookie, and sends the `PATCH` without waiting; a failed `PATCH` is logged and retried at the next session load.
- R6 — `<html lang>` comes from the `[locale]` segment (`app/[locale]/layout.tsx`), `openGraph.locale` `fr_FR` / `en_GB`; the root `app/layout.tsx` no longer reads a fixed locale.
- R7 — Messages: `apps/web/messages/en.json` holds, fully translated, the root client namespaces (`app`, `shell`, `nav`, `liveSearch`, `book`, `states`, `auth`, `accountEmails`), `footer`, `home`, `pages`, `overlay` and the new `language`. `i18n/request.ts` deep-merges `fr.json` under `en.json` **only for the namespaces listed in `PENDING_EN_NAMESPACES`** (exported next to `CLIENT_NAMESPACES`, emptied by 12-03); a key missing outside that list is an error. `pickMessages` keeps sending only the zone's namespaces, per locale.
- R8 — The home's data (`GET /v1/home`) is unchanged; its fixed words come from `home`.

## Acceptance Criteria

- [x] Given a visitor without cookie and `Accept-Language: en`, When they open `/`, Then they are redirected to `/en` and the home, top bar, footer and tab bar show no French string (the home's book titles and shop names excepted).
- [x] Given `/fr/books/<slug>` and `/en/books/<slug>`, When the HTML is read, Then `<html lang="fr">` and `<html lang="en">` respectively; Given each path of `routes` in `lib/navigation.ts` without prefix (the fixture list of the routing test, with a query), When it is opened without cookie, account or `Accept-Language`, Then it redirects to the same path under `/fr` and renders as before (same guard, same redirect).
- [x] Given an unprefixed path and the order cookie > account > `Accept-Language` > `fr`, When each signal is set alone and then in pairs, Then the redirect follows the first one present (cookie `en` beats account `fr`; account `en` beats `Accept-Language: fr`).
- [x] Given a signed-in reader on `/fr` whose account has `locale = fr`, When they choose « English » in the switcher, Then the page becomes `/en` at once and `GET /v1/me` returns `locale: "en"`.
- [x] Given that reader signing in on another browser without cookie, When the sign-in succeeds on `/fr/search`, Then they land on `/en/search`.
- [x] Given an account without `locale` signing in on `/en`, When the sign-in succeeds, Then `User.locale` is `en`.
- [x] Given `PATCH /v1/me` with `{ locale: "de" }`, When it is sent, Then 400 `VALIDATION_FAILED`; Given it signed out, Then 401.
- [x] Given `/en/account` signed out, When it is opened, Then the visitor goes to `/en/login?next=/en/account`.
- [x] Given a screen reader on the switcher, When it is reached, Then it reads « Language, radio group » and « English, checked, 2 of 2 ».
- [x] Given `/en/search` (namespace `search` still in `PENDING_EN_NAMESPACES`), When it renders, Then it shows French text with no raw key; Given a key missing from `en.json` in a namespace not listed, When the tests run, Then a test names it.
- [x] Given the home at 390 px and 1440 px in English, When compared with board Main / Accueil-mobile, Then the layout holds (no overflow from longer English words).

## Edge Cases

- A shared `/fr/…` link opened by an English account: the URL is explicit and stays French (the switcher is one tap away); only unprefixed paths are redirected by the order of R3.
- Shared device: the language cookie carries nothing personal; sign-out keeps it.
- The emailed-link pages (`/fr/confirm-email`, `/en/reset-password`) and any old unprefixed emailed link keep their token query through the redirect.
- `/api/v1/*`, `/webhooks/*`, static files and `_next/*` are never redirected by the locale middleware.
- Bots without `Accept-Language` get French.

## UX Notes

Boards Main, Accueil-mobile, Compte (Langue row), Nav, Tabbar. No new layout: the switcher is a two-option segmented control from `packages/ui`.

## Out of Scope

- The other screens in English (12-03), server errors and emails (12-02), formats (12-03), content translation (12-04).
