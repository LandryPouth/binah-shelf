import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';

/** The OpenAPI document of the API, from which `@binah/openapi-client` is generated. */
export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('Binah Shelf API')
    .setDescription('Marketplace of physical books, new and used.')
    .setVersion('1')
    .build();
  return SwaggerModule.createDocument(app, config, { extraModels: [ApiErrorDto] });
}
