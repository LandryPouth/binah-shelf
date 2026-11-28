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
  Superseded for development only by `epics/epic-02-accounts/story-02-07-coloured-dev-logs`:
  `NODE_ENV=development` or `LOG_FORMAT=pretty` prints Nest-like coloured lines from the
  same redacted record; production stays JSON, byte for byte.
- Error messages: only `ApiError` (code + French message raised on purpose) keeps its
  message; any other `HttpException` gets the French default of its status, so an English
  or internal message (`Book not found`, Terminus' failing-check details) never reaches a
  user. The 01-01 e2e assertion on `body.message` moved to `body.error` accordingly.
- Validation: class-validator + class-transformer (as the reference), `whitelist`,
  `forbidNonWhitelisted`, `transform`. `details` lists `{ field, rules }` — the rule
  names, never the value sent (it may be personal data).
- Request id: the caller's `x-request-id` is kept only if it matches
  `[A-Za-z0-9._:-]{1,128}` and is not all digits (it would read as a phone), otherwise
  a UUID — a forged id cannot inject log lines. The
  header is exposed through CORS for the web app.
- Personal data in logs (round 2, replaces the round-1 denylist): structured fields are
  an **allowlist** — `SAFE_KEYS` in `redact.ts` (logger and request fields, error code
  constants, catalogue slugs and numbers); every other key's value is `[redacted]`
  whatever its name, nested objects included. Two review rounds of sensitive-key lists
  each missed a dozen keys (plurals, compounds, synonyms, numeric phones): a denylist
  cannot be finished, an allowlist fails closed. Free text (message, path, stack) is still
  scrubbed: emails, 9+-digit phones (an ISBN-13 is kept), `scheme://user:pass@` up to the
  last `@`, secrets in a query string, zero-width characters first. A name in free text
  cannot be caught: code never interpolates user data into a message. The logging context
  must be an identifier, else it is redacted. The access line logs the path (decoded up
  to three times) without the query string, never the body. Over-redaction is accepted
  (`shopName` is redacted until someone allowlists it deliberately).
- Every `Error` the logger receives that is not an `HttpException` — through the filter
  or a direct `logger.error(err)` — is reduced to its type, library code (`errorCode`,
  a constant) and V8 frames (`at fn (file:line:col)`; message lines never kept, even one
  that looks like a frame). The logger never throws: BigInt is written as a string, an
  unserialisable value gives a minimal line.
- Routes outside `/v1` answer 404 in the API error shape (a middleware before the
  router), not the HTTP server's HTML page. A future root route (Swagger UI, a payment
  callback) is added to `ROOT_ROUTES` in `app.setup.ts`.
- Health: `@nestjs/terminus` `PrismaHealthIndicator.pingCheck` (1.5 s timeout), throttling
  skipped on it. A failing check answers 503 in the API error shape, without Terminus'
  details (they would carry the database host).
- `api:check`: an in-repo differ (`scripts/openapi-breaking.mjs`). Round 2 looked for an
  established one usable without a global install: oasdiff is a Go binary (not on npm:
  `oasdiff` there is a reserved placeholder), so it would need a download step in CI and
  on every dev machine; `openapi-diff` (npm, last release 2025-08) was tried on the
  round-2 cases and missed an added `security` and rejected a valid spec. Kept in-repo,
  covered by tests. It compares the freshly exported spec with the committed
  `apps/api/openapi.json` from the clients' side: removed operation or success status,
  removed response field (success and error responses — the web reads `error.code`),
  changed type, response field turned optional or nullable, response enum widened, new
  required request field or parameter, removed request field, request enum narrowed, JSON
  body dropped, body turned required, new `security` on an operation (own or global).
  It follows `$ref` and an `allOf` of one ref plus annotations, and deduplicates by the
  pair of schemas compared, never by name. It is not exhaustive (oneOf/anyOf reshaping,
  tightened formats and length/range constraints, security scheme changes): any other
  difference fails as "stale — not classified as breaking, review the diff", never as
  "non-breaking". The client types are regenerated from the committed spec and compared
  to the committed `schema.ts`. It runs inside `pnpm run lint`. An intended break is
  committed with the regenerated files, which makes it visible in the `openapi.json`
  diff that review reads; there is no comparison against the base branch (pre-launch,
  the web app ships with the API).
- "OpenAPI regenerated on build": not literal — `build` does not export the contract;
  `api:check` (in lint, so in CI) rebuilds, exports and compares, and fails when the
  committed spec is stale. `pnpm run generate:api` regenerates both files.
- Throttler: 120 requests / minute / client (`THROTTLE_LIMIT` overrides), global guard.
  Behind the host's proxy every client shares the proxy IP until trust-proxy is set —
  deploy epic.
- The export (`OPENAPI_OUT`) can write elsewhere than `apps/api/openapi.json`, for
  `api:check`.

- 2026-11-27, review round 3 (P2-6, limit, no code): `api:check` names some real
  breaking changes badly (an `allOf` of two refs losing a field, `additionalProperties`
  changing type, `bearer|cookie → cookie`, an added security scope); it never calls
  them non-breaking, since strict equality still fails as "stale". Once
  `generate:api` is committed, any break passes: there is no comparison with the
  base branch. The 200 of `/v1/health` has no schema, so its shape is not under
  contract. Revisit when a client depends on the contract (epic 02+).
