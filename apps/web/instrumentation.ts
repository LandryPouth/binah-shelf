import * as Sentry from "@sentry/nextjs";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") await import("./sentry.server.config");
  if (process.env.NEXT_RUNTIME === "edge") await import("./sentry.edge.config");
}

// Server render errors that reach no `error.tsx` (a failure while streaming). A no-op until
// Sentry is started, so without a DSN nothing is sent.
export const onRequestError = Sentry.captureRequestError;
