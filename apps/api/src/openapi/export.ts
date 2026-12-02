// First: the export is not a server (see not-served.ts), before any module reads NODE_ENV.
import './not-served.js';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { configureApp } from '../app.setup.js';
import { buildOpenApiDocument } from './document.js';

/** Writes `apps/api/openapi.json` without listening or touching the database. Errors are logged: a startup refusal (a missing secret) would otherwise exit 1 with no word. */
const target = process.env.OPENAPI_OUT ?? fileURLToPath(new URL('../../openapi.json', import.meta.url));
const app = configureApp(await NestFactory.create(AppModule, { logger: ['error'] }));
writeFileSync(target, `${JSON.stringify(buildOpenApiDocument(app), null, 2)}\n`);
await app.close();
console.log(`openapi: wrote ${target}`);
