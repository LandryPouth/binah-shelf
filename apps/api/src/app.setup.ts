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

/** The web origins allowed to call the API from a browser (CORS and CSRF). */
export function frontendOrigins(): string[] {
  return (process.env.FRONTEND_URL ?? 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

/**
 * Root paths served outside `/v1` (none yet). A later route mounted at the root —
 * Swagger UI, a payment provider's callback — is added here, or it answers 404.
 */
export const ROOT_ROUTES: readonly string[] = [];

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
  if (ROOT_ROUTES.some((root) => path === root || path.startsWith(`${root}/`)))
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
  // Cookie sessions (epic 02): a state-changing request from another site is refused,
  // forged sign-ins included, which SameSite=Lax alone does not stop.
  app.enableCsrfProtection({ trustedOrigins: frontendOrigins() });
  app.use(requestIdMiddleware);
  app.use(outsidePrefixNotFound);
  app.setGlobalPrefix(API_PREFIX);
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new AllExceptionsFilter(app.get(HttpAdapterHost)));
  return app;
}
