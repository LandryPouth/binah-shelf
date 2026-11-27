import type { INestApplication } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { AllExceptionsFilter } from './common/errors/all-exceptions.filter.js';
import { createValidationPipe } from './common/errors/validation.js';
import { requestIdMiddleware } from './common/logging/request-id.middleware.js';

/**
 * Settings shared by the server, the tests and the OpenAPI export, so all three see
 * the same routes and behaviour: `/v1`, request ids, validation and one error shape.
 */
export function configureApp<T extends INestApplication>(app: T): T {
  app.use(requestIdMiddleware);
  app.setGlobalPrefix('v1');
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new AllExceptionsFilter(app.get(HttpAdapterHost)));
  return app;
}
