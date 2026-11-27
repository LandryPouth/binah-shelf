# Tasks — Story 01-05

## Status

in-progress

## Pre-Implementation

- [x] Read `RULES.md`, this story's `spec.md` and `plan.md`, and the boards named in `## UX`

## Implementation

- [x] `/v1`, validation pipe, error filter, request id
- [x] Structured logs with redaction
- [x] Health endpoint
- [x] `api:check` (breaking diff + stale client)
- [x] Throttler

## Validation

- [x] Commands of `plan.md` green
- [~] Rendered at 390 px and 1440 px with `cdt` — n/a: no screen in this story (`## UX`: no board); the API was checked with curl instead

## Human to-do

- [ ] (before: deploy) Create the Sentry projects (web and api) and hand over their DSNs, so the deploy epic can wire error reporting (out of scope here per `spec.md`).

## Result

- Added the API conventions every later endpoint inherits: `/v1`, class-validator DTOs
  refusing unknown fields, one error body `{ error: { code, message, details?, requestId } }`
  with French messages, `x-request-id` (kept or generated, echoed, exposed via CORS),
  JSON logs through one `AppLogger` with the request id and personal data / URL
  credentials removed, one access line per request (no body, no query string),
  `GET /v1/health` (Terminus Prisma ping, 503 when down), throttling 120/min.
- `pnpm run api:check` (inside `pnpm run lint`): fails naming each breaking change
  against the committed `apps/api/openapi.json`, fails when that file or the client
  types are stale. OpenAPI and client regenerated (`ApiErrorDto`, `/v1/health`);
  `@binah/openapi-client` exports `ApiErrorBody`.
- Tests: unit (`app-logger.spec.ts`, `api-error.spec.ts`), e2e on the story's own test
  database (`conventions.e2e-spec.ts` with a test-only probe controller,
  `health.e2e-spec.ts` with an unreachable database on a closed port — the shared
  container is never stopped), `scripts/api-check.test.mjs` (11 cases, CLI included).
- Checked by hand: the built server on :8105 answers `/v1/health` 200 with
  `x-request-id`, unknown routes in the error shape, and writes JSON lines.
- Touched outside the story's folders, minimally: the 01-01 e2e 404 assertion (new error
  shape), `books.controller.ts` 404 documented with `ApiErrorDto`, `export.ts`
  (`OPENAPI_OUT`).
- Follow-ups: trust-proxy for throttling behind the host (deploy epic); Sentry wiring
  (Human to-do above).

### Rollback Notes

Revert the branch; no data or migration.
