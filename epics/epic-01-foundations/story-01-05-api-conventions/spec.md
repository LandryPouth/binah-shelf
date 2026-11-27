# Story 01-05 — Conventions de l'API

## User Value

Every endpoint the next epics add behaves the same way — versioned, validated,
documented, with one error shape and traceable logs — and a breaking API change is
caught before the web app breaks.

## Requirements

- Global `/v1` prefix; `ValidationPipe` (whitelist, forbidNonWhitelisted, transform) with DTOs (class-validator, as BeThl).
- One error body `{ error: { code, message, details?, requestId } }` from a global exception filter; French user-safe messages, no stack traces outside development.
- Request id (header `x-request-id`, generated if absent) in every log line and error body.
- Structured JSON logs (pino or Nest logger as in BeThl `common/logging`), no personal data (email, phone, address) in logs.
- `GET /v1/health` (DB ping).
- OpenAPI regenerated on build; `pnpm run api:check` fails on a breaking change against the committed `apps/api/openapi.json` (oasdiff or equivalent) and when the committed client types are stale.
- Rate limiting on `/v1` (Nest throttler, BeThl settings).

## Acceptance Criteria

- [ ] Given a request with an unknown body field to a DTO-validated route, when sent, then the API answers 400 with `error.code = "VALIDATION_FAILED"` and the field in `details`.
- [ ] Given any error, when returned, then the body has `error.requestId` equal to the response `x-request-id` header.
- [ ] Given a log line written during a request, when inspected, then it is JSON and carries the request id.
- [ ] Given a user email in a request body, when the request is logged, then the email does not appear in the log output.
- [ ] Given a removed field in a response DTO, when `pnpm run api:check` runs, then it fails naming the breaking change.
- [ ] Given the database is down, when `GET /v1/health` is called, then it answers 503.

## Edge Cases

- Unhandled exception → 500 with code `INTERNAL` and the request id, no stack in production.

## UX

No board.

## Out of Scope

Auth guards (epic 02), Sentry DSN wiring (deploy epic; Human to-do).
