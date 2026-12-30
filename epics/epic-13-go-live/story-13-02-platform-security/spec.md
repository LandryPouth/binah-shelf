# Story 13-02 — La plateforme se protège

## User Value

Exposed on the internet, the app must not be framed, sniffed, downgraded to HTTP or called from another site with the visitor's cookies. Security headers, a strict CORS, checked cookie flags and a way for researchers to report a flaw make the platform safe to open, and the security guides tell the owner what to watch.

**Must land first:** 13-01.

## Requirements

- API (`app.setup.ts`): `helmet` with HSTS (1 year, includeSubDomains in production only), `X-Content-Type-Options`, `frame-ancestors 'none'`, `Referrer-Policy: strict-origin-when-cross-origin`, no `X-Powered-By`; CORS limited to the web origin(s) from the config of 13-01 with credentials; preflight cached.
- Web (`next.config` `headers()` or middleware): a Content-Security-Policy with nonces for scripts (Next's documented pattern), allowing only the API origin, Cloudinary, Sentry's ingest (EU) and the fonts in use; `frame-ancestors 'none'`; HSTS; `Permissions-Policy` (camera for the site itself on every page, never a third party: a click inside the site loads no new policy, plan.md Decisions; no geolocation, microphone); `Referrer-Policy`. Report-only first in preview, enforced in production (a variable).
- Cookies: a test asserts the session cookies are `HttpOnly`, `Secure` in production, `SameSite=Lax` (or the value 02-xx chose), with the right domain; nothing sensitive in `localStorage`.
- `/.well-known/security.txt` on the web: contact (owner's to-do), expiry, preferred languages fr, en.
- Repository: `.github/dependabot.yml` (npm weekly, actions monthly), every GitHub action pinned to a full SHA (a test fails on a tag), `pnpm audit --prod` in CI as a warning job.
- `docs/security/` (fr): `README.md` (what protects what), `keys-and-accounts.md` (every account and secret, who holds it, 2FA/FIDO2, rotation), `platform-security.md` (headers, CORS, rate limits of 14-03, contact guard of 14-02, the handover code of 09-01, photo uploads, admin routes), `incident.md` (what to do on a leak: rotate, revoke sessions, inform per law 2024/017).

## Acceptance Criteria

- [x] Given any API response in production mode, When inspected, Then it carries HSTS, nosniff, `frame-ancestors 'none'` and the referrer policy, and no `X-Powered-By`.
- [x] Given a request from an origin not in the list with credentials, When it calls the API, Then the CORS preflight refuses it; from the web origin, Then it passes.
- [x] Given the web in production mode, When a page renders, Then its CSP has a per-request nonce, the page works (home, search, book page, sell form with photo upload, checkout, admin), and the browser console shows no CSP violation on these pages.
- [x] Given the session cookie in production mode, When set, Then `HttpOnly`, `Secure` and `SameSite` are as specified (test).
- [x] Given a workflow using `actions/checkout@v4`, When the tests run, Then they fail asking for a SHA.
- [x] Given `/.well-known/security.txt`, When fetched, Then it is valid (contact, expires) and served as text.
- [x] Given the pages above at 390 px and 1440 px in `/fr` and `/en` under the enforced CSP, When opened in headless Chromium by the Playwright suite on the production build (`test:e2e:csp`; planned with `cdt`, see plan.md Decisions), Then no violation and no broken image or script.

## Edge Cases

- Next's dev overlay and HMR need a looser CSP: development keeps today's behaviour.
- Cloudinary signed uploads post from the browser: their origin is allowed in `connect-src`/`img-src` only.

## UX

None visible; no page changes.

## Out of Scope

A WAF, bot protection beyond 14-03, a bug-bounty programme, 2FA for the admin (later epic).
