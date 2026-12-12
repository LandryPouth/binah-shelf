# Story 14-01 — Les pannes remontent, sans données personnelles

## User Value

The owner sees every unexpected error of the API and the web (order, stock, WhatsApp webhook) in Sentry, with the request id that joins it to the logs, and never a reader's email, phone, cookie, token or OAuth code. Without a DSN nothing is sent, so the story lands before any Sentry account exists. A crash of the root layout shows a branded page instead of a blank screen.

**Must land first:** nothing (epic 07 landed for the order paths to exist).

## Requirements

- API, ported from bethl `apps/api/src/common/reporting/{error-reporter.ts,scrub.ts,reporting.module.ts}` (+ specs) and `apps/api/src/common/tracing/traces-sampler.ts` (+ spec), into `apps/api/src/common/reporting/` and `common/tracing/` (the `before-send-transaction.ts` port was dropped: `scrubEvent` is also the `beforeSendTransaction`, see plan.md Decisions):
  - an `ErrorReporter` port with `SentryErrorReporter` (when `SENTRY_DSN` is set) and `NoopErrorReporter` (otherwise);
  - Sentry initialised first (`apps/api/src/instrument.ts`, the first import of `main.ts`), only with `SENTRY_DSN` and either `NODE_ENV=production` or a named `SENTRY_ENVIRONMENT`; `environment` from `SENTRY_ENVIRONMENT` or `NODE_ENV`, `release` from the commit SHA when known;
  - `all-exceptions.filter.ts` reports only unexpected errors (5xx and non-`HttpException`), with the request id (`common/logging`) as a tag; 4xx are never reported; the error envelope sent to the client is unchanged;
  - `scrub` removes from events, breadcrumbs and request data: emails, Cameroonian phone numbers (+237, 6xx xx xx xx), `authorization` and `cookie` headers, `code`, `state`, `token`, `password` fields and query params, and the bodies of `/v1/auth/*` and `/webhooks/*`;
  - tracing sample rate 0 by default (`SENTRY_TRACES_SAMPLE_RATE`), health checks never traced.
- Web, ported from bethl `apps/web/{instrumentation.ts,instrumentation-client.ts,sentry.server.config.ts,sentry.edge.config.ts}`, `apps/web/lib/{sentry-scrub.ts,sentry-tracing.ts}`, `apps/web/app/global-error.tsx`:
  - `@sentry/nextjs` on client, server and edge, off without `NEXT_PUBLIC_SENTRY_DSN` (and under `next dev` unless `NEXT_PUBLIC_SENTRY_ENVIRONMENT` is named); environment and trace rate from `NEXT_PUBLIC_SENTRY_ENVIRONMENT` and `NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE`; same scrubbing (emails, phones, query params `token`, `code`, `next` values containing them);
  - `app/global-error.tsx`: the brand's error page (Etats board, « Quelque chose s'est mal passé », « Réessayer »), in the reader's language (`fr`/`en`), reporting the error.
- `.env.example`: api `SENTRY_DSN`, `SENTRY_ENVIRONMENT`, `SENTRY_TRACES_SAMPLE_RATE`; web `NEXT_PUBLIC_SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_ENVIRONMENT`, `NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE` (and the build-only `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`); documented, commented out.
- Source maps upload only when `SENTRY_AUTH_TOKEN` is present (CI / Vercel), never required for a build.

## Acceptance Criteria

- [x] Given `SENTRY_DSN` unset, when the API boots and a route throws, then the client gets the usual 500 envelope and no network call to Sentry is attempted (`NoopErrorReporter`).
- [x] Given a reporter spy, when a route throws a plain `Error`, then exactly one event is reported with the request id tag; given a `NotFoundException` or a validation 400, then none.
- [x] Given an event carrying `aicha@example.cm`, `+237 6 99 12 34 56`, a `cookie` header, `?token=abc` and a `/v1/auth/login` body, when scrubbed, then none of these values remain (API and web scrubbers share the same cases).
- [x] Given the web without `NEXT_PUBLIC_SENTRY_DSN`, when built, then the build passes and no Sentry request is made in the browser.
- [x] Given a render error in the root layout, when the page loads at 390 px and 1440 px, then `global-error.tsx` shows the branded error page with « Réessayer », in French on `/fr` and English on `/en`.

## Edge Cases

- `@sentry/nestjs` is written for Express and Fastify: on `@nestjs/platform-node` its HTTP integration may not attach. Then use `@sentry/node` directly with the filter as the only capture point (bethl reports from the filter too), and record it in Decisions.
- Errors thrown inside `@Cron` jobs are outside HTTP: they are reported by the job wrapper of story 14-04 if it lands first, otherwise logged as today.

## UX

Board Etats (error state). shadcn components only.

## Out of Scope

Creating the Sentry account and projects (human, epic 13); performance dashboards; admin metrics; alert rules.
