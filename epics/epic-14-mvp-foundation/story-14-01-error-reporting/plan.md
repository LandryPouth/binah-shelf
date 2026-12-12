# Plan — Story 14-01

## Implementation Context

Bethl sources (verified 11/12/2026, `~/dev/saas/bethl`):
- `apps/api/src/common/reporting/{error-reporter,scrub,reporting.module}.ts` + `error-reporter.spec.ts`, `scrub.spec.ts`
- `apps/api/src/common/tracing/{traces-sampler,before-send-transaction}.ts` + specs
- `apps/api/src/main.ts` (Sentry init, lines 8–30), `apps/api/src/common/filters/all-exceptions.filter.ts` (reporter call)
- `apps/web/{instrumentation,instrumentation-client}.ts`, `apps/web/sentry.{server,edge}.config.ts`, `apps/web/lib/{sentry-scrub,sentry-tracing}.ts`, `apps/web/app/global-error.tsx`

Binah targets: `apps/api/src/common/reporting/*`, `apps/api/src/common/tracing/*`, `apps/api/src/main.ts`, `apps/api/src/common/errors/all-exceptions.filter.ts`, `apps/api/src/app.module.ts`; `apps/web/instrumentation*.ts`, `apps/web/sentry.*.config.ts`, `apps/web/lib/sentry-*.ts`, `apps/web/app/global-error.tsx`, `apps/web/next.config.ts`, `apps/web/messages/{fr,en}.json` (`errors.global`); `.env.example` files.

Execution mode: `STRICT` (personal data leaving the machine). Scout pre-step: no.

Port: ESM imports with `.js`; Express `Request` → binah's platform-node request type (see `common/client-ip.ts`); Phone patterns: reuse binah's `+237` rules (`apps/api/src/phone-verification` / `common/phone-messages`) rather than bethl's if they differ.

## Decisions

