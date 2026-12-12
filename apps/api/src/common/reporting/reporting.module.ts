import {
  Global,
  Module,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { reportCronErrorsTo } from '../cron-lock.js';
import {
  createErrorReporter,
  ErrorReporter,
  NoopErrorReporter,
} from './error-reporter.js';

/**
 * The error reporter, for the exception filter and the scheduled jobs: at start-up it becomes the
 * reporter of `withCronLock` and of the jobs that catch their own errors (story 14-01).
 */
@Global()
@Module({
  providers: [{ provide: ErrorReporter, useFactory: createErrorReporter }],
  exports: [ErrorReporter],
})
export class ReportingModule implements OnModuleInit, OnModuleDestroy {
  constructor(private readonly reporter: ErrorReporter) {}

  onModuleInit(): void {
    reportCronErrorsTo(this.reporter);
  }

  /** A closed app hands the scheduled jobs back to the no-op reporter (tests share a worker). */
  onModuleDestroy(): void {
    reportCronErrorsTo(new NoopErrorReporter());
  }
}