- 2026-11-27, review round 3: the access line still logs the scrubbed raw path, not
  the route template (the `platform-node` adapter's matched route is not exposed to
  the middleware); a path segment holding nine digits or more is replaced whole,
  except an ISBN-13 or a UUID.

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

### Round 2 — FAIL (fresh adversarial reviewer, 2 P1)

Orchestrator decision: two rounds of key-name denylists still leak (plurals, compounds, synonyms, numbers). Stop patching the denylist: **invert it**. Structured log fields are an allowlist of known-safe keys (requestId, method, path, status, durationMs, context, errorType, errorCode, level, time, msg, plus a short documented list); every other key's value becomes `[redacted]` whatever its name; free text (`msg`, path) still goes through `scrubText`. Same for `api:check`: prefer an established differ (oasdiff — check if it can run without a global install, e.g. an npm package or a pinned binary download in CI; record the choice); if not available, fix the listed cases and stop claiming "without breaking clients".

- [x] P1 `apps/api/src/common/logging/redact.ts:28-51,88-95` — suffix matching leaks `secretKey`, `STRIPE_SECRET_KEY`, `privateKey`, `passwordHash`, `session`, `sid`, `mdp`, `pwd`, `credentials`, `signature`, `accessKey`, `addresses`, `names`, `nom_complet`, `prenoms`, `rue`, `lieuDeLivraison`, `city`, `neighborhood`, `district`, `location`, `landmark`, `buyer`, `recipient`, `customer:{first,last}`, `lat`/`lng`, `deliveryCodes`, `codes`, and numeric phones (`whatsapp: 677123456`) — fix: allowlist of safe keys (above), numbers ≥ 9 digits scrubbed in free text, one test per listed case (table-driven).
- [x] P1 `scripts/openapi-breaking.mjs:72-84,98-101` — false "non-breaking": shared component (`seen` keyed by name), `allOf` with one `$ref` + annotations, 4xx/5xx responses ignored (removing `ApiErrorDto.code`), new `security` on an operation — fix: oasdiff if feasible; otherwise key `seen` by (old,new) pair, resolve single-ref `allOf`, compare error responses, flag added `security`, tests; and the "stale" message must not claim the change is non-breaking.
- [x] P2 `app-logger.ts:73-80`, `redact.ts:112-113` — `logger.error(err)` writes raw `message`/`stack` — fix: the logger itself reduces any non-HttpException `Error` to type + code + V8 frames (`at X (file:line:col)` only).
- [x] P2 BigInt makes the logger throw (inside `res.on('finish')`) — fix: replacer; the logger never throws.
- [x] P2 over-redaction: ISBN-13 / order numbers in path become `[phone]`; `bookName`, `shopName`, `fileName`, `hostname` redacted; `Date`/`Map` become `{}` — fix: with the allowlist, path ids are not phones (scrub phone patterns only where formatted like phones, or keep ISBN/digits in paths); `Date` → ISO.
- [x] P2 trusted primitive values unscrubbed (`status:'Jean 677…'`), string context unscrubbed, numeric caller `x-request-id` accepted — fix: scrub trusted strings except requestId; reject an all-digit caller id.
- [x] P2 path: double-encoded `%2540`, zero-width chars — fix: decode up to twice, strip zero-width before scrubbing.
- [x] P2 URL credentials with `/` or `@` in the password, `?password=`, `mysql://` — fix: generic `scheme://user:pass@` scrub to the last `@` before host, query `password|token|secret=` scrub.
- [x] P2 "OpenAPI regenerated on build" not literal — fix: record in Decisions that `api:check` (in lint) rebuilds and compares.
- [x] P2 `app.setup.ts:19-31` outside-prefix 404 will block future root routes (Swagger, payment callbacks) — fix: explicit allowlist constant, documented in docs/architecture.md.

### Round 3 — PASS (fresh adversarial reviewer, 7 P2)

1. P2 — a phone glued to a letter, dash or `_` in a path segment escaped scrubbing
   (`tel-699112233`, `699_112_233`). Fixed: `scrubPath` replaces any segment with ≥ 9
   digits that is not an ISBN-13 or a UUID.
2. P2 — a message line shaped like a real frame (`at Jean Dupont (Douala:1:2)`) was
   kept in the stack. Fixed: `messageLines` skips the message's lines before filtering.
3. P2 — `errorType` came from `error.name` unchecked. Fixed: `errorTypeOf` keeps only a
   type identifier, else `[redacted]` (also for `msg`).
4. P2 — `context` passed as a metadata field skipped the identifier rule. Fixed: it is
   read as the context and follows the same rule.
5. P2 — the fallback line lost `requestId`, `msg` and `context`. Fixed:
   `fallbackRecord` keeps them, with `fieldsDropped: true`.
6. P2 — `api:check` misnames some breaking changes; no base-branch comparison. Recorded
   as a limit in Decisions, no code.
7. P2 — the Date → ISO and BigInt fixes were held by no test. Fixed: the dead Date
   branch of allowlisted keys and the redundant BigInt replacer are removed; Date
   alone or in a list is tested; BigInt stays tested through `count`.

Each fix has a test in `app-logger.spec.ts` (`review round 3`) that fails on the
previous code (5 of 6 checked by reverting the sources; the Date test covers existing
behaviour). Out of scale: a caller `x-request-id` such as `237-699-112-233` is kept,
negligible (the caller's own data).
