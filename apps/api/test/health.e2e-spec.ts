import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

async function start(
  overrideDatabase?: PrismaClient,
): Promise<INestApplication> {
  let builder = Test.createTestingModule({ imports: [AppModule] });
  if (overrideDatabase)
    builder = builder
      .overrideProvider(PrismaService)
      .useValue(overrideDatabase);
  const app = configureApp((await builder.compile()).createNestApplication());
  await app.init();
  return app;
}

describe('GET /v1/health', () => {
  it('200 when the database answers', async () => {
    const app = await start();
    try {
      const res = await request(app.getHttpServer())
        .get('/v1/health')
        .expect(200);
      expect(res.body.status).toBe('ok');
      expect(res.body.info.database.status).toBe('up');
    } finally {
      await app.close();
    }
  });

  it('503 when db down: the database is unreachable (a closed port, the shared container is never stopped)', async () => {
    const unreachable = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: 'postgresql://binah:binah@127.0.0.1:1/binah',
        connectionTimeoutMillis: 1000,
      }),
    });
    const app = await start(unreachable);
    try {
      const res = await request(app.getHttpServer())
        .get('/v1/health')
        .expect(503);
      expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
      expect(res.body.error.requestId).toBe(res.headers['x-request-id']);
      expect(JSON.stringify(res.body)).not.toMatch(/127\.0\.0\.1|ECONNREFUSED/);
    } finally {
      await app.close();
      await unreachable.$disconnect();
    }
  });
});
