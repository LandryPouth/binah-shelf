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
- Personal data in logs: redacted by key (email, phone, address, names, tokens, payout
  number, delivery code…, and any key ending in email/phone/address) and scrubbed from
  free text (emails, 9+-digit phone numbers, `user:password@` in URLs — the last one found
  by the e2e test when a crash message carried a connection string). The access line logs
  the path without the query string and never the body. A free-text postal address is
  only caught by its key.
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
  the base branch (pre-launch, the web app ships with the API).
- Throttler: 120 requests / minute / client (`THROTTLE_LIMIT` overrides), global guard.
  Behind the host's proxy every client shares the proxy IP until trust-proxy is set —
  deploy epic.
- The export (`OPENAPI_OUT`) can write elsewhere than `apps/api/openapi.json`, for
  `api:check`.

## Test Plan

Supertest e2e on the real test database for each criterion; health down simulated with a bad datasource in a dedicated test module.

## Acceptance Traceability

- 400 shape — `apps/api/test/conventions.e2e-spec.ts::unknown field is rejected: 400 VALIDATION_FAILED naming the field`
- request id — `apps/api/test/conventions.e2e-spec.ts::error carries request id: the body request id equals the x-request-id header, for every kind of error`
- JSON logs — `apps/api/src/common/logging/app-logger.spec.ts::logs are json with request id: one JSON object per line carrying the current request id`, and `apps/api/test/conventions.e2e-spec.ts::request log line: JSON carrying the request id of the response`
- no PII — `apps/api/test/conventions.e2e-spec.ts::email in a request body never appears in the log output`, and `apps/api/src/common/logging/app-logger.spec.ts::redacts email phone address: personal data never reaches the output`
- breaking change — `scripts/api-check.test.mjs::pnpm run api:check fails naming the breaking change when a response field is removed`, and `scripts/api-check.test.mjs::detects removed field: a property removed from a response DTO is breaking and named`
- health 503 — `apps/api/test/health.e2e-spec.ts::503 when db down: the database is unreachable (a closed port, the shared container is never stopped)`

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the branch; no data.
