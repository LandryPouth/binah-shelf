import { scrubErrorBreadcrumb, scrubErrorEvent } from "@binah/shared";
import type * as Sentry from "@sentry/nextjs";
import { tracesSampler } from "./sentry-tracing";

type SentryOptions = NonNullable<Parameters<typeof Sentry.init>[0]>;

/**
 * What the SDK may collect by itself: nothing about the person or the request. Sentry 11
 * collects users, cookies, headers, query params and bodies by default (`dataCollection`, which
 * replaced `sendDefaultPii`); every one is off here. The scrubber still runs on what is attached.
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
} satisfies NonNullable<SentryOptions["dataCollection"]>;

/**
 * The options shared by the browser, the server and the edge (story 14-01), or null: then
 * Sentry is never started and nothing is sent. It starts only with `NEXT_PUBLIC_SENTRY_DSN` AND
 * in a production build or a named `NEXT_PUBLIC_SENTRY_ENVIRONMENT` (never under `next dev`).
 * The DSN is not a secret (it is built to be public), so one `NEXT_PUBLIC_` variable serves
 * the three runtimes.
 */
export function sentryOptions(release: string | undefined) {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  if (!dsn) return null;
  if (process.env.NODE_ENV !== "production" && !process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT) return null;
  return {
    dsn,
    environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
    release,
    dataCollection: SENTRY_DATA_COLLECTION,
    tracesSampler,
    beforeSend: scrubErrorEvent,
    beforeSendTransaction: scrubErrorEvent,
    beforeBreadcrumb: scrubErrorBreadcrumb,
  } satisfies SentryOptions;
}
