import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "./lib/sentry-options";

// Server runtime (pages, route handlers). Vercel sets VERCEL_GIT_COMMIT_SHA.
const options = sentryOptions(process.env.VERCEL_GIT_COMMIT_SHA);
if (options) Sentry.init(options);
