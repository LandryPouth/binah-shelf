import { Controller, Get, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { CORS_PREFLIGHT_MAX_AGE_SECONDS, configureApp } from './app.setup.js';

/** A route of nothing: only the headers every answer carries are under test (story 13-02). */
@Controller('probe')
class ProbeController {
  @Get()
  probe() {
    return { ok: true };
  }
}

const WEB = 'https://binahshelf.cm';

async function appIn(env: NodeJS.ProcessEnv): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ controllers: [ProbeController] }).compile();
  const app = configureApp(moduleRef.createNestApplication({ logger: false }), env);
  await app.init();
  return app;
}

describe('security headers (story 13-02)', () => {
  let production: INestApplication;
  let development: INestApplication;

  beforeAll(async () => {
    production = await appIn({ NODE_ENV: 'production', FRONTEND_URL: `${WEB},https://www.binahshelf.cm` });
    development = await appIn({ NODE_ENV: 'development', FRONTEND_URL: 'http://localhost:3000' });
  });

  afterAll(async () => {
    await production.close();
    await development.close();
  });

  it.each([
    ['a route', '/v1/probe', 200],
    ['an unknown route under /v1', '/v1/nowhere', 404],
    ['a path outside /v1', '/nowhere', 404],
  ])('in production, %s carries HSTS, nosniff, frame-ancestors none and the referrer policy, never X-Powered-By', async (_, path, status) => {
    const res = await request(production.getHttpServer()).get(path).expect(status);
    expect(res.headers['strict-transport-security']).toBe('max-age=31536000; includeSubDomains');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toMatch(/(^|;)\s*frame-ancestors 'none'\s*(;|$)/);
    expect(res.headers['content-security-policy']).toMatch(/(^|;)\s*default-src 'none'\s*(;|$)/);
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('in development, HSTS does not cover subdomains (localhost over plain http)', async () => {
    const res = await request(development.getHttpServer()).get('/v1/probe').expect(200);
    expect(res.headers['strict-transport-security']).toBe('max-age=31536000');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe('CORS (story 13-02)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await appIn({ NODE_ENV: 'production', FRONTEND_URL: `${WEB},https://www.binahshelf.cm` });
  });

  afterAll(async () => {
    await app.close();
  });

  const preflight = (origin: string) =>
    request(app.getHttpServer())
      .options('/v1/probe')
      .set('Origin', origin)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type');

  it.each([WEB, 'https://www.binahshelf.cm'])('a preflight from the web origin %s passes, with credentials, and is cached', async (origin) => {
    const res = await preflight(origin);
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe(origin);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
    expect(res.headers['access-control-max-age']).toBe(String(CORS_PREFLIGHT_MAX_AGE_SECONDS));
    expect(res.headers.vary).toMatch(/Origin/);
  });

  it.each([
    'https://evil.example',
    'https://binahshelf.cm.evil.example',
    'http://binahshelf.cm',
    'https://BINAHSHELF.CM',
    'HTTPS://binahshelf.cm',
    'https://binahshelf.cm:443',
    'https://binahshelf.cm:8443',
    'https://binahshelf.cm.',
    'https://binahshelf.cm/',
    'null',
  ])('a preflight from %s is refused: no Access-Control-Allow-Origin, never the origin reflected', async (origin) => {
    const res = await preflight(origin);
    // Without Access-Control-Allow-Origin the browser refuses the call whatever else is sent (the
    // `cors` package always adds Allow-Credentials, harmless alone).
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('a simple GET from another origin gets no CORS grant, so the browser hides the answer', async () => {
    const res = await request(app.getHttpServer()).get('/v1/probe').set('Origin', 'https://evil.example');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});

// CORS compares the `Origin` header as text: the list is read as a browser writes an origin.
describe('CORS with a FRONTEND_URL written by hand (story 13-02)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await appIn({ NODE_ENV: 'production', FRONTEND_URL: ' HTTPS://BinahShelf.cm:443/ , https://www.binahshelf.cm/fr, localhost:3000, not a url' });
  });

  afterAll(async () => {
    await app.close();
  });

  const preflight = (origin: string) =>
    request(app.getHttpServer()).options('/v1/probe').set('Origin', origin).set('Access-Control-Request-Method', 'POST');

  it.each([WEB, 'https://www.binahshelf.cm'])('grants %s, whatever case, port, path or slash the variable holds', async (origin) => {
    const res = await preflight(origin);
    expect(res.headers['access-control-allow-origin']).toBe(origin);
  });

  it('never grants « null » (what `localhost:3000` reads as, and what a sandboxed frame sends)', async () => {
    const res = await preflight('null');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});
