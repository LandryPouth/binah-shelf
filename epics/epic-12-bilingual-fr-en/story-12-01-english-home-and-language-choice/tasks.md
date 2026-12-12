# Tasks — Story 12-01

## Status: done

## Pre-Implementation

- [~] 07-01 merged; 07-03 not yet: started early by the orchestrator, lands only after 07-03 (plan.md Decisions); 11-01 not started
- [x] ctx7: next-intl 4 routing with `always` in Next 16 `proxy.ts`, `setRequestLocale`, `createNavigation`
- [x] Scout: route groups, `proxy.ts` matcher, `lib/session.ts` redirects, `lib/navigation.ts`, `lib/client-messages.ts`; list the open branches that add pages

## Implementation

- [x] Failing tests: `PATCH /v1/me` locale e2e, routing table (prefixed routes, unprefixed redirects, resolution order), switcher, fallback registry
- [x] Migration `User.locale`; `identity` DTOs and sign-up locale; OpenAPI regenerated
- [x] `git mv` every route group under `app/[locale]/`; `[locale]/layout.tsx` with `<html lang>`; `routing.ts`, `request.ts`
- [x] `proxy.ts` composition and matcher, redirect of unprefixed paths (cookie > account claim > `Accept-Language` > `fr`); `locale` claim in the access token; locale-aware `next` and links
- [x] Language switcher in the account menu and the footer; account → cookie sync at sign-in and session load
- [x] `en.json` for the root namespaces, `footer`, `home`, `pages`, `overlay`, `language`; `PENDING_EN_NAMESPACES`

## Validation

- [x] Commands of `plan.md` green, via `flock ~/.cache/binah-test-db.lock heavy …`
- [x] Browser at 390 px and 1440 px: `/`, `/fr`, `/en`, an old unprefixed path, switch signed in, sign-in on a fresh profile (headless Playwright: the `cdt` daemon hung)

## Human to-do

- [x] (before: next-story) Branches 07-02 and 07-03 (open while 12-01 started): merge develop after 12-01 lands, put their new pages under `app/[locale]/`, prefix new test hrefs with `/fr`, and list their new message namespaces in `PENDING_EN_NAMESPACES` until they have English text — done by the run (merge of develop b383c5c, 2026-12-11): pages already under `app/[locale]/` by git's rename detection, `receive.tsx` placed there, `next/link` → localized `Link` in `cart-line.tsx` and `seller/settings/page.tsx`, `book.receive` translated, `sellerSettings` added to `PENDING_EN_NAMESPACES`, stale `pages.sellerSettings` removed from `en.json`, `cart-one-shop.test.tsx` imports the prefixed layout
- [ ] (before: deploy) `prisma migrate deploy` adds `User.locale` (nullable, no backfill)

## Result

- Tests: web unit 669 green, `@binah/shared`/`ui` green; API unit and e2e green, including the new `test/identity/locale.e2e-spec.ts` (5) and the migration rollback suite, which now covers `20261211120000_user_locale.down.sql`. Lint, check-messages, lint:deps and typecheck green.
- Redirects, checked with curl on a dev server: `/` with `Accept-Language: en` → 307 `/en`; `/books/une-vie-de-boy?from=mail` → `/fr/books/…?from=mail`; cookie `NEXT_LOCALE=en` wins over `Accept-Language: fr`; `/confirm-email?token=…` keeps the token; `/en/account` signed out → `/en/login?next=%2Fen%2Faccount`; `/fr/seller/stock` → 308 `/fr/seller/books`.
- Browser (headless Chromium, 390 px and 1440 px):
  - `/en`: `lang="en"`, no French text and no horizontal overflow; `/fr` stays French.
  - `/en/search`: no raw message keys.
  - Signed out, `/en/account` opens the sign-in modal on `/en`.
  - An `en` account signing in on `/fr/search` lands on `/en/search`.
  - Choosing Français on `/en/account` goes to `/fr/account`, and `GET /v1/me` then returns `fr`.
  - A shared `/en/books/…` link stays English.
- After merging develop (07-02, 07-03), whose pages already sit under `app/[locale]/`: `/cart` redirects 307 to `/fr/cart` by default, and to `/en/cart` with `Accept-Language: en` or the cookie `NEXT_LOCALE=en`. Signed in, `/fr/cart` and `/en/cart` render with no page error and no raw keys. Signed out, both open the home in their language. The cart text on `/en/cart` stays French: `cart`, `orders` and `sellerSettings` are in `PENDING_EN_NAMESPACES` until 12-03.
- Dev data: the dev DB `binah` is migrated with `User.locale`. The dev account `test.reader@binah.local` was reused (its password was reset in dev only); its locale ends as `fr`.
- The local dev server needed `.next` cleared and `NODE_OPTIONS=--dns-result-order=ipv4first`: `next/font/google` fetches timed out (an environment problem, not this story).

### Rollback Notes

- Revert the merge; on the database run `prisma/rollbacks/20261211120000_user_locale.down.sql` (runbook in its header). This is lossy: saved language choices go, and readers fall back to the cookie or the browser language.
- Unprefixed URLs keep working after a revert. Prefixed `/fr/…` and `/en/…` links shared in the meantime would 404 until they are redirected.
