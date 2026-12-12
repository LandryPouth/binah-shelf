# Tasks — Story 14-01

## Status: done

## Pre-Implementation

- [x] Epic 07 landed on `develop`
- [x] Read this story's `spec.md`, `plan.md`, the epic index (Porting rules) and the bethl sources listed
- [x] Check `@sentry/nestjs` on platform-node and `@sentry/nextjs` on Next 16 (throwaway boot); record the choice in Decisions

## Implementation

- [x] Port scrub + reporter specs (red), then the code; binah's +237 and route cases
- [x] Sentry init in `main.ts`; reporter in `all-exceptions.filter.ts` (5xx only, request id tag)
- [x] Web: instrumentation, configs, scrub, `global-error.tsx` with fr/en copy
- [x] `.env.example` entries

## Validation

- [x] Commands of `plan.md` green, via `flock … heavy`
- [x] Browser check of `global-error.tsx` at 390 and 1440 px

## Human to-do

- [ ] (later) Create the Sentry organisation and the `binah-api` / `binah-web` projects (epic 13) in the EU region (de.sentry.io): the owner chose it on 2026-12-12 (Cameroon law 2024/017), and the region cannot be changed after creation. In both projects' settings, turn on « Prevent Storing of IP Addresses » and the server-side Data Scrubber (with Advanced Data Scrubbing for `password`, `token`, `secret`, `email`, `phone`): a second line of defence behind the code's scrubbers.
- [ ] (before: deploy) Render (API): set `SENTRY_DSN`; Sentry starts only with `NODE_ENV=production` or a named `SENTRY_ENVIRONMENT`, so set `SENTRY_ENVIRONMENT=production` there too; optional `SENTRY_TRACES_SAMPLE_RATE` (0 by default).
- [ ] (before: deploy) Vercel (web): set `NEXT_PUBLIC_SENTRY_DSN` (read at build time, so redeploy after setting it) and `NEXT_PUBLIC_SENTRY_ENVIRONMENT` (`production` on Production, `preview` on Preview, otherwise previews report as production); for source maps `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT=binah-web`. The old web name `SENTRY_DSN` is ignored now.
- [ ] (later) Local: the DSN already in `apps/api/.env` no longer reports local runs (no production, no environment named); remove it, or leave it. The one in `apps/web/.env.local` uses the old name and is ignored.

## Result

- API: `ErrorReporter` (Sentry with `SENTRY_DSN`, no-op otherwise) called once from the exception filter for 5xx only, tags `source`, `requestId`, `errorCode`, `status`; `@sentry/node` 11 started by `src/instrument.ts` with every `dataCollection` category off; scrubber on events, breadcrumbs, and, with the static trace lifecycle (`traceLifecycle: 'static'`, review round 2), on transactions and every span (`beforeSendSpan`). Scheduled jobs: `withCronLock` (14-04) and the hold sweep report a failed run once (`source: cron`, job key, run correlation id).
- Web: `@sentry/nextjs` 11 on client/server/edge, off without `NEXT_PUBLIC_SENTRY_DSN`, same `dataCollection` and shared scrub cases; `app/global-error.tsx` in fr/en; source maps only with `SENTRY_AUTH_TOKEN`.
- Verify green on the merged tree (51aeaea's tree; evidence `.coding-flow/runs/2026-12-12T01-32-11-068Z-verify.json`): typecheck, test, lint, lint:deps.
- Review round 1 (privacy) fixed in aae179e; develop e92ff30 (07-04) merged in 62404bf, with the shared my-books e2e cleanup (editions proposed by its stores). Verify green on 62404bf's tree (evidence `.coding-flow/runs/2026-12-12T13-36-19-703Z-verify.json`). A first verify of that tree failed once in the API suite without naming the test; the API suite alone then passed 538 unit + 548 e2e, and the rerun is green.
- Web build without `NEXT_PUBLIC_SENTRY_DSN` nor `SENTRY_AUTH_TOKEN`: `heavy pnpm run build` passed (2026-12-12).
- Browser check (cdt, new page, API and web dev server inside one `heavy` slot with `SENTRY_DSN=` and `NEXT_PUBLIC_SENTRY_DSN=`, webpack dev server because turbopack fails to fetch Google Fonts here): `/fr` loads (title « Binah Shelf »), no console error, 0 request to Sentry. A throwaway page throwing under the root layout (never committed, trashed after) shows `global-error.tsx`: `/fr` → `lang=fr`, « Quelque chose s’est mal passé. … Réessayer réf. … »; `/en` → `lang=en`, « Something went wrong. … Try again »; same at 1440×900 and 390×844 mobile, no horizontal overflow, 0 Sentry request. Servers stopped, page closed.
- Review round 2 (privacy) fixed in d7869bb: `traceLifecycle: 'static'` with a span scrubber (`beforeSendSpan`), proved by a real client with a fake transport on the API and the web; console breadcrumbs keep only their level; breadcrumbs already on an event are scrubbed; selector tails cut; query attributes dropped; client-address headers and IPv4/IPv6 removed; Sentry data region EU (owner, 2026-12-12).
- Browser check of criterion 4 on a production build (review round 2: under `next dev` Sentry is off from `NODE_ENV` alone, which proved nothing): inside one `binah-heavy` slot, `pnpm --filter web build` and `next start -p 3100` plus the built API, every Sentry variable empty. cdt, new page: `/fr` (title « Binah Shelf », `lang=fr`) and `/en` (`lang=en`) load, no console error, 0 request to a Sentry host among 71. Servers stopped, page closed.
- Verify green after review round 2 (evidence `.coding-flow/runs/2026-12-12T14-40-17-139Z-verify.json`): typecheck, test, lint, lint:deps.
- Review round 3 (privacy) fixed in dffe4e7: web-vital selectors (`browser.web_vital.inp.target`, `lcp.element`, `cls.source.N`, any selector-shaped value) lose their attributes in span, breadcrumb and root-span data; frame `filename`/`abs_path` and the transaction name lose their query; free-text `key=value`, JSON, `Basic` and provider-key secrets redacted; server-side Sentry settings added to the Human to-do. Verify green (evidence `.coding-flow/runs/2026-12-12T15-30-25-448Z-verify.json`).
- Review round 4 (tests / spec) PASS, its P2 and P3s fixed: a non-Error throw caught by the SDK leaves without its text (`message`, `logentry`, `sentry.event` breadcrumb); wider `key=value` and credential-line patterns; unquoted selectors, relative URLs and the `transaction` tag; span scrubbing fails closed; `instrument.spec.ts` proves the start rule; global error page test checks `lang` and the report in both languages; spec aligned with what was built. Pattern tests now use our reporter's events (`source` tag), since a foreign event's message is redacted whole. Verify green on c8255fe (evidence `.coding-flow/runs/2026-12-12T16-14-08-562Z-verify.json`): typecheck, test, lint, lint:deps.

### Rollback Notes
