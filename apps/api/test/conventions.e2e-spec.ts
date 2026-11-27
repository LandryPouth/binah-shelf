import {
  Body,
  Controller,
  Get,
  type INestApplication,
  Post,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { IsEmail, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { AppLogger } from '../src/common/logging/app-logger.js';

class ProbeDto {
  @IsString() @IsNotEmpty() title: string;
  @IsOptional() @IsEmail() email?: string;
}

/** Test-only routes: a DTO-validated body and a handler that crashes. */
@Controller('probe')
class ProbeController {
  @Post()
  create(@Body() dto: ProbeDto) {
    return { title: dto.title };
  }

  @Get('prisma-crash')
  prismaCrash(): never {
    throw Object.assign(
      new Error(
        'Invalid `prisma.user.create()` invocation:\n{ data: { name: "Jean Dupont", address: "Rue Joss Akwa" } }',
      ),
      { name: 'PrismaClientKnownRequestError', code: 'P2002' },
    );
  }

  @Get('crash')
  crash(): never {
    throw new Error(
      'connect ECONNREFUSED postgres://admin:hunter2@10.0.0.4/binah',
    );
  }
}

describe('API conventions', () => {
  let app: INestApplication;
  const lines: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [ProbeController],
    }).compile();
    app = configureApp(moduleRef.createNestApplication());
    app.useLogger(new AppLogger((line) => lines.push(line)));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    lines.length = 0;
  });

  const http = () => request(app.getHttpServer());

  it('unknown field is rejected: 400 VALIDATION_FAILED naming the field', async () => {
    const res = await http()
      .post('/v1/probe')
      .send({ title: 'Les Impatientes', price: 1 })
      .expect(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(res.body.error.message).toBe(
      'Certaines informations envoyées sont invalides.',
    );
    expect(res.body.error.details).toEqual([
      { field: 'price', rules: ['whitelistValidation'] },
    ]);
  });

  it('a valid body passes, converted to the DTO', async () => {
    const res = await http()
      .post('/v1/probe')
      .send({ title: 'Les Impatientes' })
      .expect(201);
    expect(res.body).toEqual({ title: 'Les Impatientes' });
  });

  it('error carries request id: the body request id equals the x-request-id header, for every kind of error', async () => {
    for (const [method, path, status] of [
      ['get', '/v1/books/nope', 404],
      ['post', '/v1/probe', 400],
      ['get', '/v1/probe/crash', 500],
      ['get', '/v1/no-such-route', 404],
    ] as const) {
      const res = await http()[method](path).send({}).expect(status);
      expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
      expect(res.body.error.requestId).toBe(res.headers['x-request-id']);
      expect(Object.keys(res.body)).toEqual(['error']);
    }
  });

  it('keeps the caller x-request-id when it is plain', async () => {
    const res = await http()
      .get('/v1/books/nope')
      .set('x-request-id', 'web-42')
      .expect(404);
    expect(res.headers['x-request-id']).toBe('web-42');
    expect(res.body.error).toMatchObject({
      code: 'BOOK_NOT_FOUND',
      requestId: 'web-42',
    });
  });

  it('unhandled exception → 500 INTERNAL with no stack nor internal message', async () => {
    const res = await http().get('/v1/probe/crash').expect(500);
    expect(res.body.error.code).toBe('INTERNAL');
    const body = JSON.stringify(res.body);
    expect(body).not.toMatch(/hunter2|ECONNREFUSED|at .*\.ts|stack/);
  });

  it('request log line: JSON carrying the request id of the response', async () => {
    const res = await http().get('/v1/books/les-impatientes').expect(200);
    const records = lines.map((l) => JSON.parse(l) as Record<string, unknown>);
    const access = records.find(
      (r) =>
        r.msg === 'request completed' && r.path === '/v1/books/les-impatientes',
    );
    expect(access).toMatchObject({
      level: 'log',
      context: 'Http',
      method: 'GET',
      status: 200,
      requestId: res.headers['x-request-id'],
    });
  });

  it('email in a request body never appears in the log output', async () => {
    const write = vi.spyOn(process.stdout, 'write');
    try {
      await http()
        .post('/v1/probe')
        .send({ title: 'x', email: 'awa.ngono@example.cm' })
        .expect(201);
      await http()
        .post('/v1/probe?email=awa.ngono@example.cm')
        .send({ email: 'awa.ngono@example.cm', extra: 1 })
        .expect(400);
      await http()
        .get('/v1/probe/crash')
        .set('x-request-id', 'r-1')
        .send({ email: 'awa.ngono@example.cm' })
        .expect(500);
      const stdout = write.mock.calls.map((c) => String(c[0])).join('');
      const output = lines.join('') + stdout;
      expect(lines.length).toBeGreaterThan(0);
      expect(output).not.toContain('awa.ngono@example.cm');
      expect(output).not.toContain('hunter2');
    } finally {
      write.mockRestore();
    }
  });

  it('a crash message carrying personal data is not logged; its type and code are', async () => {
    await http().get('/v1/probe/prisma-crash').expect(500);
    const output = lines.join('');
    expect(output).not.toContain('Jean Dupont');
    expect(output).not.toContain('Rue Joss');
    const record = lines
      .map((l) => JSON.parse(l) as Record<string, unknown>)
      .find((r) => r.context === 'Errors');
    expect(record).toMatchObject({
      level: 'error',
      errorType: 'PrismaClientKnownRequestError',
      errorCode: 'P2002',
      status: 500,
    });
  });

  it('a route outside /v1 answers 404 in the API error shape', async () => {
    const res = await http().get('/nope').expect(404);
    expect(res.headers['content-type']).toMatch(/json/);
    expect(res.body.error).toMatchObject({
      code: 'NOT_FOUND',
      requestId: res.headers['x-request-id'],
    });
  });

  it('the access line logs the path as requested, prefix included', async () => {
    const res = await http().delete('/v1/health');
    const access = lines
      .map((l) => JSON.parse(l) as Record<string, unknown>)
      .find(
        (r) =>
          r.msg === 'request completed' &&
          r.requestId === res.headers['x-request-id'],
      );
    expect(access?.path).toBe('/v1/health');
  });

  it('an email percent-encoded in the path is scrubbed from the access line', async () => {
    await http().get('/v1/books/awa.ngono%40example.cm').expect(404);
    const output = lines.join('');
    expect(output).not.toMatch(/awa\.ngono/);
  });
});
