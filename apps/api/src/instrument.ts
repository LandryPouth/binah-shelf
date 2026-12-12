import * as Sentry from '@sentry/node';
import { sentryNodeOptions } from './common/reporting/sentry-options.js';

/**
 * Sentry starts before the rest of the API is loaded (the first import of main.ts), and only
 * with `SENTRY_DSN`: without it nothing is instrumented and nothing is sent (story 14-01).
 * `@sentry/node` rather than `@sentry/nestjs`: the API runs on `@nestjs/platform-node`, and the
 * exception filter is the single capture point (`common/reporting/error-reporter.ts`).
 */
const options = sentryNodeOptions(process.env);
if (options) Sentry.init(options);
