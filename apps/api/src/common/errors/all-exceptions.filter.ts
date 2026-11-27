import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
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

    if (status >= 500) {
      this.logger.error(
        exception instanceof Error ? exception.message : 'Non-error thrown',
        exception instanceof Error ? exception.stack : undefined,
        { code: error.code, status },
      );
    }

    const body: ApiErrorBody = { error: { ...error, requestId } };
    this.adapterHost.httpAdapter.reply(response, body, status);
  }
}
