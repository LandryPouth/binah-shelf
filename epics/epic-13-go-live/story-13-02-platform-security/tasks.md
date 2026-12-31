# Tasks — Story 13-02

## Status: done

## Pre-Implementation

- [x] 13-01 landed; read spec.md, plan.md; `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing tests first (headers, CORS, CSP nonce, cookies, pinned actions)
- [x] API headers and CORS, web CSP and headers, security.txt, dependabot, docs/security

## Validation

- [x] Commands green via `heavy` (one verify at close); browser under enforced CSP, 390/1440 fr/en

## Human to-do

- [ ] (before: deploy) Give a working contact address for `security.txt` (`SECURITY_CONTACT`); create `security@<domain>` once the domain exists.
- [ ] (before: deploy) Turn on Dependabot alerts and « Private vulnerability reporting » in the repository settings (without it, the report form that stands in for `SECURITY_CONTACT` is closed); check « Require actions to be pinned to a full-length commit SHA ».
- [ ] (before: deploy) FIDO2 keys or 2FA on GitHub, Vercel, Render, the database provider, Cloudinary, Sentry, Meta, Resend, DeepL, UptimeRobot.

- [ ] (before: deploy) Check that every subdomain of the domain answers over HTTPS, before the first production answer: HSTS covers them all for a year (`includeSubDomains`).
- [ ] (before: deploy) Turn the Vercel Toolbar off for pre-production, open the preview pages with the console (docs/deployment.md, step 6), then set `CSP_ENFORCE=true` in Vercel Production (the build refuses to go on without it); leave it unset in Preview.
- [ ] (before: deploy) On the deployed site, before announcing it, run the four checks of docs/deployment.md « Vérifier », the nonce one twice (two different codes).
- [ ] (before: deploy) Have the lawyer confirm the breach notification of `docs/security/incident.md`: which authority, which deadline (law 2024/017, article 22).

## Result

- API: `configureApp` sets the headers and the CORS (`app.setup.ts`), for every answer. Web: `lib/security-headers.ts`, `proxy.ts` (CSP and nonce), `next.config.ts` (fixed headers), `/.well-known/security.txt`.
- Repository: actions pinned to full SHAs (`scripts/check-pinned-actions.mjs`, in `lint` and `api:check`), `.github/dependabot.yml`, CI job `audit` (warning only, green check), no known production advisory left. Guides: `docs/security/` (4 files, fr).
- Two defects found by building and opening the production site, both fixed with a test: `next build` stopped on an `@/` import reached from `next.config.ts`; zod's `new Function` probe raised a violation on every page.
- Browser, after review round 1 (30/12, `heavy pnpm --filter @binah/e2e-tests test:e2e:csp`, headless Chromium rev 1223, production build, CSP enforced): **44 passed (7.7m)**, 390 and 1440 px, fr and en. Pages of a visitor, a reader, a seller and an admin; every page of a checkout; a photo sent through the form (ticket, Cloudinary and confirmation intercepted); the camera kept from `/fr` to the studio by links; the static 500 page; answers the proxy does not stamp.
- The first run (28 passed) and the first one after the fixes (40 of 44) showed a hole: the accounts were French, so the first signed-in `/en` page of each visit turned into `/fr` and was examined in French. The suite now gives the account the project's language and checks that each page keeps it.
- Targeted tests after round 1 (30/12): web 40 (security headers, env list, global error), api 50 (`app.setup`, `common/config`), pinned actions 8, e2e fixtures 46. Typecheck of web, api and e2e-tests, and lint of the touched files, pass.
- Not proven: a photo on the real Cloudinary; a real camera (the suite reads the policy Chromium applies: its headless build has no camera); the pages in the owner's Chrome (`cdt`); the headers on Vercel and Render (13-06), which policy each address gets there included; the two nightly jobs on GitHub (first run after the merge).
- `develop` (7859bacc, story 13-05 included) is merged in.
- After review round 2 (30/12): the whole `test:e2e:csp` again, same browser and build mode: **52 passed (9.1m)**. Web unit tests touched, `CI=true`: security headers, edge, locale routing, quiet config, env list (92); api `app.setup`, `common/config`, identity (65), e2e files `auth`, `session-cookies`, `social` (66, `binah_test`); repository scripts 132. Typecheck of web, api and e2e-tests, `lint:deps` and lint of the touched files pass.
- Close (30/12): review round 3 (4 P3) fixed; `develop` (c367a48c, story 13-04) merged, both CI jobs kept. `ai-flow verify --story` green (`2026-12-30T12-40-19-777Z`: typecheck, test 1643 s, lint, lint:deps). Two earlier runs were cut, not red: one by the 1800 s limit with another story's verify running beside it, one stopped while it waited for a slot.

### Rollback Notes

- CSP only: `CSP_ENFORCE=false` in Vercel, then redeploy: report-only again, no code change.
- The rest: revert the story's commits; no migration, no data. A browser keeps HSTS for up to a year: the site must stay on HTTPS.
