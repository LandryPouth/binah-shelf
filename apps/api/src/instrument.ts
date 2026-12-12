import * as Sentry from '@sentry/node';
import { sentryNodeOptions } from './common/reporting/sentry-options.js';

/**
 * Sentry starts before the rest of the API is loaded (the first import of main.ts), and only
 * with `SENTRY_DSN` in production or a named `SENTRY_ENVIRONMENT`: otherwise nothing is
 * instrumented and nothing is sent (story 14-01). `@sentry/node` rather than `@sentry/nestjs`:
 * the API runs on `@nestjs/platform-node`. Our reports go through `ErrorReporter` (the exception
 * filter, the scheduled jobs); the SDK also captures uncaught errors and unhandled rejections by
 * itself, and those leave without their message (`scrubEvent`).
 */
const options = sentryNodeOptions(process.env);
if (options) Sentry.init(options);
