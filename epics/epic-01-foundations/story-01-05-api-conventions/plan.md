# Plan — Story 01-05

## Implementation Context

Likely files: `apps/api/src/main.ts`, `apps/api/src/common/{filters,logging,request-id,throttler}/`, `apps/api/src/health/`, `scripts/api-check.mjs`, root `package.json` (`api:check` in `lint`), `apps/api/test/conventions.e2e-spec.ts`.

Sources: `~/dev/saas/bethl/apps/api/src/common/{filters,logging,throttler}`, `bethl/apps/api/src/health`, `bethl/docs/openapi-workflow.md`.

Execution mode: `STANDARD`. Scout pre-step: `no`.

Avoid: `catalog` behaviour beyond adding a DTO for the validation test.

## Decisions

- Reuse BeThl's logging and filters, adapted to the error body above; record any deviation.

## Test Plan

Supertest e2e on the real test database for each criterion; health down simulated with a bad datasource in a dedicated test module.

## Acceptance Traceability

| Criterion | Proof |
| --- | --- |
| 400 shape | `conventions.e2e-spec.ts::unknown field is rejected` |
| request id | `conventions.e2e-spec.ts::error carries request id` |
| JSON logs | `logging.spec.ts::logs are json with request id` |
| no PII | `logging.spec.ts::redacts email phone address` |
| breaking change | `scripts/api-check.test.mjs::detects removed field` |
| health 503 | `health.e2e-spec.ts::503 when db down` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the branch; no data.
