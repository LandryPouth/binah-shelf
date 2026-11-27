# Plan — Story 01-05

## Implementation Context

Likely files: `apps/api/src/main.ts`, `apps/api/src/common/{filters,logging,request-id,throttler}/`, `apps/api/src/health/`, `scripts/api-check.mjs`, root `package.json` (`api:check` in `lint`), `apps/api/test/conventions.e2e-spec.ts`.

Sources: `~/dev/saas/bethl/apps/api/src/common/{filters,logging,throttler}`, `bethl/apps/api/src/health`, `bethl/docs/openapi-workflow.md`.

Execution mode: `STANDARD`. Scout pre-step: `no`.

Avoid: `catalog` behaviour beyond adding a DTO for the validation test.

## Decisions

- Reuse BeThl's logging and filters, adapted to the error body above; record any deviation.
- Written fresh rather than adapted: the reference filter and logger carry sockets, Sentry
  and Express types this API does not have. Kept their ideas: one global `LoggerService`
  behind `app.useLogger()` so every `new Logger(Ctx)` is structured, a request context in
  `AsyncLocalStorage`, a catch-all filter that never leaks internals.
- Logs are JSON in every environment (no pretty mode): one format to test and to query.
- Error messages: only `ApiError` (code + French message raised on purpose) keeps its
  message; any other `HttpException` gets the French default of its status, so an English
  or internal message (`Book not found`, Terminus' failing-check details) never reaches a
  user. The 01-01 e2e assertion on `body.message` moved to `body.error` accordingly.
- Validation: class-validator + class-transformer (as the reference), `whitelist`,
  `forbidNonWhitelisted`, `transform`. `details` lists `{ field, rules }` — the rule
  names, never the value sent (it may be personal data).
- Request id: the caller's `x-request-id` is kept only if it matches
  `[A-Za-z0-9._:-]{1,128}`, otherwise a UUID — a forged id cannot inject log lines. The
  header is exposed through CORS for the web app.
- Personal data in logs: redacted by key — any key ending in email, phone, address,
  name, password, secret, token, apikey, authorization, cookie, otp, pin, numero, nom,
  adresse; any key starting with numero, telephone, adresse, motdepasse; `prenom`,
  `quartier`, `ville`; and a key ending in `code` unless its value is a code constant
  (`INTERNAL`, `P2002`) — (review round 1 found `buyerName`, `x-api-key`, `adresse`,
  a delivery `code` in clear) and scrubbed from
  free text (emails, 9+-digit phone numbers, `user:password@` in URLs — the last one found
  by the e2e test when a crash message carried a connection string). The access line logs
  the path without the query string and never the body. A free-text postal address is
  only caught by its key.
- An unhandled (non-HTTP) error is logged by type, library code (`errorCode`) and stack
  frames only: a library message can print user data (Prisma prints the query values).
- Routes outside `/v1` answer 404 in the API error shape (a middleware before the
  router), not the HTTP server's HTML page.
- Health: `@nestjs/terminus` `PrismaHealthIndicator.pingCheck` (1.5 s timeout), throttling
  skipped on it. A failing check answers 503 in the API error shape, without Terminus'
  details (they would carry the database host).
- `api:check`: an in-repo differ (`scripts/openapi-breaking.mjs`) instead of oasdiff (a Go
  binary absent from CI and dev machines; `openapi-diff` on npm is unmaintained). It
  compares the freshly exported spec with the committed `apps/api/openapi.json` from the
  clients' side: removed operation / success status / response field, changed type,
  response field turned optional or nullable, new required request field or parameter,
  removed request field. Any other difference fails as "stale, regenerate"; the client
  types are regenerated from the committed spec and compared to the committed
  `schema.ts`. It runs inside `pnpm run lint`. An intended break is committed with the
  regenerated files, which makes it visible in the diff; there is no comparison against
  the base branch (pre-launch, the web app ships with the API): the gate catches a
  forgotten regeneration, and a break committed with its regenerated spec shows in the
  `openapi.json` diff that review reads. Not covered by the differ (review by hand):
  oneOf/anyOf reshaping, tightened formats and length/range constraints.
- Throttler: 120 requests / minute / client (`THROTTLE_LIMIT` overrides), global guard.
  Behind the host's proxy every client shares the proxy IP until trust-proxy is set —
  deploy epic.
- The export (`OPENAPI_OUT`) can write elsewhere than `apps/api/openapi.json`, for
  `api:check`.

## Test Plan

Supertest e2e on the real test database for each criterion; health down simulated with a bad datasource in a dedicated test module.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | 400 shape on an unknown field | `apps/api/test/conventions.e2e-spec.ts::unknown field is rejected: 400 VALIDATION_FAILED naming the field` |
| 2 | request id in every error | `apps/api/test/conventions.e2e-spec.ts::error carries request id: the body request id equals the x-request-id header, for every kind of error`; `apps/api/test/conventions.e2e-spec.ts::a route outside /v1 answers 404 in the API error shape` |
| 3 | JSON logs with the request id | `apps/api/src/common/logging/app-logger.spec.ts::logs are json with request id: one JSON object per line carrying the current request id`; `apps/api/test/conventions.e2e-spec.ts::request log line: JSON carrying the request id of the response` |
| 4 | no email in the logs | the guarantee is the redactor: `apps/api/src/common/logging/app-logger.spec.ts::redacts email phone address: personal data never reaches the output`; request data really reaching a log line: `apps/api/test/conventions.e2e-spec.ts::an email percent-encoded in the path is scrubbed from the access line`; `apps/api/test/conventions.e2e-spec.ts::a crash message carrying personal data is not logged; its type and code are`; the body is never logged at all: `apps/api/test/conventions.e2e-spec.ts::email in a request body never appears in the log output` |
| 5 | `api:check` names a breaking change | `scripts/api-check.test.mjs::pnpm run api:check fails naming the breaking change when a response field is removed`; `scripts/api-check.test.mjs::detects removed field: a property removed from a response DTO is breaking and named` |
| 6 | health 503 when the database is down | `apps/api/test/health.e2e-spec.ts::503 when db down: the database is unreachable (a closed port, the shared container is never stopped)` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the branch; no data.

## Review findings

### Round 1 — FAIL (adversarial, 1 P1)

- [x] P1 `apps/api/src/common/logging/redact.ts:10,62-68` + `all-exceptions.filter.ts:32-33` — PII/secrets pass in clear: `buyerName`, `shopName`, `adresse`, `nom`, `prenom`, `quartier`, `newPassword`, `clientSecret`, `apiKey`, `x-api-key`, `jwt`, `sessionToken`, `proxy-authorization`, `otp`, `code`; a non-HTTP 5xx logs the raw message/stack (Prisma "Invalid `prisma.user.create()` invocation: { data: { name, address } }") — fix: suffix rule for `name`, `password`, `secret`, `token`, `apikey`, `authorization`, `cookie`, `code`, `otp`, `pin`; French keys `nom`, `prenom`, `adresse`, `quartier`, `ville`, `telephone`, `numero`; for non-HttpException 5xx log the error name and code (e.g. Prisma `code`), never the raw message; a test per case.
- [x] P2 any non-`/v1` route returns Nest's HTML 404 — fix: final 404 handler with the error envelope + e2e (`GET /nope`).
- [x] P2 `request-id.middleware.ts:39` — access log path read after router rewrite (`/health` instead of `/v1/health`) — fix: capture `originalUrl` on entry.
- [x] P2 percent-encoded email in the path not scrubbed — fix: `decodeURIComponent` (try/catch) before `scrubText`.
- [x] P2 `redact.ts:37,89` — `TRUSTED_KEYS` at depth 0 skip redaction of nested content; metadata can overwrite `level`/`time`/`requestId` (`app-logger.ts:91-92`) — fix: trust primitives only, write reserved fields after the spread.
- [x] P2 `app-logger.ts:85` — array message bypasses `redact` — fix: route through `redact`.
- [x] P2 `scripts/openapi-breaking.mjs` — misses: query param enum narrowed, response enum widened, request body JSON→multipart, request body optional→required, oneOf/anyOf→concrete, tightened format/maxLength — fix the cheap ones with tests; record in Decisions that the gate compares to the committed spec (or compare to `origin/develop:apps/api/openapi.json` when available). — done: query enum narrowed, response enum widened, JSON body dropped, body optional→required (tested); oneOf/anyOf and tightened constraints left to review, written in Decisions.
- [x] P2 `scripts/api-check.mjs:25` — temp dirs never removed — fix: remove in `finally`.
- [x] P2 `api-error.ts:126` — unknown statuses get code `BAD_REQUEST` — fix: generic code derived from status.
- [x] P2 traceability AC4 — e2e "email absent" never exercises `redact` on request data — fix: say so in the row (real guarantee is `app-logger.spec.ts`) or add a case that logs request-derived data.
- [x] P2 `books.controller.ts` — 404 loses its message — fix: `ApiError(404, 'BOOK_NOT_FOUND', 'Ce livre est introuvable.')`.
- [x] P2 untyped nested objects bypass `forbidNonWhitelisted` — fix: document the DTO convention (`@ValidateNested` + `@Type`) in docs/architecture.md or conventions.
- [~] P2 (out of scope, check) `turbo.json` env — make sure `THROTTLE_LIMIT` (and anything else the e2e read) is declared like `DATABASE_URL`; 01-01 adds `env` on `test` — keep both when merging. — not needed: no test reads `THROTTLE_LIMIT` (only load scripts), and 01-01 declares `DATABASE_URL`/`TEST_DATABASE_URL` on `test`; keep its `env` when the branches meet.
