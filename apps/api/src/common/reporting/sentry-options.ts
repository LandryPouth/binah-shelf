import { type NodeOptions, withStaticSpan } from '@sentry/node';
import { tracesSampler } from '../tracing/traces-sampler.js';
import { scrubBreadcrumb, scrubEvent, scrubSpan } from './scrub.js';

/**
 * What the SDK may collect by itself: nothing about the person or the request. Sentry 11
 * collects users, cookies, headers, query params, bodies, database values, queue arguments and
 * frame variables by default (`dataCollection`, which replaced `sendDefaultPii`); every one is
 * off here. The scrubber still runs on what our code attaches (story 14-01).
 */
export const SENTRY_DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
} satisfies NonNullable<NodeOptions['dataCollection']>;

/** `scrubSpan` marked for the static span format (`withStaticSpan`), as the static lifecycle needs. */
export const SCRUB_STATIC_SPAN: NonNullable<NodeOptions['beforeSendSpan']> =
  withStaticSpan(scrubSpan);

/**
 * The API's Sentry options, or null: then Sentry is never started. It starts only with
 * `SENTRY_DSN` AND in production (`NODE_ENV=production`) or an environment named on purpose
 * (`SENTRY_ENVIRONMENT`): a DSN left in a local `.env` must not report development runs.
 */
export function sentryNodeOptions(env: NodeJS.ProcessEnv): NodeOptions | null {
  if (!env.SENTRY_DSN) return null;
  if (env.NODE_ENV !== 'production' && !env.SENTRY_ENVIRONMENT) return null;
  return {
    dsn: env.SENTRY_DSN,
    environment: env.SENTRY_ENVIRONMENT ?? env.NODE_ENV ?? 'development',
    // Render sets RENDER_GIT_COMMIT; elsewhere SENTRY_RELEASE, or no release.
    release: env.RENDER_GIT_COMMIT ?? env.SENTRY_RELEASE,
    dataCollection: SENTRY_DATA_COLLECTION,
    tracesSampler,
    // The SDK drops an event equal to the one before (type, message, stack, fingerprint, never the
    // tags): a second stop, or a daily reminder, never left and counted as sent (review of 08-14).
    integrations: (defaults) => defaults.filter(({ name }) => name !== 'Dedupe'),
    // Past this many on their way the SDK drops the event, and `flush` still answers true: its 64
    // is under one run of the reminders (100 rows, the gate and the count).
    transportOptions: { bufferSize: 1_000 },
    // Sentry 11 streams spans by default, and a streamed span skips `beforeSendTransaction`
    // (review round 2): with the static lifecycle every transaction goes through `scrubEvent`
    // and every span, a standalone one included, through `scrubSpan`.
    traceLifecycle: 'static',
    beforeSend: scrubEvent,
    beforeSendTransaction: scrubEvent,
    beforeSendSpan: SCRUB_STATIC_SPAN,
    beforeBreadcrumb: scrubBreadcrumb,
  };
}
