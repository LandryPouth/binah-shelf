# Plan — Story 13-02

## Implementation Context

Likely files: `apps/api/src/app.setup.ts` (+ spec), `apps/web/middleware.ts` or `next.config.ts` (headers, CSP nonce), `apps/web/app/.well-known/security.txt/route.ts`, `apps/api/test/security-headers.e2e-spec.ts`, `apps/web/__tests__/csp.test.ts`, `.github/dependabot.yml`, `tools/check-pinned-actions.mjs` (+ test), `docs/security/*`.

Execution mode: `STRICT`. Scout: no.

Avoid: changing auth flows; loosening any existing guard.

## Decisions

- CSP report-only in preview first, enforced in production by `CSP_ENFORCE=true` once the preview shows no violation (run checks it).
- **API headers by Nest's `useSecurityHeaders`**, not the `helmet` package: same headers and defaults (helmet 8), no new dependency, and set in the same hook as the CSRF check, so 404s and refusals carry them.
- **CSP `style-src 'unsafe-inline'`**: the server-rendered HTML carries `style` attributes no nonce can cover; a style runs no code. Scripts never get `unsafe-inline` nor `unsafe-eval`.
- **`connect-src` has no API origin**: the browser reaches the API through the site's own `/api/v1` rewrite. Sentry's ingest is added from the DSN, only when it is set.
- **`/.well-known/security.txt` is a rewrite to `/security.txt`**. Without `SECURITY_CONTACT` (development, previews) it gives the repository's report form; the Vercel production build refuses to go on without it.
- **Session cookie test in `apps/api/test/identity/`**: `src/identity` may not import `app.setup` (`identity-no-domain`), and only that test folder may use both.
- **zod runs `jitless`** (`packages/shared/src/accounts.ts`): zod probes `new Function` once, which the policy refuses; the page still worked, but every page reported a violation. Found by the browser suite.
- **`security-contact.ts` apart from `security-txt.ts`**: `next.config.ts` reads the rule through `env.ts`, and Next does not resolve `@/` while loading its config. The first version broke `next build`; a test now walks the config's imports.
- **Browser proof as a suite, `test:e2e:csp`**: `binah-serve` starts `next dev`, where there is no CSP by design, so it cannot show the enforced policy. The e2e package builds and starts the production site itself; it also runs every night in `e2e.yml`.
- `pnpm audit --prod` is a CI job of its own with `continue-on-error`: a warning, never a gate (spec).
- Assumption (owner absent): `CSP_ENFORCE` stays report-only unless it is exactly `true`; production needs it set by hand (Human to-do).
- Assumption (owner absent): `incident.md` says a breach is notified to the authority and to the people concerned (law 2024/017, article 22) from published analyses, not from the law's text; no deadline is given, the lawyer confirms it (13-03's review).

## Security Questions (for the STRICT review)

- Does any page need `unsafe-inline`/`unsafe-eval` in production? Is the nonce unique per request and never cached by Vercel?
- Is CORS reflecting arbitrary origins anywhere?

## Test Plan

e2e headers and CORS, web CSP test, cookie flags test, pinned-actions test; browser under enforced CSP at 390/1440 fr/en.

## Acceptance Traceability

1. `apps/api/src/app.setup.spec.ts::in production, … carries HSTS, nosniff, frame-ancestors none and the referrer policy, never X-Powered-By`
2. `apps/api/src/app.setup.spec.ts` (the CORS tests: preflight refused from another origin, granted to the web origins, no grant on a simple GET)
3. `apps/web/__tests__/security-headers.test.ts::in production with CSP_ENFORCE=true, the page and the browser get the same policy, with a nonce per request`; in the browser, outside verify: `packages/e2e-tests/tests/csp.spec.ts::pages of … work under the enforced policy` + `::a reader checks out under the enforced policy` + `::the seller's form may upload a photo to Cloudinary and preview it; anything else is refused`
4. `apps/api/test/identity/session-cookies.e2e-spec.ts::in production, each session cookie is HttpOnly, Secure, SameSite=Lax and host-only (no Domain)`
5. `scripts/check-pinned-actions.test.mjs::flags an action used by tag, asking for its full commit SHA` + `::every workflow of this repository pins its actions (story 13-02)`
6. `apps/web/__tests__/security-headers.test.ts::names the operator's contact, an expiry under a year, the languages and its canonical address` + `::is served as plain text`; at the real address, outside verify: `packages/e2e-tests/tests/csp.spec.ts::security.txt is served as text at its well-known address`
7. Outside verify: `packages/e2e-tests/tests/csp.spec.ts` in its four projects (390 and 1440 px, fr and en), with Playwright rather than `cdt` (see Decisions).

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert; or set `CSP_ENFORCE=false` to fall back to report-only without a deploy of code.