- **Report from the exception filter**, not from an interceptor: one capture point, same as bethl, works whatever Sentry's HTTP integration does on platform-node.
- **No DSN = no-op**, so the code lands now and the account comes with epic 13.
- **`@sentry/node`, not `@sentry/nestjs`** (API): the API runs on `@nestjs/platform-node`, and the exception filter is our capture point, so the Nest integration adds nothing; `@sentry/node` 11 is started by `src/instrument.ts`, the first import of `main.ts`, only with `SENTRY_DSN` in production or a named `SENTRY_ENVIRONMENT` (review round 1: a DSN left in a local `.env` must not report development runs). The SDK still captures uncaught errors and unhandled rejections by itself (and the web captures browser and render errors): those leave with their type and frames, never their message; only events of our reporter (`source` tag `http`/`cron`) keep a message, ours and scrubbed.
- **Review round 1 (privacy)**: `ui.*` breadcrumbs lose every element attribute (`aria-label`, `title`, `alt`, `name` carry names); `tags`, `contexts` and `extra` are allowlists, other keys match exact names or name parts (`phoneNumber`, `x-api-key`…); text patterns widened in the log redaction and the shared copy alike (NFKC digits, up to three separators, `_` before a phone, `%40`, Bearer, JWT, fragments), and a corpus test asserts both give the same text; an inbound sampled parent never raises the trace rate; the segment `error.tsx` boundaries report too.
- **A non-HTTP error leaves reduced** (`reportableError`): its type, its library code and its stack frames, never its message, exactly like the logs (`describeError`): a Prisma or driver message prints query values, names included, which no pattern catches. An `HttpException` keeps its (our) message, scrubbed.
- **Every request body is dropped**, not only `/v1/auth/*` and `/webhooks/*`: simpler, and a body is never needed to understand a 5xx (the request id joins the report to the logs).
- **Two scrubbers, one set of cases**: the web's lives in `packages/shared/src/error-scrub.ts` (browser, server and edge), the API's in `common/reporting/scrub.ts` on top of its log redaction (`scrubText`), because the API's build never compiles `packages/shared` (same pattern as the phone and delivery rules). `scrub.spec.ts` runs the same cases (`ERROR_SCRUB_CASES`) on both.
- **`beforeSendTransaction` of bethl not ported**: tracing is off by default (rate 0) and `/v1/health` is never sampled; keeping slow/error transactions is for when the owner turns tracing on.
- **Static trace lifecycle** (review round 2): Sentry 11 streams spans by default (`traceLifecycle: 'stream'`), and a streamed span skips `beforeSendTransaction`, so with tracing on, span names and attributes would leave unscrubbed. API and web set `traceLifecycle: 'static'`: every transaction goes through the event scrubber, and every span (a standalone interaction/INP span included) through the span scrubber (`beforeSendSpan` wrapped with `withStaticSpan`): an interaction span loses its element's attributes like a click breadcrumb, a query string never stays. A real client with a fake transport proves it on both sides (`sentry-options.spec.ts`, `sentry-scrub.test.ts`). To revisit when the SDK drops the static lifecycle (v12): the same scrubber as a streamed `beforeSendSpan`.
- **Sentry 12 is an upgrade blocker** (review round 3): the static lifecycle goes away in v12, so upgrading `@sentry/*` past 11 means moving the span scrubber to the streamed `beforeSendSpan` first; the real-client tests fail on a `traceLifecycle|beforeSendSpan` warning, which flags it. Source-map upload to the EU organisation: `withSentryConfig` sets no `sentryUrl` (the org auth token carries its region); check it on the first CI upload.
- **Selectors in span and breadcrumb attributes** (review round 3): the web vitals name elements by selector in attributes (`browser.web_vital.inp.target`, `lcp.element`, `cls.source.N`), whatever the span's op. Those keys, and any value shaped like a selector with attributes (`[attr="…`), lose every element attribute, in span data, breadcrumb data and a transaction's root span (`contexts.trace.data`). Frames and the transaction name lose their query; free-text `key=value` secrets, `Basic` credentials and payment provider keys are redacted by both copies.
- **Sentry data region: EU** (owner, 2026-12-12; Cameroon law 2024/017): the organisation is created in the EU region (de.sentry.io), whose DSNs point at an `*.ingest.de.sentry.io` host. Nothing in the code assumes a host: the DSN comes from `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` as given.
- **Console breadcrumbs keep only their level** (review round 2): a console line prints whatever was logged, a caught error's message included (Next logs it), which would undo the rule that a foreign message never leaves.
- **Global error copy outside next-intl** (`lib/global-error-copy.ts`), not `messages/{fr,en}.json`: the page replaces the root layout that provides next-intl, and `en.json` arrives with 12-01 (no conflict). The language comes from the address (`/en/…` English, else French). « Réessayer » reloads the page rather than `reset()`: the layout that failed must be rebuilt.
- **`dataCollection` all off, not `sendDefaultPii`** (API and web): Sentry 11 removed `sendDefaultPii` and collects users, cookies, headers, query params, bodies, database values, queue arguments and frame variables by default. Both option builders (`common/reporting/sentry-options.ts`, `apps/web/lib/sentry-options.ts`) are typed against the SDK (`satisfies`), so a renamed option fails the typecheck instead of being ignored silently, as `sendDefaultPii` was on the web.
- **Scheduled jobs reported through the 14-04 lock** (14-04 landed first, so this story wires it): `withCronLock` reports any failure (the job's or the lock's) once, with `source: cron`, the job's key and the run's correlation id, then rethrows; the hold sweep, which swallows its errors, calls `reportCronError` in its catch; a `WeakSet` keeps one report per error. `ReportingModule` hands its `ErrorReporter` to the lock at start-up (`reportCronErrorsTo`); before that, the no-op one.
- **Request id as a tag**, plus `source`, `errorCode` (our constant, never `code`: a `code` field is scrubbed as a possible OAuth code) and `status`.

## Risks

- `@sentry/nestjs` compatibility with `@nestjs/platform-node` (Nest 12): check first with a throwaway boot; fallback `@sentry/node` (see spec Edge Cases).
- `@sentry/nextjs` with Next 16 and `proxy.ts`: check the supported version range before installing.

## Test Plan

