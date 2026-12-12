import type { IncomingMessage, ServerResponse } from 'node:http';
import { type INestApplication, NotFoundException, RequestMethod } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { AllExceptionsFilter } from './common/errors/all-exceptions.filter.js';
import { createValidationPipe } from './common/errors/validation.js';
import { rawBodyFor, writeApiError } from './common/http/raw-body.js';
import { requestIdMiddleware } from './common/logging/request-id.middleware.js';
import {
  createErrorReporter,
  ErrorReporter,
} from './common/reporting/error-reporter.js';

export const API_PREFIX = 'v1';

/** The web origins allowed to call the API from a browser (CORS and CSRF). */
export function frontendOrigins(): string[] {
  return (process.env.FRONTEND_URL ?? 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

/**
 * Root paths served outside `/v1`: provider callbacks, which are not resources of the client
 * (story 03-06: Meta's WhatsApp webhook). A later root route is added here, or it answers 404.
 */
export const ROOT_ROUTES: readonly string[] = ['/webhooks'];

/** Signed provider webhooks: outside `/v1`, read as raw bytes for their signature. */
const WEBHOOK_PATHS = ['/webhooks/whatsapp'] as const;
/** Meta batches at most 1 000 updates; a status body is a few KB. */
export const WEBHOOK_BODY_LIMIT = 256 * 1024;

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
  writeApiError(res, new NotFoundException());
}

/** The app's reporter (ReportingModule, overridable in tests); a module without it gets the default. */
function errorReporterOf(app: INestApplication): ErrorReporter {
  try {
    return app.get(ErrorReporter, { strict: false });
  } catch {
    return createErrorReporter();
  }
}

/**
 * Settings shared by the server, the tests and the OpenAPI export, so all three see
 * the same routes and behaviour: `/v1`, request ids, validation and one error shape.
 */
export function configureApp<T extends INestApplication>(app: T): T {
  // Cookie sessions (epic 02): a state-changing request from another site is refused,
  // forged sign-ins included, which SameSite=Lax alone does not stop.
  // A webhook is called by the provider's servers and proven by its signature, not by an origin.
  const webhooks = WEBHOOK_PATHS.map((path) => ({ path: path.slice(1), method: RequestMethod.POST }));
  app.enableCsrfProtection({ trustedOrigins: frontendOrigins(), exclude: webhooks });
  app.use(requestIdMiddleware);
  app.use(outsidePrefixNotFound);
  // Before the JSON parser (registered when the app starts), which then leaves the bytes alone.
  app.use(rawBodyFor(WEBHOOK_PATHS, WEBHOOK_BODY_LIMIT));
  app.setGlobalPrefix(API_PREFIX, {
    exclude: WEBHOOK_PATHS.map((path) => ({ path: path.slice(1), method: RequestMethod.ALL })),
  });
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(
    new AllExceptionsFilter(app.get(HttpAdapterHost), errorReporterOf(app)),
  );
  return app;
}
