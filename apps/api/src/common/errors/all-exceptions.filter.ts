import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { ServerResponse } from 'node:http';
import { describeError } from '../logging/redact.js';
import { currentRequestId } from '../logging/request-context.js';
import { REQUEST_ID_HEADER } from '../logging/request-id.middleware.js';
import { ErrorReporter, NoopErrorReporter } from '../reporting/error-reporter.js';
import { type ApiErrorBody, toApiError } from './api-error.js';
import { ExpectedOutage } from './expected-outage.js';

/**
 * Every error leaves the API in the same shape, with the request id of the
 * response header. A 5xx is logged with its stack (server side only); the body
 * never carries a stack or an internal message.
 *
 * A 5xx is also reported to the error service (story 14-01), once, with the request id as a
 * tag; a 4xx is the client's doing and never reported, and neither is an `ExpectedOutage`. The reporter is the no-op one when
 * `SENTRY_DSN` is unset.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errors');

  constructor(
    private readonly adapterHost: HttpAdapterHost,
    private readonly reporter: ErrorReporter = new NoopErrorReporter(),
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<ServerResponse>();
    const { status, ...error } = toApiError(exception);
    const header = response.getHeader?.(REQUEST_ID_HEADER);
    const requestId =
      currentRequestId() ?? (typeof header === 'string' ? header : 'unknown');

    if (status >= 500) {
      this.logServerError(exception, error.code, status);
      if (!(exception instanceof ExpectedOutage)) {
        // The pattern the router matched, never the URL: none before a route is reached.
        const route = host.switchToHttp().getRequest<{ route?: { path: string } } | undefined>()?.route?.path;
        this.reporter.capture(exception, {
          source: 'http',
          requestId,
          errorCode: error.code,
          status,
          ...(route ? { route } : {}),
        });
      }
    }

    const body: ApiErrorBody = { error: { ...error, requestId } };
    this.adapterHost.httpAdapter.reply(response, body, status);
  }

  /**
   * An HttpException carries a message of ours, kept (scrubbed). Anything else may
   * carry user data in its message (a Prisma validation error prints the query's
   * values), so only its type, its library code and its stack frames are logged.
   */
  private logServerError(
    exception: unknown,
    code: string,
    status: number,
  ): void {
    if (exception instanceof HttpException) {
      this.logger.error(exception.message, exception.stack, { code, status });
      return;
    }
    const reduced =
      exception instanceof Error
        ? describeError(exception)
        : { errorType: typeof exception };
    const { stack, ...fields } = reduced;
    this.logger.error(
      'Unhandled error',
      `${String(fields.errorType)}\n${typeof stack === 'string' ? stack : ''}`,
      { code, status, ...fields },
    );
  }
}