- TDD: port bethl's `scrub.spec.ts` and `error-reporter.spec.ts` first (red), add binah cases (+237, `/webhooks/whatsapp`, `/v1/auth/*`).
- Filter spec: 5xx reported once with request id, 4xx never.
- Web Vitest: `sentry-scrub` shares the cases; `global-error.tsx` renders fr/en.
- Build: `pnpm --filter web build` without DSN.
- Browser: Playwright headless, a forced error at 390 and 1440 px.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | no DSN, no call | `apps/api/test/error-reporting.e2e-spec.ts::without SENTRY_DSN: the usual 500 envelope and no call to Sentry`; `apps/api/src/instrument.spec.ts` (the start rule: no DSN, or no production and no named environment, never calls `Sentry.init`); `apps/api/src/common/reporting/error-reporter.spec.ts`; web: `apps/web/__tests__/sentry-scrub.test.ts` (`sentryOptions` null without DSN) |
| 2 | 5xx reported, 4xx not | `apps/api/test/error-reporting.e2e-spec.ts::reports unexpected errors only: one event with the request id; none for a 404 or a 400` |
| 3 | scrubbing | `apps/api/src/common/reporting/scrub.spec.ts` and `apps/web/__tests__/sentry-scrub.test.ts`, both on `ERROR_SCRUB_CASES` (`packages/shared/src/error-scrub.ts`, also `error-scrub.test.ts`) |
| 4 | web build without DSN | `heavy pnpm --filter web build` without DSN, and no Sentry request in the browser (cdt on a production build, outside verify; recorded in tasks.md) |
| 5 | global error page | `apps/web/__tests__/global-error.test.tsx`; browser at 390/1440 px (cdt, outside verify; recorded in tasks.md) |
| — | cron failures (Edge Cases) | `apps/api/src/common/cron-lock-reporting.spec.ts`; `apps/api/src/inventory/stock-hold-sweep-reporting.spec.ts` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
pnpm --filter web build
```

## Rollback

Revert the merge. No migration. Unset the DSN to stop reporting at once.

## Note from the 14-04 review (orchestrator, 2026-12-11)

- 14-04 (`withCronLock`) may land first. Whoever lands second wires `ErrorReporter` for scheduled jobs in TWO places: inside `withCronLock` (apps/api/src/common/cron-lock.ts) and in `StockHoldSweep.run`'s catch, which swallows its errors and returns `{status:'failed'}`.

## Review findings

### Round 1 — FAIL (security / privacy), HEAD 68a1b18

- [x] P1 packages/shared/src/error-scrub.ts:115-127 + apps/web/lib/sentry-options.ts:39 — browser `ui.click` breadcrumbs carry aria-label/name/title/alt values (e.g. « Rappel de {name} fait » in admin/desk.tsx:208, shop names) to Sentry; reproduced with jsdom + htmlTreeAsString — fix: drop `ui.*` breadcrumbs or strip every `[attr=…]` from their message (or breadcrumbsIntegration({ dom: false })); shared ERROR_SCRUB_CASES case run by both scrubbers.
- [x] P2 apps/api/src/common/reporting/error-reporter.ts:39-60 (+ web global-error.tsx:27, onRequestError, window.onerror) — SDK auto-captures (onUncaughtException, onUnhandledRejection, web) keep the raw exception message; text patterns miss « 699  12 34 56 », « user_699123456 », « aicha%40example.cm », full-width digits, `Bearer eyJ…`, `#access_token=` — fix: in scrubEvent/scrubErrorEvent empty exception.values[].value unless the event comes from our reporter (mark it); widen patterns (decode %40, `_` boundary, multiple separators, JWT/Bearer, fragments); fix the « single capture point » claim in instrument.ts:7 / plan.
- [x] P2 apps/api/package.json:10-11 + local .env — a real SENTRY_DSN in local apps/api/.env makes every local start report to the real project — fix: init Sentry only when NODE_ENV=production or SENTRY_ENVIRONMENT is set explicitly (test it); add `## Human to-do` lines naming exact variables: SENTRY_DSN (+ SENTRY_ENVIRONMENT) on Render, NEXT_PUBLIC_SENTRY_DSN at build on Vercel, SENTRY_AUTH_TOKEN/SENTRY_ORG/SENTRY_PROJECT for source maps; the old web SENTRY_DSN name is ignored now.
- [x] P3 scrub.ts:35-54 / error-scrub.ts:42-61 — SECRET_KEYS denylist misses phoneNumber, userEmail, name, address, apiKey, x-api-key, session, jwt, x-hub-signature-256, x-vercel-ip-*, Referer with query — fix: allowlist keys of extra/contexts/tags (or add compound variants).
- [x] P3 traces-sampler.ts:28 — inbound `sentry-trace` parentSampled forces sampling while rate is 0 — fix: min(rate, parent) / ignore parent for public inbound requests.
- [x] P3 scrub.spec.ts:14-17 — parity test only checks values disappear — fix: assert scrubReportText(x) === scrubErrorText(x) over a corpus.
- [x] P3 cron-lock.ts:48 — cronReporter never reset on app close — fix: onModuleDestroy restores the no-op reporter.
- [x] P3 web segment error.tsx boundaries ((reader), (seller)/seller, (admin)/admin) never report client errors — fix: report through the scrubbed client (captureException) in each.

