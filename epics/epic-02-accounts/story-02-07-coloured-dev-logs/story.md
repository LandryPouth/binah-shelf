# Story 02-07 — Des logs en couleur en développement

Asked by the human on 28/11/2026: « mets les couleurs pour les logs de nest ». It reverses the epic 01 decision « JSON in every environment » for development only.

## Status

planned

## Context

- `apps/api/src/common/logging/app-logger.ts`: one JSON line per log, redacted, with the request id. It is the only logger (`app.useLogger`).
- Execution mode: `QUICK`.
- Avoid: weakening the redaction, or changing the production format (JSON, queried later).

## Acceptance Criteria

- [ ] Given `NODE_ENV=development` (or `LOG_FORMAT=pretty`), when the API logs, then each line reads like Nest's own logger, in colour:
  - the time, the level coloured (log green, warn yellow, error red, debug magenta, verbose cyan), the `[Context]` in yellow, the message, then the request id and the extra fields dimmed on the same line;
  - colours are off when the output is not a TTY or `NO_COLOR` is set.
- [ ] Given `NODE_ENV=production` (or `LOG_FORMAT=json`), when the API logs, then the output is the same JSON lines as today, byte for byte.
- [ ] Given personal data passed to the logger (email, phone, password), when a line is written in either format, then it is redacted exactly as in JSON mode.
- [ ] Given an error with a stack in development, when it is logged, then the stack is printed under the line, indented. In production the existing reduced error record is unchanged.

## Notes

Reuse `redact` and the existing record. Only the final formatting differs: `formatPretty(record)` next to `JSON.stringify(record)`. Nest's `ConsoleLogger` colours (via `@nestjs/common` `clc` or a tiny local helper) are the reference for the look. Update the epic 01 decision line in `story-01-05-api-conventions/plan.md` with a pointer here.

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Result
