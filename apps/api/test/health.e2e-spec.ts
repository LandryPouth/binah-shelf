import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { AppLogger } from '../src/common/logging/app-logger.js';
import { ErrorReporter } from '../src/common/reporting/error-reporter.js';
import { DatabaseProbe } from '../src/health/database-probe.js';

async function start(probe?: DatabaseProbe, lines: string[] = [], reporter?: ErrorReporter): Promise<INestApplication> {
  let builder = Test.createTestingModule({ imports: [AppModule] });
  if (probe) builder = builder.overrideProvider(DatabaseProbe).useValue(probe);
  if (reporter) builder = builder.overrideProvider(ErrorReporter).useValue(reporter);
  const app = configureApp((await builder.compile()).createNestApplication());
  app.useLogger(new AppLogger((line) => lines.push(line)));
  await app.init();
  return app;
}

/** A closed port: the shared container is never stopped. */
const unreachable = () => new DatabaseProbe('postgresql://binah:binah@127.0.0.1:1/binah');

describe('GET /v1/health', () => {
  it('200 when the database answers, shallow and deep, with no version or other detail', async () => {
    const app = await start();
    try {
      const shallow = await request(app.getHttpServer()).get('/v1/health').expect(200);
      expect(shallow.body).toEqual({ status: 'ok', info: {}, error: {}, details: {} });
      const deep = await request(app.getHttpServer()).get('/v1/health?deep=1').expect(200);
      const database = { database: { status: 'up' } };
      expect(deep.body).toEqual({ status: 'ok', info: database, error: {}, details: database });
    } finally {
      await app.close();
    }
  });

  it('database down: deep answers 503 within 1.5 s and says nothing of why, shallow stays 200', async () => {
    const lines: string[] = [];
    const reporter = { capture: vi.fn() };
    const app = await start(unreachable(), lines, reporter);
    try {
      lines.length = 0;
      const started = performance.now();
      const res = await request(app.getHttpServer()).get('/v1/health?deep=1').expect(503);
      expect(performance.now() - started).toBeLessThan(1500);
      expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
      expect(res.body.error.requestId).toBe(res.headers['x-request-id']);
      expect(JSON.stringify(res.body)).not.toMatch(/127\.0\.0\.1|ECONNREFUSED|stack/);
      await request(app.getHttpServer()).get('/v1/health').expect(200);
      const access = lines.map((line) => JSON.parse(line)).filter((line) => line.msg === 'request completed');
      expect(access).toEqual([expect.objectContaining({ path: '/v1/health', status: 503 })]);
      // UptimeRobot covers an outage: a public route never spends the error quota on it.
      expect(reporter.capture).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });

  it('200 calls in a minute, shallow and deep: none refused, none logged; a failure is logged', async () => {
    const lines: string[] = [];
    const app = await start(undefined, lines);
    try {
      lines.length = 0;
      for (let i = 0; i < 200; i++)
        await request(app.getHttpServer()).get(i % 2 ? '/v1/health?deep=1' : '/v1/health').expect(200);
      expect(lines.join('')).not.toContain('/v1/health');
      await request(app.getHttpServer()).post('/v1/health').expect(404);
      expect(lines.join('')).toContain('/v1/health');
    } finally {
      await app.close();
    }
  });

  it('the Sentry probe is a 404 outside the preview, a plain 500 on it', async () => {
    const app = await start();
    const before = process.env.SENTRY_ENVIRONMENT;
    try {
      delete process.env.SENTRY_ENVIRONMENT;
      await request(app.getHttpServer()).get('/v1/health/sentry-probe').expect(404);
      process.env.SENTRY_ENVIRONMENT = 'production';
      await request(app.getHttpServer()).get('/v1/health/sentry-probe').expect(404);
      process.env.SENTRY_ENVIRONMENT = 'preview';
      const res = await request(app.getHttpServer()).get('/v1/health/sentry-probe').expect(500);
      expect(res.body.error.code).toBe('INTERNAL');
      expect(JSON.stringify(res.body)).not.toContain('probe');
    } finally {
      if (before === undefined) delete process.env.SENTRY_ENVIRONMENT;
      else process.env.SENTRY_ENVIRONMENT = before;
      await app.close();
    }
  });
});
