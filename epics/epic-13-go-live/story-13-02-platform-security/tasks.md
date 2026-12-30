# Tasks — Story 13-02

## Status: in-progress

## Pre-Implementation

- [x] 13-01 landed; read spec.md, plan.md; `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing tests first (headers, CORS, CSP nonce, cookies, pinned actions)
- [x] API headers and CORS, web CSP and headers, security.txt, dependabot, docs/security

## Validation

- [ ] Commands green via `heavy` (one verify at close); browser under enforced CSP, 390/1440 fr/en

## Human to-do

- [ ] (before: deploy) Give a working contact address for `security.txt` (`SECURITY_CONTACT`); create `security@<domain>` once the domain exists.
- [ ] (before: deploy) Turn on Dependabot alerts in the repository settings; check « Require actions to be pinned to a full-length commit SHA ».
- [ ] (before: deploy) FIDO2 keys or 2FA on GitHub, Vercel, Render, the database provider, Cloudinary, Sentry, Meta, Resend, DeepL, UptimeRobot.

- [ ] (before: deploy) Set `CSP_ENFORCE=true` in Vercel Production; leave it unset in Preview, whose console then shows any violation without blocking.
- [ ] (before: deploy) Have the lawyer confirm the breach notification of `docs/security/incident.md`: which authority, which deadline (law 2024/017, article 22).

## Result

- API: `configureApp` sets the headers and the CORS (`app.setup.ts`), for every answer. Web: `lib/security-headers.ts`, `proxy.ts` (CSP and nonce), `next.config.ts` (fixed headers), `/.well-known/security.txt`.
- Repository: actions pinned to full SHAs (`scripts/check-pinned-actions.mjs`, in `lint` and `api:check`), `.github/dependabot.yml`, CI job `audit` (warning only). Guides: `docs/security/` (4 files, fr).
- Two defects found by building and opening the production site, both fixed with a test: `next build` stopped on an `@/` import reached from `next.config.ts`; zod's `new Function` probe raised a violation on every page.
- Browser (30/12, `heavy pnpm run test:e2e:csp`, headless Chromium rev 1223, production build, CSP enforced): **28 passed (7.5m)**, 390 and 1440 px, fr and en. Each run opens the pages of a visitor, a reader, a seller and an admin, places an order, and checks that another origin and an inline handler are refused.
- Targeted tests (30/12): api unit 44 (`app.setup`, `common/config`), api integration 38 (session cookies, sessions, conventions), web 33 (headers, env list), shared 4 (accounts), e2e fixtures 46, scripts 126. Typecheck and lint of every package pass; `lint:deps` passes.
- Not proven: a photo sent through the seller's own form to the real Cloudinary (the suite checks the policy with intercepted requests from that page); the pages in `cdt` (criterion 7, see plan.md); the headers on Vercel and Render (13-06); the workflows' new steps on GitHub (first run with the PR and the nightly E2E).
- `develop` (e5133164) is merged in: the browser suite needs its admin second-factor fixture.

### Rollback Notes

- CSP only: `CSP_ENFORCE=false` in Vercel, then redeploy: report-only again, no code change.
- The rest: revert the story's commits; no migration, no data. A browser keeps HSTS for up to a year: the site must stay on HTTPS.
