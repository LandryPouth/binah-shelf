import { Global, Module } from '@nestjs/common';
import { createErrorReporter, ErrorReporter } from './error-reporter.js';

/** The error reporter, for the exception filter and any job that catches its own errors. */
@Global()
@Module({
  providers: [{ provide: ErrorReporter, useFactory: createErrorReporter }],
  exports: [ErrorReporter],
})
export class ReportingModule {}
