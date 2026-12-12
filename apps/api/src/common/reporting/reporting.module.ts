import { Global, Module, type OnModuleInit } from '@nestjs/common';
import { reportCronErrorsTo } from '../cron-lock.js';
import { createErrorReporter, ErrorReporter } from './error-reporter.js';

/**
 * The error reporter, for the exception filter and the scheduled jobs: at start-up it becomes the
 * reporter of `withCronLock` and of the jobs that catch their own errors (story 14-01).
 */
@Global()
@Module({
  providers: [{ provide: ErrorReporter, useFactory: createErrorReporter }],
  exports: [ErrorReporter],
})
export class ReportingModule implements OnModuleInit {
  constructor(private readonly reporter: ErrorReporter) {}

  onModuleInit(): void {
    reportCronErrorsTo(this.reporter);
  }
}
