import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { ServerResponse } from 'node:http';
import { currentRequestId } from '../logging/request-context.js';
import { REQUEST_ID_HEADER } from '../logging/request-id.middleware.js';
import { type ApiErrorBody, toApiError } from './api-error.js';

/**
 * Every error leaves the API in the same shape, with the request id of the
 * response header. A 5xx is logged with its stack (server side only); the body
 * never carries a stack or an internal message.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errors');

  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<ServerResponse>();
    const { status, ...error } = toApiError(exception);
    const header = response.getHeader?.(REQUEST_ID_HEADER);
    const requestId =
      currentRequestId() ?? (typeof header === 'string' ? header : 'unknown');

    if (status >= 500) this.logServerError(exception, error.code, status);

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
    const isError = exception instanceof Error;
    const errorType = isError ? exception.name : typeof exception;
    const libraryCode = (exception as { code?: unknown } | null)?.code;
    const frames = isError
      ? (exception.stack ?? '')
          .split('\n')
          .filter((line) => /^\s+at /.test(line))
          .join('\n')
      : '';
    this.logger.error('Unhandled error', `${errorType}\n${frames}`, {
      code,
      status,
      errorType,
      ...(typeof libraryCode === 'string' ? { errorCode: libraryCode } : {}),
    });
  }
}