### Round 2 — FAIL (security / privacy), HEAD a5da177 — 1 P1

- [x] P1 apps/api/src/common/reporting/sentry-options.ts:374, apps/web/lib/sentry-options.ts:44 — Sentry 11 forces `traceLifecycle: "stream"`, so `beforeSendTransaction` is ignored: with a traces rate > 0, span names/attributes (INP spans named from aria-label) leave unscrubbed, and the SDK warns at every init — fix: `traceLifecycle: 'static'` on API and web (or a `beforeSendSpan` with the same rules); replace the wiring assertions (sentry-options.spec.ts:18, sentry-scrub.test.ts:47) with a test running a real client + fake transport that proves a name/email in a span never reaches the envelope and no warning is printed; correct plan Decisions and tasks Result.
- [x] P2 packages/shared/src/error-scrub.ts:178-191, apps/api/src/common/reporting/scrub.ts:219-242 — console breadcrumbs keep `message`/`data.arguments`, carrying exception messages that `withoutForeignMessages` drops — fix: for `category === "console"` keep only level and category (or disable console breadcrumbs), shared case in ERROR_SCRUB_CASES.
- [x] P3 error-scrub.ts:171, scrub.ts:213 — `/\[[^\]]*\]/g` leaks the tail of a label containing `]` — fix: cut from the first `[` to the end of each element segment; shared case.
- [x] P3 error-scrub.ts:160, scrub.ts:197 — `event.breadcrumbs` only get scrubValue (scope.addBreadcrumb skips beforeBreadcrumb) — fix: map them through the breadcrumb scrubber inside scrubEvent.
- [x] P3 error-scrub.ts:185, scrub.ts:235 — `http.query`, `http.fragment`, `url.full`, `url.query` keep their values — fix: drop those keys, strip the query of any string value parsing as a URL.
- [x] P3 error-scrub.ts:35-47, scrub.ts:19-31 — `forwarded`, `x-client-ip`, `x-cluster-client-ip`, `fastly-client-ip` not dropped, no IP pattern — fix: add the headers and an IPv4/IPv6 pattern in both copies, shared case.
- [x] P3 tasks.md Result — criterion 4 browser part shown under `next dev` (Sentry off from NODE_ENV alone) — fix: one cdt check on `next build && next start` without NEXT_PUBLIC_SENTRY_DSN, inside one heavy slot.
- [x] P3 tasks.md Human to-do — Sentry data region (EU/US, Cameroon law 2024/017) is an owner decision — fix: add it to the "Create the Sentry organisation" line.

### Round 3 — FAIL (security / privacy), HEAD 9a333e2 — 1 P1

- [x] P1 packages/shared/src/error-scrub.ts:245-253 (`scrubErrorSpan`) + apps/api/src/common/reporting/scrub.ts:314-325 — web-vital span attributes keep element attributes (aria-label, title, alt, name): `browser.web_vital.inp.target` on INP spans, `lcp.element` and `cls.source.N` on the pageload root span (op `pageload`, so the `ui.*` description rule never applies); e.g. « Rappel de {name} fait », shop names in admin/desk.tsx:156 — fix: run `withoutElementAttributes` on every string in span data (and breadcrumb data) that is shaped like a selector (`/\[[a-z-]+="/`), whatever the key or op; shared cases for `browser.web_vital.inp.target`, `lcp.element`, `cls.source.1`; extend the real-client test with a pageload transaction carrying `lcp.element` and assert the name never reaches the envelope
- [x] P3 error-scrub.ts:136 — frame `filename`/`abs_path` built from the page URL (onerror, inline scripts) keep non-secret query values (`/fr/search?q=Aicha+Ndongo`) — fix: `withoutQuery` on frame filename and abs_path, and on the event's `transaction`
- [x] P3 both scrubbers — free-text `password=hunter2`, `{"password":"hunter2"}`, `Basic …`, `sk_<mode>_…` survive — fix: a `(password|passwd|token|secret|api[_-]?key|authorization)["']?\s*[:=]\s*\S+` pattern and a `Basic` auth pattern, in both copies, with shared cases
- [x] P3 tasks.md `## Human to-do` — no server-side defence in depth — fix: add to the « Create the Sentry organisation » line: turn on « Prevent Storing of IP Addresses » and the server-side Data Scrubber / Advanced Data Scrubbing on binah-api and binah-web
- [x] P3 plan.md Decisions — record the static trace lifecycle as a Sentry 12 upgrade blocker (span scrubber must move to the streamed `beforeSendSpan`), and that source-map upload to the EU org is checked on the first CI upload (no `sentryUrl` set)

