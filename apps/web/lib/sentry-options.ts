import { scrubErrorBreadcrumb, scrubErrorEvent, scrubErrorSpan } from "@binah/shared";
import * as Sentry from "@sentry/nextjs";
import { tracesSampler } from "./sentry-tracing";

type SentryOptions = NonNullable<Parameters<typeof Sentry.init>[0]>;
/** The `beforeSendSpan` callback type, named so the inferred options type stays portable. */
export type SpanScrubber = NonNullable<SentryOptions["beforeSendSpan"]>;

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

/** `scrubErrorSpan` marked for the static span format, as the static lifecycle needs. */
export const SCRUB_STATIC_SPAN: SpanScrubber = Sentry.withStaticSpan(scrubErrorSpan);

/**
 * Sentry's name for this deployment: the operator's variable, else Vercel's own (a preview that
 * lacks it is not taken for production; the browser only has the `NEXT_PUBLIC_` copy), else
 * NODE_ENV.
 */
export function sentryEnvironment(): string | undefined {
  return (
    process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ||
    process.env.VERCEL_ENV ||
    process.env.NEXT_PUBLIC_VERCEL_ENV ||
    process.env.NODE_ENV
  );
}

/**
 * The options shared by the browser, the server and the edge (story 14-01), or null: then
 * Sentry is never started and nothing is sent. It starts only with `NEXT_PUBLIC_SENTRY_DSN` AND
 * in a production build or a named `NEXT_PUBLIC_SENTRY_ENVIRONMENT` (never under `next dev`).
 * The DSN is not a secret (it is built to be public), so one `NEXT_PUBLIC_` variable serves
 * the three runtimes.
 */
export function sentryOptions(
  release: string | undefined,
): (SentryOptions & { tracesSampler: typeof tracesSampler }) | null {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  if (!dsn) return null;
  if (process.env.NODE_ENV !== "production" && !process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT) return null;
  return {
    dsn,
    environment: sentryEnvironment(),
    release,
    dataCollection: SENTRY_DATA_COLLECTION,
    tracesSampler,
    // Sentry 11 streams spans by default, and a streamed span skips `beforeSendTransaction`
    // (review round 2): with the static lifecycle every transaction goes through the scrubber
    // and every span, a standalone interaction (INP) span included, through `scrubErrorSpan`.
    traceLifecycle: "static",
    beforeSend: scrubErrorEvent,
    beforeSendTransaction: scrubErrorEvent,
    beforeSendSpan: SCRUB_STATIC_SPAN,
    beforeBreadcrumb: scrubErrorBreadcrumb,
  } satisfies SentryOptions;
}
