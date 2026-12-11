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
| 1 | no DSN, no call | `apps/api/src/common/reporting/error-reporter.spec.ts::noop without DSN` |
| 2 | 5xx reported, 4xx not | `apps/api/src/common/errors/all-exceptions.filter.spec.ts::reports unexpected errors only` |
| 3 | scrubbing | `apps/api/src/common/reporting/scrub.spec.ts`; `apps/web/__tests__/sentry-scrub.test.ts` |
| 4 | web build without DSN | `heavy pnpm --filter web build` (recorded in tasks.md) |
| 5 | global error page | `apps/web/__tests__/global-error.test.tsx`; browser at 390/1440 px |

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