### Round 4 — PASS (tests / spec), HEAD dffe4e7 — 0 P1, 1 P2, 7 P3: fix and close, no new reviewer

- [x] P2 packages/shared/src/error-scrub.ts `scrubErrorEvent` / `withoutForeignMessages` (~233) + apps/api/src/common/reporting/scrub.ts `scrubEvent` — `event.message` (and `logentry.params`) keep the raw text of a non-Error throw caught by the SDK (`eventFromString`), and the browser `sentry.event` breadcrumb carries it onwards — fix: when the event is not from our reporter, `message` → `[redacted]` and drop `logentry.params`, in both copies; non-reported `sentry.event` breadcrumbs keep only category and level; shared case `stringThrowEvent` on both scrubbers — fixed: non-reported events get `message` → `[redacted]` and `logentry` → `{ message: [redacted] }` (params dropped); `sentry.event` breadcrumbs keep only category and level, like console ones (a breadcrumb cannot tell whose event it copied, so all of them); shared case `stringThrowEvent`, run on both scrubbers
- [x] P3 `KEY_VALUE_SECRET` (error-scrub.ts:34, scrub.ts:20) — `Authorization: Token abc123`, `authorization: ApiKey k123`, `password: "hunter 2"`, `secret_key=abc`, `password_hash=abc`, `tokenValue=abc`, `Cookie: access=s; refresh=r`, `session=abcdef` leak — fix: key words with a `[\w-]*` suffix incl. cookie and session, whole quoted values, authorization/cookie redacted to end of line; shared cases — fixed: key words take a `[\w-]*` suffix and include `cookie` and `session`, a quoted value goes whole, a new `CREDENTIAL_LINE` redacts an `Authorization:`/`Cookie:` line to its end; all eight strings are `looseText` cases (both scrubbers, and the parity corpus)
- [x] P3 apps/web/__tests__/global-error.test.tsx:17-33 — fr case never checks `lang="fr"`, en case never checks the report — fix: both assertions — fixed: fr case checks `lang="fr"` and one report; en case checks the report
- [x] P3 instrument.ts untested — fix: unit test importing it with no `SENTRY_DSN` (and with a DSN but no environment) asserting `Sentry.getClient()` is undefined; error-reporting.e2e-spec.ts:82 assertion noted as non-proving or replaced — fixed: `apps/api/src/instrument.spec.ts` (no DSN; DSN without production nor environment: `init` never called and no client; DSN + named environment: `init` called once with the static lifecycle, the positive control); the e2e line now also asserts `Sentry.getClient()` is undefined, with a comment
- [x] P3 spec.md drift — web env names are `NEXT_PUBLIC_SENTRY_ENVIRONMENT` / `NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE`; « production or named environment » start rule; `before-send-transaction.ts` port dropped by Decisions — fix: align the spec text (or point to Decisions) — fixed: Requirements name the web `NEXT_PUBLIC_*` variables, the start rule and `instrument.ts`, and say the `before-send-transaction.ts` port was dropped (Decisions)
- [x] P3 tasks.md — no round-3 entry nor its verify — fix: record rounds 3 and 4 and their verify — fixed: `## Result` records rounds 3 and 4 and their verify
- [x] P3 `SELECTOR_SHAPED` → `/\[[A-Za-z-]+=/` (unquoted), `URL_LIKE` relative URLs without leading `/`, `withoutQuery` on `tags.transaction` — fix in both copies, shared cases — fixed in both copies: `SELECTOR_SHAPED` matches unquoted `[attr=`, `URL_LIKE` takes a relative path with a query or fragment, the allowlisted `transaction` tag loses its query; shared cases `looseData`, `transactionTag`
- [x] P3 span scrubbing fails open (SDK sends the span unmodified if `beforeSendSpan` throws) — fix: try/catch returning a fully redacted span, both copies, test — fixed in both copies: `scrubSpan`/`scrubErrorSpan` catch any error and return a span with only its ids, op and timing, `description: [redacted]` and empty data; test with an attribute whose getter throws
