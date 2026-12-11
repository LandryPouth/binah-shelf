# Tasks — Story 12-01

## Status: planned

## Pre-Implementation

- [ ] Owner decisions 1 and 2 and the `## Boundaries` approval recorded in the epic index; otherwise stop
- [ ] ctx7: next-intl 4 routing with `as-needed` in Next 16 `proxy.ts`, `setRequestLocale`, `createNavigation`
- [ ] Scout: route groups, `proxy.ts` matcher, `lib/session.ts` redirects, `lib/navigation.ts`, `lib/client-messages.ts`; list the open branches that add pages

## Implementation

- [ ] Failing tests: `PATCH /v1/me` locale e2e, routing table, switcher, fallback registry
- [ ] Migration `User.locale`; `identity` DTOs and sign-up locale; OpenAPI regenerated
- [ ] `git mv` every route group under `app/[locale]/`; `[locale]/layout.tsx` with `<html lang>`; `routing.ts`, `request.ts`
- [ ] `proxy.ts` composition and matcher; locale-aware `next` and links
- [ ] Language switcher in the account menu and the footer; account → cookie sync at sign-in and session load
- [ ] `en.json` for the root namespaces, `footer`, `home`, `pages`, `overlay`, `language`; `PENDING_EN_NAMESPACES`

## Validation

- [ ] Commands of `plan.md` green, via `flock ~/.cache/binah-test-db.lock heavy …`
- [ ] `cdt` at 390 px and 1440 px: `/`, `/en`, switch signed in, sign-in on a fresh profile

## Human to-do

## Result

### Rollback Notes
