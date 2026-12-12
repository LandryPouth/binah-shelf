import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "./lib/sentry-options";

// The browser: without NEXT_PUBLIC_SENTRY_DSN, Sentry is never started and makes no request.
const options = sentryOptions(process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA);
if (options) Sentry.init(options);

// Client navigations as breadcrumbs and transactions (a no-op until Sentry is started).
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
