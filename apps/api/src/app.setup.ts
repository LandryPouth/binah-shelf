import type { IncomingMessage, ServerResponse } from 'node:http';
import { type INestApplication, NotFoundException } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { AllExceptionsFilter } from './common/errors/all-exceptions.filter.js';
import { createValidationPipe } from './common/errors/validation.js';
import { toApiError } from './common/errors/api-error.js';
import {
  REQUEST_ID_HEADER,
  requestIdMiddleware,
} from './common/logging/request-id.middleware.js';

export const API_PREFIX = 'v1';

/**
 * Nest answers unknown routes under the prefix itself; anything outside it would get
 * the HTTP server's HTML page, so it gets the API error shape here.
 */
function outsidePrefixNotFound(
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
): void {
  const path = (req.url ?? '').split('?')[0] ?? '';
  if (path === `/${API_PREFIX}` || path.startsWith(`/${API_PREFIX}/`))
    return next();
  const { status, ...error } = toApiError(new NotFoundException());
  const requestId = String(res.getHeader(REQUEST_ID_HEADER) ?? '');
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ error: { ...error, requestId } }));
}

/**
 * Settings shared by the server, the tests and the OpenAPI export, so all three see
 * the same routes and behaviour: `/v1`, request ids, validation and one error shape.
 */
export function configureApp<T extends INestApplication>(app: T): T {
  app.use(requestIdMiddleware);
  app.use(outsidePrefixNotFound);
  app.setGlobalPrefix(API_PREFIX);
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new AllExceptionsFilter(app.get(HttpAdapterHost)));
  return app;
}
