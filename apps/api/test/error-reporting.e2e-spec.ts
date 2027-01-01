import {
  Body,
  Controller,
  Get,
  type INestApplication,
  NotFoundException,
  Post,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as Sentry from '@sentry/node';
import { IsNotEmpty, IsString } from 'class-validator';
import request from 'supertest';
import { vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { AppLogger } from '../src/common/logging/app-logger.js';
import {
  type ErrorContext,
  ErrorReporter,
  NoopErrorReporter,
  SentryErrorReporter,
} from '../src/common/reporting/error-reporter.js';

vi.mock('@sentry/node', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@sentry/node')>()),
  captureException: vi.fn(() => 'event-id'),
}));

class ProbeDto {
  @IsString() @IsNotEmpty() title: string;
}

/** One place for two routes to fail in: only their pattern tells their reports apart. */
function breaks(): never {
  throw new Error('broke');
}

/** Test-only routes: a crash, a not found, a validated body and two that fail in one place. */
@Controller('report-probe')
class ReportProbeController {
  @Get('crash')
  crash(): never {
    throw new Error('stock of aicha@example.cm broke');
  }

  @Get('missing')
  missing(): never {
    throw new NotFoundException();
  }

  @Get('twin-a/:id')
  twinA(): never {
    return breaks();
  }

  @Get('twin-b/:id')
  twinB(): never {
    return breaks();
  }

  @Post()
  create(@Body() dto: ProbeDto) {
    return { title: dto.title };
  }
}

class SpyReporter extends ErrorReporter {
  readonly calls: Array<{ error: unknown; context: ErrorContext }> = [];
  capture(error: unknown, context: ErrorContext): void {
    this.calls.push({ error, context });
  }
}

async function start(reporter?: ErrorReporter): Promise<INestApplication> {
  let builder = Test.createTestingModule({
    imports: [AppModule],
    controllers: [ReportProbeController],
  });
  if (reporter) builder = builder.overrideProvider(ErrorReporter).useValue(reporter);
  const app = configureApp((await builder.compile()).createNestApplication());
  app.useLogger(new AppLogger(() => {}));
  await app.init();
  return app;
}

describe('error reporting (story 14-01)', () => {
  it('without SENTRY_DSN: the usual 500 envelope and no call to Sentry', async () => {
    expect(process.env.SENTRY_DSN).toBeFalsy();
    const app = await start();
    try {
      expect(app.get(ErrorReporter)).toBeInstanceOf(NoopErrorReporter);
      const res = await request(app.getHttpServer())
        .get('/v1/report-probe/crash')
        .expect(500);
      expect(res.body.error.code).toBe('INTERNAL');
      expect(res.body.error.requestId).toBe(res.headers['x-request-id']);
      expect(JSON.stringify(res.body)).not.toContain('aicha');
      // The no-op reporter never calls the SDK, so this alone proves little (review round 4):
      // what proves « no call to Sentry » is that no client exists (instrument.spec.ts covers
      // the start rule itself).
      expect(Sentry.captureException).not.toHaveBeenCalled();
      expect(Sentry.getClient()).toBeUndefined();
    } finally {
      await app.close();
    }
  });

  it('reports unexpected errors only: one event with the request id; none for a 404 or a 400', async () => {
    const spy = new SpyReporter();
    const app = await start(spy);
    try {
      const crash = await request(app.getHttpServer())
        .get('/v1/report-probe/crash')
        .expect(500);
      expect(spy.calls).toHaveLength(1);
      expect(spy.calls[0]?.context).toEqual({
        source: 'http',
        requestId: crash.headers['x-request-id'],
        errorCode: 'INTERNAL',
        status: 500,
        route: '/v1/report-probe/crash',
      });

      await request(app.getHttpServer()).get('/v1/report-probe/missing').expect(404);
      await request(app.getHttpServer()).get('/v1/no-such-route').expect(404);
      await request(app.getHttpServer())
        .post('/v1/report-probe')
        .send({ title: '' })
        .expect(400);
      expect(spy.calls).toHaveLength(1);
    } finally {
      await app.close();
    }
  });

  it('a failure is named by its route pattern, never the path asked: two routes failing in one place are both sent (story 08-14)', async () => {
    const reporter = new SentryErrorReporter();
    const app = await start(reporter);
    const capture = vi.spyOn(reporter, 'capture');
    vi.mocked(Sentry.captureException).mockClear();
    try {
      for (const path of ['twin-a/671731001', 'twin-b/671731002', 'twin-a/671731003?token=secret'])
        await request(app.getHttpServer()).get(`/v1/report-probe/${path}`).expect(500);
      expect(capture.mock.calls.map(([, context]) => context.route)).toEqual(['/v1/report-probe/twin-a/:id', '/v1/report-probe/twin-b/:id', '/v1/report-probe/twin-a/:id']);
      // The third is the first again: held back.
      expect(Sentry.captureException).toHaveBeenCalledTimes(2);
    } finally {
      await app.close();
    }
  });
});
