import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "./lib/sentry-options";

// Edge runtime: `proxy.ts`. Same options as the server.
const options = sentryOptions(process.env.VERCEL_GIT_COMMIT_SHA);
if (options) Sentry.init(options);
