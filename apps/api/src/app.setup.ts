import type { INestApplication } from '@nestjs/common';

/** Settings shared by the server, the tests and the OpenAPI export, so all three see the same routes. */
export function configureApp<T extends INestApplication>(app: T): T {
  app.setGlobalPrefix('v1');
  return app;
}
