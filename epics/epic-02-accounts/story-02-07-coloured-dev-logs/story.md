# Story 02-07 — Des logs en couleur en développement

Asked by the human on 28/11/2026: « mets les couleurs pour les logs de nest ». It reverses the epic 01 decision « JSON in every environment » for development only.

## Status: done

## Context

- `apps/api/src/common/logging/app-logger.ts`: one JSON line per log, redacted, with the request id. It is the only logger (`app.useLogger`).
- Execution mode: `QUICK`.
- Avoid: weakening the redaction, or changing the production format (JSON, queried later).

## Acceptance Criteria

- [x] Given `NODE_ENV=development` (or `LOG_FORMAT=pretty`), when the API logs, then each line reads like Nest's own logger, in colour:
  - the time, the level coloured (log green, warn yellow, error red, debug magenta, verbose cyan), the `[Context]` in yellow, the message, then the request id and the extra fields dimmed on the same line;
  - colours are off when the output is not a TTY or `NO_COLOR` is set.
- [x] Given `NODE_ENV=production` (or `LOG_FORMAT=json`), when the API logs, then the output is the same JSON lines as today, byte for byte.
- [x] Given personal data passed to the logger (email, phone, password), when a line is written in either format, then it is redacted exactly as in JSON mode.
- [x] Given an error with a stack in development, when it is logged, then the stack is printed under the line, indented. In production the existing reduced error record is unchanged.

## Notes

Reuse `redact` and the existing record. Only the final formatting differs: `formatPretty(record)` next to `JSON.stringify(record)`. Nest's `ConsoleLogger` colours (via `@nestjs/common` `clc` or a tiny local helper) are the reference for the look. Update the epic 01 decision line in `story-01-05-api-conventions/plan.md` with a pointer here.

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Result

- New `apps/api/src/common/logging/pretty-format.ts`: `resolveLogFormat` (`LOG_FORMAT=json|pretty` wins, else `NODE_ENV=development` is pretty, everything else JSON), `resolveColour` (TTY and no `NO_COLOR`), `formatPretty(record, colour)` — `HH:MM:SS.mmm`, level padded and coloured with Nest's palette (log green, warn yellow, error red, fatal bold red, debug magenta, verbose cyan), `[Context]` yellow, message, then `requestId=… key=value` dimmed; the stack, already reduced to frames, printed under the line indented 4 spaces. Local ANSI helper rather than Nest's `clc`, which reads `NO_COLOR` once at import and cannot be tested per call.
- `app-logger.ts`: the constructor takes optional `{ format, colour }` (defaults from the env); `write` serialises the same record (and the same fallback record) through `formatPretty` or `JSON.stringify`. The record, redaction and reduced error record are untouched; the JSON path is the previous `JSON.stringify(record)`.
- `pretty-format.spec.ts` (17 tests): format selection, colours per level, no escape code with colours off, indented stack, JSON byte-for-byte line with a fixed clock, default JSON under test, same redaction in pretty mode (email, phone, password, address), error message never printed, cycle fallback still writes a line.
- Epic 01 decision line in `story-01-05-api-conventions/plan.md` points here.
- Validation: `pnpm run typecheck`, `pnpm run lint` (0 warnings), `pnpm run test` green. The worktree has no `apps/api/.env`, so the e2e suites ran with `TEST_DATABASE_URL` set to the committed `.env.example` URL (local compose Postgres, `binah_test`).
- `ai-flow verify`: **Harness verify passed (4 command(s)).** `Coverage: evidence — 1 test file(s) strengthened alongside 2 behavior file(s)` (a test file moved; no coverage report, so nothing measured).
- Risk: a dev `.env` with `LOG_FORMAT=pretty` on a production host would print text; production should leave `LOG_FORMAT` unset or `json`.
