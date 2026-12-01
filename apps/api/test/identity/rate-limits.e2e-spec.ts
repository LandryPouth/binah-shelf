import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

// Low limits, set before the app module is loaded: its throttler reads them once.
process.env.THROTTLE_LIMIT = '4';
process.env.LOGIN_IP_LIMIT = '2';
const PROOF = process.env.EDGE_PROXY_SECRET!;

const { AppModule } = await import('../../src/app.module.js');
const { configureApp } = await import('../../src/app.setup.js');

/** Per-client limits, wired for real: the global throttler and the login cap. */
describe('rate limits', () => {
  let app: INestApplication;
  const asClient = (ip: string, proof = PROOF) => ({
    me: () =>
      request(app.getHttpServer())
        .get('/v1/auth/me')
        .set('x-binah-client-ip', ip)
        .set('x-binah-edge', proof),
    login: () =>
      request(app.getHttpServer())
        .post('/v1/auth/login')
        .set('x-binah-client-ip', ip)
        .set('x-binah-edge', proof)
        .send({ email: `rl-${randomUUID().slice(0, 8)}@example.com`, password: 'wrong-password' }),
  });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
  });
  afterAll(async () => {
    await app.close();
  });

  it('two visitors behind the web server get two buckets', async () => {
    const a = asClient('203.0.113.10');
    for (let i = 0; i < 4; i++) await a.me().expect(401);
    await a.me().expect(429);
    await asClient('203.0.113.11').me().expect(401);
  });

  it('the public home is not throttled: every visitor behind the web server shares its call', async () => {
    // Past the limit of 4 from one address, the home still answers (it is reused 60 s, one read a minute).
    for (let i = 0; i < 6; i++) await request(app.getHttpServer()).get('/v1/home').expect(200);
  });

  it('an address claimed without the proof picks no bucket of its own', async () => {
    // A fresh fake address every time, but no valid proof: all land on this connection's bucket.
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++)
      statuses.push((await asClient(`198.51.100.${i}`, 'guess').me()).status);
    expect(statuses).toContain(429);
  });

  it('one address cannot try email after email past the login cap', async () => {
    const c = asClient('203.0.113.20');
    await c.login().expect(401);
    await c.login().expect(401);
    await c.login().expect(429);
    await asClient('203.0.113.21').login().expect(401);
  }, 30_000);
});
