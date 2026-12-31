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
- `pnpm audit --prod` is a CI job of its own whose step turns a finding into a `::warning`: a warning, never a gate (spec), and never a red check (round 2: a job-level `continue-on-error` still shows one).
- Assumption (owner absent): `CSP_ENFORCE` stays report-only unless it is exactly `true`; a Vercel production build refuses it missing or mistyped, and accepts an explicit `false` (the rollback).
- Assumption (owner absent): criterion 7 is proven by the Playwright suite on the production build, not by `cdt`: `binah-serve` runs `next dev`, which sends no policy. The criterion's proof is reworded in spec.md.
- **Camera allowed to the site on every page** (review round 1, P1): the browser keeps the Permissions-Policy of the document it loaded, and the site's links load none. Third parties stay refused (`camera=(self)`, `frame-src 'none'`).
- **A minimal CSP on the answers the proxy does not stamp** (`FALLBACK_CSP`, round 2): `next.config` sends it on the skipped paths only, so no page carries two policies a host would have to choose between. Cost: in report-only mode (preview, rollback) a page enforces none of it; `X-Frame-Options: DENY` still refuses framing, `object-src` and `base-uri` are only reported.
- **The proxy skips folders and files by name**, never « any dot » (round 2: `/%66r/books/a.b` rendered a page without its policy). The list is written twice (Next reads the matcher as a literal); a test holds the two together and fails on a `public/` file missing from it. An unknown dotted address is now redirected and rendered as the site's 404.
- **Cloudinary stays allowed for every account** (`img-src`, `connect-src`; round 2, accepted): the web does not know the cloud's name (`CLOUDINARY_CLOUD_NAME` is the API's, the upload address arrives in each ticket). Using another account takes a script that already runs, which the nonce refuses, or injected markup loading an image.
- **Dependency advisories** (round 2): the seven of `pnpm audit --prod` are closed by minor or patch overrides (`cross-spawn` and `effect`: Prisma's command line; `mysql2`: installed, never used, the base is PostgreSQL; `minimatch`: build tool), none reachable by a request. Nothing stays open (30/12).
- **Pinned-actions check covers `uses` only**: a container image named by tag (`jobs.*.container`, `services.*.image`) is outside criterion 5, which speaks of actions.
- **`security.txt` names no `Canonical`** without `NEXT_PUBLIC_SITE_URL` (preview, local build), rather than localhost.
- **Criteria 3 and 7 are proven in a browser at night only** (round 2, accepted): the suite needs a database, the API, seeded data, a production build and Chromium, about 8 minutes, far over a minute per pull request. Each pull request runs the unit tests of the policy, the nonce and which policy each address gets; a page that stopped being rendered per request would be seen the following night.
- **`security.txt` is written by the build** (`force-static`), good for 180 days: an abandoned site stops announcing a contact, instead of renewing for ever. The cost: no deployment in 180 days and the file expires.
- **`SECURITY_CONTACT` refuses the names reserved for examples**; `ci/production.example.env` therefore holds the repository's real report form.
- **HSTS stays a year with subdomains from the first answer** (spec): a Human to-do asks to check every subdomain first, rather than a shorter start.
- **`yaml` as a root devDependency**, for the pinned-actions check: already in the lockfile, and a regular expression cannot read every way YAML writes a key.
- Assumption (owner absent): `incident.md` says a breach is notified to the authority and to the people concerned (law 2024/017, article 22) from published analyses, not from the law's text; no deadline is given, the lawyer confirms it (13-03's review).
- Review round 3 read the last fixes only, not the whole diff (owner's review-loop rule: after a round without P1, a new review covers only the fixes); rounds 1 and 2 read the whole story.

## Security Questions (for the STRICT review)

- Does any page need `unsafe-inline`/`unsafe-eval` in production? Is the nonce unique per request and never cached by Vercel?
- Is CORS reflecting arbitrary origins anywhere?

## Test Plan

e2e headers and CORS, web CSP test, cookie flags test, pinned-actions test; browser under enforced CSP at 390/1440 fr/en.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | API headers in production | `apps/api/src/app.setup.spec.ts::in production, %s carries HSTS, nosniff, frame-ancestors none and the referrer policy, never X-Powered-By` |
| 2 | CORS: other origins refused, the web's granted | `apps/api/src/app.setup.spec.ts::a preflight from %s is refused: no Access-Control-Allow-Origin, never the origin reflected` + `::a preflight from the web origin %s passes, with credentials, and is cached` + `::a simple GET from another origin gets no CORS grant, so the browser hides the answer` |
| 3 | a nonce per request, the pages work, no violation | `apps/web/__tests__/security-headers.test.ts::in production with CSP_ENFORCE=true, the page and the browser get the same policy, with a nonce per request`; in the browser, outside verify: nightly CSP suite (last run 30/12: 52 of 52), `packages/e2e-tests/tests/csp.spec.ts::a reader checks out under the enforced policy` + `::a seller adds a photo in the form under the enforced policy: sent to Cloudinary, previewed, ready` + `::the seller's form reaches Cloudinary only: another origin and an inline handler are refused` + the four « pages of … work under the enforced policy » |
| 4 | session cookie flags | `apps/api/test/identity/session-cookies.e2e-spec.ts::in production, each session cookie is HttpOnly, Secure, SameSite=Lax and host-only (no Domain)` |
| 5 | an action by tag fails | `scripts/check-pinned-actions.test.mjs::flags an action used by tag, asking for its full commit SHA` + `::flags every way YAML writes a step: flow mapping, quoted key, space before the colon, value on the next line, alias` + `::every workflow of this repository pins its actions (story 13-02)` |
| 6 | security.txt valid, served as text | `apps/web/__tests__/security-headers.test.ts::names the operator's contact, an expiry under a year, the languages and its canonical address` + `::is served as plain text`; at the real address, outside verify: `packages/e2e-tests/tests/csp.spec.ts::security.txt is served as text at its well-known address` |
| 7 | 390 and 1440 px, fr and en, enforced CSP | outside verify, nightly CSP suite (last run 30/12: 52 of 52): `packages/e2e-tests/tests/csp.spec.ts` in its four projects, Playwright on the production build (see Decisions; recorded in tasks.md) |
| — | camera kept through links (review, P1) | `apps/web/__tests__/security-headers.test.ts::allows the camera to the site itself on every page, one rule for all, never to a third party`; in the browser, outside verify: `packages/e2e-tests/tests/csp.spec.ts::a seller who enters by the home page and clicks through to the studio keeps the camera` |
| — | production never report-only in silence (review, P2) | `apps/web/__tests__/env-list.test.ts::a production build says true or false for CSP_ENFORCE: a typo never goes out as report-only in silence (story 13-02)` |

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert; or set `CSP_ENFORCE=false` to fall back to report-only without a deploy of code.

## Review findings

### Round 1 — FAIL (security and bypass) — 1 P1, 3 P2, 9 P3

- [x] P1 apps/web/lib/security-headers.ts:88-117 — `Permissions-Policy` is fixed when the document loads: a seller who enters at `/fr` (`camera=()`) and reaches the studio by client-side links keeps no camera, so « Scanner » fails or disappears (breaks 15-10, report-only mode and dev included) — fix: `camera=(self)` on every page, third parties still refused; browser test from `/fr` by clicks to the studio, checking the camera is allowed; docs/security/platform-security.md updated. Done: one rule, `camera=(self)`; the browser test failed on the old build (« camera: false » in the studio) before the fix.
- [x] P2 apps/web/lib/env.ts:98-107, turbo.json, ci/production.example.env — production can run report-only in silence: `CSP_ENFORCE` missing or mistyped (`True`, `1`) builds green — fix: `requiredOn: "vercel-production"` (explicit `false` stays valid for a rollback), turbo env list, example env, test; the curl check of the guide tells the enforced header from the report-only one. Done: required for `vercel-production`, in turbo, the example env and the guide; the curl check matches the enforced header only.
- [x] P2 packages/e2e-tests/tests/csp.spec.ts:122-168 — criterion 3's photo upload is not proven: no file goes through the form — fix: `setInputFiles` on the real input, ticket/Cloudinary/confirm intercepted, preview and ready state asserted. Done: a PNG chosen through the form's own button; the bytes sent, the signed confirmation, the `blob:` preview and « ready » asserted.
- [x] P2 .github/workflows/e2e.yml — the CSP run clears the report and traces of a failed journey, and adds a build and a 7.5 min suite under the same 40 min limit — fix: its own output and report folders, both uploaded, limit reviewed (or a separate job). Done: one job per suite (matrix), 40 min each, own folders (`*-csp`) and own artifact.
- [x] P3 plan.md Acceptance Traceability — use the `| # | Criterion | Proof |` table of the epic 14 plans, exact test names, so the proof scan binds them. Done.
- [x] P3 apps/web/proxy.ts:103 — dotted paths (`/foo.bar`, `/%66r/books/a.b`) skip the matcher and get no CSP — fix: static fallback CSP (`frame-ancestors 'none'; object-src 'none'; base-uri 'self'`) for them, or exclude only the known public files. Done: `FALLBACK_CSP` on every answer the proxy does not stamp.
- [~] P3 `_global-error.html` is prerendered without a nonce: under the enforced CSP « Réessayer » may do nothing — fix: establish when it is served, test it in the production suite, fix if real. Not a defect: `_global-error.html` (copied to `500.html`) is Next's own page (`builtin/app-error`), not `app/global-error.tsx`; its « Reload » is a plain form that needs no script. `next start` never serves it (a page whose code fails to load answers « Internal Server Error » in text); a host may, so `csp.spec.ts::the static 500 page, whose scripts the policy blocks, still reloads` proves the reload. Our « Réessayer » is rendered from the error shell, whose scripts carry the request's nonce (seen on a real 500).
- [x] P3 scripts/check-pinned-actions.mjs:12 — misses `- { uses: … }`, `"uses": …`, `uses : …`, composite actions — fix: parse the YAML and walk every `uses`. Done: `yaml` parser; composite actions under `.github` and any local action a step names.
- [x] P3 `FALLBACK_SECURITY_CONTACT` points to GitHub private reporting, which is disabled on the repository — fix: a Human to-do line (before: deploy). Done: Human to-do.
- [x] P3 security.txt expiry always renews and `SECURITY_CONTACT` accepts the `example.invalid` placeholder — fix: refuse the placeholder in production; expiry fixed or the choice noted in Decisions. Done: placeholders refused (and never served); the file is written by the build, see Decisions.
- [x] P3 HSTS `includeSubDomains` for a year from the first answer — fix: a Human to-do line (before: deploy): every subdomain answers over HTTPS first; or a short max-age to start, noted in Decisions. Done: Human to-do.
- [x] P3 CORS tests — add case, port and trailing-dot variants. Done (also a trailing slash and an explicit `:443`).
- [x] P3 csp.spec.ts — the checkout test does not go through `openPage`: broken images and failed scripts are not examined. Done: book, cart, checkout and order pages examined on the way; failed scripts watched on the whole context.

### Round 2 — PASS (security and bypass: 6 P3) / FAIL (spec, tests, situations: 2 P2, 6 P3) — 0 P1

- [x] P2 .github/workflows/ci.yml:77-90 — `pnpm audit` fails today (1 critical, 4 high: `cross-spawn`, `effect` through prisma, `mysql2` through `@nestjs/webhooks`); job-level `continue-on-error` still shows a red check on every PR, and a merge that waits for green never happens — fix: the tolerance in the step, with a `::warning`; then see which advisories a patch or minor version already closes, and take it when it is only that. Done: the step warns, the job has no `continue-on-error` (`scripts/ci-audit.test.mjs` runs the step with a stub `pnpm` that fails); the seven advisories closed by minor or patch overrides, `pnpm audit --prod`: « No known vulnerabilities found ».
- [x] P2 docs/deployment.md:187,200,204,242 — the guide forgets the new steps: `CSP_ENFORCE` and `SECURITY_CONTACT` in step 3, the preview pages to open with the console before enforcing, the header checks in « Vérifier », `CSP_ENFORCE=false` then a new deployment in « Revenir en arrière » — fix: added, and the nonce `curl` check on the deployed site as a `(before: deploy)` to-do. Done: the two variables in step 3, a new step 6 (preview pages with the console, then `CSP_ENFORCE`), the header and nonce checks in « Vérifier », the CSP rollback; `(before: deploy)` to-dos in tasks.md.
- [x] P3 apps/web/lib/security-headers.ts — on Vercel the minimal CSP of next.config and the page's could compete; the winner is unproven — fix: the minimal one only on paths the proxy skips. Done: two rules in `headers()`; a test compiles both the matcher and the header sources as Next does, address by address. On Vercel itself still unproven (13-06).
- [x] P3 apps/web/proxy.ts matcher — « any dot » lets `/%66r/books/a.b` skip the page's policy — fix: only the known public files and folders are excluded; test. Done: folders and files by name; `/%66r/books/a.b` and `/foo.bar` get a page policy (unit and browser tests).
- [x] P3 security-headers.ts:73 — `upgrade-insecure-requests` prints a console error on each page in report-only mode — fix: only when enforced; test. Done: enforced policy only.
- [~] P3 `contentSecurityPolicy()` — Cloudinary allowed for every account — fix: limited to our cloud's paths where the web knows its name, else the risk accepted in Decisions. Accepted: the web does not know the cloud's name, see Decisions.
- [x] P3 apps/api/src/app.setup.ts `frontendOrigins`, common/config/env.ts:43-47 — CORS compares raw text where CSRF normalises; `http://` accepted in production — fix: `new URL(o).origin`, `https:` required in production; tests. Done: `new URL(o).origin`, entries that are not web addresses dropped (never « null »), `https:` required by the production and preview checks.
- [x] P3 scripts/check-pinned-actions.mjs — an aliased key is missed — fix: resolved; container images by tag noted as out of the criterion. Done: aliased key resolved; container images in Decisions.
- [x] P3 docs/security/platform-security.md — Vercel's preview toolbar would appear as violations — fix: said, turned off for the check. Done: said there and in the guide's step 6, toolbar off for pre-production (path from Vercel's documentation).
- [x] P3 apps/web/lib/security-txt.ts:26 — the preview's canonical address is localhost — fix: the preview's address, or no `Canonical` there. Done: no `Canonical` without the site's address.
- [x] P3 spec.md — still says the camera is allowed only where the photo picker needs it — fix: as decided. Done.
- [x] P3 __tests__/security-headers.test.ts:249-277 — the storage test allows whole files and skips packages/ui — fix: by key, packages/ui included. Done: each key listed by file, `packages/ui/src` scanned, a write under a literal key refused; both tests seen red on a planted write.
- [~] P3 criteria 3 and 7 — proven in a browser at night only — fix: accepted in Decisions with its reason, or one short page check in the PR's CI if it stays under a minute. Accepted in Decisions, with its reason.

### Round 3 — PASS (last fixes only, independent reviewer) — 0 P0, 0 P1, 0 P2, 4 P3

- [x] P3 docs/deployment.md step 6 — the preview is empty at that point — fix: seed it first (« Préview »), sign in with the demo accounts. Done.
- [x] P3 docs/deployment.md step 3 — the first production build is red without `CSP_ENFORCE` — fix: say it is normal until step 6. Done.
- [x] P3 docs/deployment.md « Premier déploiement » — HSTS: every subdomain must answer over HTTPS first, browsers remember it for a year — fix: one line before step 7. Done.
- [x] P3 package.json — `minimatch` pinned exactly while the other overrides use a caret — fix: `^11.0.25`. Done: lockfile updated by `pnpm install`, still resolves 11.0.25 (published 25/12; no release-age rule found in the project).
