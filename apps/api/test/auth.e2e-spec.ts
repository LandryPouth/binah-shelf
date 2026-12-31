import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { AppLogger } from '../src/common/logging/app-logger.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { TERMS_VERSION } from '../src/identity/public/index.js';

const READER_PASS = 'lecture8';

/** A fresh address per test: the database and the login limiter are shared by the file. */
const PREFIX = 'auth-';
const email = (label: string) =>
  `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;

function setCookies(res: request.Response): string[] {
  const raw = res.headers['set-cookie'] as unknown;
  return Array.isArray(raw)
    ? (raw as string[])
    : typeof raw === 'string'
      ? [raw]
      : [];
}

/** `name=value` pairs to send back as a `Cookie` header. */
function cookieHeader(res: request.Response): string {
  return setCookies(res)
    .map((c) => c.split(';')[0])
    .join('; ');
}

describe('/v1/auth', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = configureApp(moduleRef.createNestApplication());
    app.useLogger(new AppLogger());
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    const users = await prisma.user.findMany({
      where: { email: { startsWith: PREFIX, endsWith: '@example.com' } },
      select: { id: true },
    });
    const userIds = users.map((u) => u.id);
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  it('register: hashed password, httpOnly cookies', async () => {
    const address = email('aicha');
    const res = await http()
      .post('/v1/auth/register')
      .send({
        name: '  Aïcha Bello  ',
        email: `  ${address.toUpperCase()} `,
        password: READER_PASS,
        acceptTerms: true, termsVersion: TERMS_VERSION,
      })
      .expect(201);

    expect(res.body).toEqual({
      id: expect.any(String),
      name: 'Aïcha Bello',
      email: address,
      role: 'READER',
      emailVerified: false,
      // No Accept-Language: recorded in French (story 12-01).
      locale: 'fr',
      // Signed up with the box ticked (story 13-03).
      termsAccepted: true,
    });
    const user = await prisma.user.findUniqueOrThrow({
      where: { email: address },
    });
    expect(user.passwordHash).toMatch(/^\$scrypt\$/);
    expect(user.passwordHash).not.toContain(READER_PASS);

    const cookies = setCookies(res);
    const access = cookies.find((c) => c.startsWith('access_token='));
    const refresh = cookies.find((c) => c.startsWith('refresh_token='));
    expect(access).toMatch(/HttpOnly/i);
    expect(access).toMatch(/SameSite=Lax/i);
    expect(access).toMatch(/Path=\/(;|$)/);
    expect(refresh).toMatch(/HttpOnly/i);
    expect(refresh).toMatch(/Path=\/api\/v1\/auth/);

    const sessions = await prisma.session.findMany({
      where: { userId: user.id },
      include: { refreshTokens: true },
    });
    expect(sessions).toHaveLength(1);
    const rawRefresh = refresh!.split(';')[0]!.slice('refresh_token='.length);
    expect(sessions[0]!.refreshTokens[0]!.id).not.toBe(rawRefresh);
  });

  it('login then me', async () => {
    const address = email('login');
    await http()
      .post('/v1/auth/register')
      .send({ name: 'Paul', email: address, password: READER_PASS, acceptTerms: true, termsVersion: TERMS_VERSION })
      .expect(201);

    const login = await http()
      .post('/v1/auth/login')
      .set(
        'user-agent',
        'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36',
      )
      .send({ email: address.toUpperCase(), password: READER_PASS })
      .expect(200);
    const me = await http()
      .get('/v1/auth/me')
      .set('cookie', cookieHeader(login))
      .expect(200);
    expect(me.body).toMatchObject({
      name: 'Paul',
      email: address,
      role: 'READER',
    });

    const user = await prisma.user.findUniqueOrThrow({
      where: { email: address },
    });
    const labels = (
      await prisma.session.findMany({ where: { userId: user.id } })
    ).map((s) => s.deviceLabel);
    expect(labels).toContain('Chrome · Android');
  });

  it('me without a cookie, or with a forged one, is 401', async () => {
    const none = await http().get('/v1/auth/me').expect(401);
    expect(none.body.error.code).toBe('UNAUTHENTICATED');
    await http()
      .get('/v1/auth/me')
      .set('cookie', 'access_token=not.a.jwt')
      .expect(401);
  });

  it('unknown email and wrong password answer alike', async () => {
    const address = email('timing');
    await http()
      .post('/v1/auth/register')
      .send({ name: 'Awa', email: address, password: READER_PASS, acceptTerms: true, termsVersion: TERMS_VERSION })
      .expect(201);

    const attempt = async (who: string) => {
      const started = performance.now();
      const res = await http()
        .post('/v1/auth/login')
        .send({ email: who, password: 'wrong-password' });
      return { res, ms: performance.now() - started };
    };
    const wrong = await attempt(address);
    const unknown = await attempt(email('nobody'));
    for (const { res } of [wrong, unknown]) {
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
      expect(setCookies(res)).toEqual([]);
    }
    expect(unknown.res.body.error.message).toBe(wrong.res.body.error.message);

    // Both run one full password derivation: same order of time, never a fast path.
    const times: Record<'wrong' | 'unknown', number[]> = {
      wrong: [],
      unknown: [],
    };
    for (let i = 0; i < 3; i++) {
      times.wrong.push((await attempt(address)).ms);
      times.unknown.push((await attempt(email('nobody'))).ms);
    }
    const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[1]!;
    const ratio = median(times.unknown) / median(times.wrong);
    expect(ratio).toBeGreaterThan(0.5);
    expect(ratio).toBeLessThan(2);
  }, 30_000);

  it('refuses a sign-in posted from another site', async () => {
    const res = await http()
      .post('/v1/auth/login')
      .set('sec-fetch-site', 'cross-site')
      .set('origin', 'https://evil.example')
      .send({ email: email('csrf'), password: READER_PASS })
      .expect(403);
    expect(setCookies(res)).toEqual([]);
    await http()
      .post('/v1/auth/login')
      .set('sec-fetch-site', 'same-origin')
      .send({ email: email('csrf'), password: READER_PASS })
      .expect(401);
  });

  it('409 EMAIL_TAKEN', async () => {
    const address = email('taken');
    await http()
      .post('/v1/auth/register')
      .send({ name: 'Une', email: address, password: READER_PASS, acceptTerms: true, termsVersion: TERMS_VERSION })
      .expect(201);
    const res = await http()
      .post('/v1/auth/register')
      .send({
        name: 'Deux',
        email: address.toUpperCase(),
        password: 'autre-mot-de-passe',
        acceptTerms: true, termsVersion: TERMS_VERSION,
      })
      .expect(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
    expect(await prisma.user.count({ where: { email: address } })).toBe(1);
  });

  it('400 naming password', async () => {
    const short = await http()
      .post('/v1/auth/register')
      .send({ name: 'Court', email: email('short'), password: '7lettre', acceptTerms: true, termsVersion: TERMS_VERSION })
      .expect(400);
    expect(short.body.error.code).toBe('VALIDATION_FAILED');
    expect(short.body.error.details).toEqual([
      { field: 'password', rules: ['isLength'] },
    ]);

    const long = await http()
      .post('/v1/auth/register')
      .send({ name: 'Long', email: email('long'), password: 'x'.repeat(129), acceptTerms: true, termsVersion: TERMS_VERSION })
      .expect(400);
    expect(long.body.error.details).toEqual([
      { field: 'password', rules: ['isLength'] },
    ]);

    const name = await http()
      .post('/v1/auth/register')
      .send({ name: '   ', email: email('noname'), password: READER_PASS, acceptTerms: true, termsVersion: TERMS_VERSION })
      .expect(400);
    expect(name.body.error.details).toEqual([
      { field: 'name', rules: ['isLength'] },
    ]);
  });

  it('429 after five failures', async () => {
    const address = email('throttle');
    for (let i = 0; i < 5; i++) {
      await http()
        .post('/v1/auth/login')
        .send({ email: address, password: 'wrong-password' })
        .expect(401);
    }
    const sixth = await http()
      .post('/v1/auth/login')
      .send({ email: address, password: 'wrong-password' })
      .expect(429);
    expect(sixth.body.error.code).toBe('RATE_LIMITED');
    // Another email from the same client is not blocked.
    await http()
      .post('/v1/auth/login')
      .send({ email: email('other'), password: 'wrong-password' })
      .expect(401);
  }, 30_000);

  it('a short wrong password is a 401 like any wrong one, not a 400', async () => {
    const address = email('short-login');
    await http()
      .post('/v1/auth/register')
      .send({ name: 'Awa', email: address, password: READER_PASS, acceptTerms: true, termsVersion: TERMS_VERSION })
      .expect(201);
    const res = await http()
      .post('/v1/auth/login')
      .send({ email: address, password: 'mauvais' })
      .expect(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('the failure limit is per address and email: the owner still signs in from elsewhere', async () => {
    const address = email('locked');
    await http()
      .post('/v1/auth/register')
      .send({ name: 'Awa', email: address, password: READER_PASS, acceptTerms: true, termsVersion: TERMS_VERSION })
      .expect(201);
    const from = (ip: string) =>
      http()
        .post('/v1/auth/login')
        .set('x-binah-client-ip', ip)
        .set('x-binah-edge', 'test-only-edge-proof');
    for (let i = 0; i < 5; i++)
      await from('203.0.113.7')
        .send({ email: address, password: 'wrong-password' })
        .expect(401);
    await from('203.0.113.7')
      .send({ email: address, password: READER_PASS })
      .expect(429);
    await from('198.51.100.20')
      .send({ email: address, password: READER_PASS })
      .expect(200);
  }, 30_000);

  it('signing in successfully never counts toward the limit', async () => {
    const address = email('often');
    await http()
      .post('/v1/auth/register')
      .send({ name: 'Awa', email: address, password: READER_PASS, acceptTerms: true, termsVersion: TERMS_VERSION })
      .expect(201);
    for (let i = 0; i < 7; i++)
      await http()
        .post('/v1/auth/login')
        .send({ email: address, password: READER_PASS })
        .expect(200);
  }, 30_000);

  it('no token in bodies, cookies httpOnly', async () => {
    const address = email('tokens');
    const register = await http()
      .post('/v1/auth/register')
      .send({ name: 'Zoé', email: address, password: READER_PASS, acceptTerms: true, termsVersion: TERMS_VERSION });
    const login = await http()
      .post('/v1/auth/login')
      .send({ email: address, password: READER_PASS });
    const me = await http()
      .get('/v1/auth/me')
      .set('cookie', cookieHeader(login));
    for (const res of [register, login]) {
      const pairs = setCookies(res).map((c) => c.split(';')[0]!.split('='));
      // Two tokens, plus the `signed_in=1` hint (02-02), which carries no secret.
      expect(
        pairs.map(([name]) => name!).sort((a, b) => a.localeCompare(b)),
      ).toEqual(['access_token', 'refresh_token', 'signed_in']);
      expect(pairs.find(([name]) => name === 'signed_in')![1]).toBe('1');
      const tokens = pairs
        .filter(([name]) => name !== 'signed_in')
        .map(([, value]) => value!);
      expect(tokens).toHaveLength(2);
      for (const c of setCookies(res)) expect(c).toMatch(/HttpOnly/i);
      for (const token of tokens) {
        expect(JSON.stringify(res.body)).not.toContain(token);
        expect(JSON.stringify(me.body)).not.toContain(token);
      }
    }
    expect(Object.keys(me.body).sort()).toEqual([
      'email',
      'emailVerified',
      'id',
      'locale',
      'name',
      'role',
      'termsAccepted',
    ]);
  });

  it('credentials never logged', async () => {
    const address = email('logs');
    const typed = 'mot-de-passe-secret';
    const lines: string[] = [];
    const write = process.stdout.write.bind(process.stdout);
    const spy = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation((chunk: string | Uint8Array, ...rest: unknown[]) => {
        lines.push(String(chunk));
        return write(chunk as never, ...(rest as []));
      });
    try {
      await http()
        .post('/v1/auth/register')
        .send({ name: 'Log', email: address, password: typed, acceptTerms: true, termsVersion: TERMS_VERSION })
        .expect(201);
      await http()
        .post('/v1/auth/login')
        .send({ email: address, password: typed })
        .expect(200);
      await http()
        .post('/v1/auth/login')
        .send({ email: address, password: 'faux-mot-de-passe' })
        .expect(401);
      await http()
        .post('/v1/auth/register')
        .send({ name: 'Log', email: address, password: 'court', acceptTerms: true, termsVersion: TERMS_VERSION })
        .expect(400);
      await http()
        .post(`/v1/auth/login?email=${encodeURIComponent(address)}`)
        .send({ email: address, password: typed });
    } finally {
      spy.mockRestore();
    }
    const output = lines.join('');
    expect(output.length).toBeGreaterThan(0);
    expect(output).not.toContain(address);
    expect(output).not.toContain(address.split('@')[0]!);
    expect(output).not.toContain(typed);
    expect(output).not.toContain('faux-mot-de-passe');
  });
});
