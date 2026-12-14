import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { compile, parse, type Token } from 'path-to-regexp';
import request from 'supertest';
import { API_PREFIX, configureApp } from '../../src/app.setup.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';

// The sweep calls every privileged route twice, and more each epic: the global throttler
// (120 a minute per client) would answer 429 halfway. Raised for this file only, before
// the app module is loaded (its throttler reads the limit once); nothing here tests it.
const throttleLimit = process.env.THROTTLE_LIMIT;
process.env.THROTTLE_LIMIT = '1000000';
const { AppModule } = await import('../../src/app.module.js');
if (throttleLimit === undefined) delete process.env.THROTTLE_LIMIT;
else process.env.THROTTLE_LIMIT = throttleLimit;

/** This file's own prefix: test files sharing the database clean up only their own users. */
const PREFIX = 'privileged-routes-';

/** A served route: its method (`null` for `all`) and its path pattern as registered. */
interface ServedRoute {
  method: string | null;
  path: string;
}

/** The slice of an Express 5 application (`router@2`) this test reads. */
interface ExpressApp {
  router?: {
    stack: Array<{
      route?: { path: string | string[]; methods: Record<string, boolean> };
      /** The path a layer was mounted on, routes and middleware alike (`router@2.3`). */
      rawPath?: unknown;
    }>;
  };
}

/** The router stack, or a loud failure when the adapter no longer exposes it. */
function routerStack(app: INestApplication) {
  const express = app.getHttpAdapter().getInstance() as ExpressApp;
  if (!Array.isArray(express.router?.stack))
    throw new Error(
      'the HTTP adapter has no Express router stack: the route enumeration needs updating',
    );
  return express.router.stack;
}

/**
 * Every route the HTTP adapter really serves, read from its router after `init()`: the
 * global prefix, URI versioning and `RouterModule` paths are all applied. The app runs
 * on `@nestjs/platform-express` (Nest's default, Express 5): each route is a layer of
 * `app.router.stack` with a `route`; middleware layers have none.
 */
function servedRoutes(app: INestApplication): ServedRoute[] {
  return routerStack(app).flatMap(({ route }) =>
    route
      ? [route.path].flat().flatMap((path) =>
          Object.keys(route.methods).map((m) => ({
            method: m === '_all' ? null : m.toUpperCase(),
            path,
          })),
        )
      : [],
  );
}

/**
 * The paths of the middleware layers (no `route`) other than the root ones: Nest mounts
 * a module's middleware there with `use()`, which runs before any guard.
 */
function middlewarePaths(app: INestApplication): string[] {
  return routerStack(app).flatMap(({ route, rawPath }) => {
    if (route) return [];
    const paths = [rawPath].flat();
    if (!paths.every((p): p is string => typeof p === 'string'))
      throw new Error(
        `a middleware is mounted on a non-string path (${String(rawPath)}): this sweep cannot call it`,
      );
    return paths.filter((p) => p !== '/');
  });
}

/** The parameter and wildcard names of a parsed path, groups included. */
const keysOf = (tokens: Token[]): Token[] =>
  tokens.flatMap((t) =>
    t.type === 'group' ? keysOf(t.tokens) : t.type === 'text' ? [] : [t],
  );

/**
 * A concrete URL for a route pattern, built by the router's own `path-to-regexp`: every
 * parameter is `x`, every wildcard one `x` segment, optional groups kept (quoted names
 * and escaped characters read as Express 5 reads them).
 */
const concrete = (path: string): string =>
  compile(path)(
    Object.fromEntries(
      keysOf(parse(path).tokens).map((k) => [
        (k as { name: string }).name,
        k.type === 'wildcard' ? ['x'] : 'x',
      ]),
    ),
  );

/**
 * `/v1/admin/…` or `/v1/seller/…`, case-insensitively as Express matches routes; with
 * an optional `v<n>` segment, so a version enabled later still lands in the sweep.
 */
const PRIVILEGED = new RegExp(
  `^/${API_PREFIX}/(?:v\\d+/)?(admin|seller)(/|$)`,
  'i',
);

describe('the sweep helpers', () => {
  it('fills quoted parameters, wildcards and optional groups, and keeps escaped characters', () => {
    expect(concrete('/v1/admin/:"user id"/{*rest}')).toBe('/v1/admin/x/x');
    expect(concrete('/v1/seller/:id{.:ext}')).toBe('/v1/seller/x.x');
    expect(concrete('/v1/admin/\\:literal/*all')).toBe('/v1/admin/:literal/x');
  });

  it('holds admin and seller as first segment after the prefix, versioned or not', () => {
    for (const path of [
      '/v1/admin',
      '/v1/Seller/x',
      '/v1/v2/admin/users',
      '/v1/V10/seller',
    ])
      expect(PRIVILEGED.test(path)).toBe(true);
    for (const path of [
      '/v1/administration',
      '/v1/books/admin',
      '/v1/v2x/admin',
    ])
      expect(PRIVILEGED.test(path)).toBe(false);
  });
});

/** The guichet's routes (story 10-07): the admin space, and the second factor's own routes outside it. */
const ADMIN_ONLY = new RegExp(`^/${API_PREFIX}/(?:v\\d+/)?(admin(/|$)|me/second-factor(/|$))`);

describe('every served /v1/admin and /v1/seller route refuses the signed-out and readers (rule C3)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let routes: ServedRoute[] = [];
  let adminOnly: ServedRoute[] = [];
  let sellerRoutes: ServedRoute[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    const served = servedRoutes(app);
    routes = served.filter((r) => PRIVILEGED.test(concrete(r.path)));
    adminOnly = served.filter((r) => ADMIN_ONLY.test(concrete(r.path)));
    sellerRoutes = routes.filter((r) => !ADMIN_ONLY.test(concrete(r.path)));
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

  it('reads the served routes, the two ping routes and the second factor among them', () => {
    expect(servedRoutes(app).length).toBeGreaterThan(routes.length);
    expect(routes).toEqual(
      expect.arrayContaining([
        { method: 'GET', path: '/v1/admin/ping' },
        { method: 'GET', path: '/v1/seller/ping' },
      ]),
    );
    expect(adminOnly).toEqual(
      expect.arrayContaining([
        { method: 'GET', path: '/v1/admin/ping' },
        { method: 'GET', path: '/v1/me/second-factor' },
        { method: 'POST', path: '/v1/me/second-factor/verify' },
      ]),
    );
    expect(sellerRoutes.length).toBeGreaterThan(0);
  });

  async function cookieAs(role: 'READER' | 'SELLER' | 'ADMIN', verified = true): Promise<string> {
    const email = `${PREFIX}${randomUUID().slice(0, 8)}@example.com`;
    const register = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/register`)
      .send({ name: 'reader', email, password: 'lecture8' })
      .expect(201);
    // The role is read from the account on every request: no new sign-in needed.
    await prisma.user.update({ where: { email }, data: { role, emailVerifiedAt: verified ? new Date() : null } });
    const raw = register.headers['set-cookie'] as unknown;
    return (Array.isArray(raw) ? (raw as string[]) : [String(raw)])
      .map((c) => c.split(';')[0])
      .join('; ');
  }
  const readerCookie = () => cookieAs('READER');

  /** What an unknown route answers, without its request id. */
  async function unknownRouteBody(cookie?: string) {
    const req = request(app.getHttpServer()).get(`/${API_PREFIX}/${randomUUID()}`);
    const res = await (cookie ? req.set('Cookie', cookie) : req).expect(404);
    return { code: res.body.error.code, message: res.body.error.message };
  }

  it('the guichet hides itself: every admin-only route answers the unknown route\'s 404 to the signed-out, a reader, a seller and an unconfirmed ADMIN (story 10-07)', async () => {
    const callers: [string, string | undefined][] = [
      ['signed out', undefined],
      ['reader', await cookieAs('READER')],
      ['seller', await cookieAs('SELLER')],
      ['unconfirmed admin', await cookieAs('ADMIN', false)],
      ['expired cookie', 'access_token=not-a-token'],
    ];
    const notFound = await unknownRouteBody();
    const seen: string[] = [];
    for (const route of adminOnly) {
      const method = (route.method ?? 'GET').toLowerCase() as 'get';
      for (const [who, cookie] of callers) {
        const req = request(app.getHttpServer())[method](concrete(route.path));
        const res = await (cookie ? req.set('Cookie', cookie) : req);
        const same = res.status === 404 && res.body.error?.code === notFound.code && res.body.error?.message === notFound.message;
        seen.push(`${route.method ?? 'ALL'} ${route.path} ${who}: ${same ? '404 as unknown' : `${res.status} ${res.body.error?.code}`}${res.headers['www-authenticate'] ? ' + WWW-Authenticate' : ''}`);
      }
    }
    expect(seen).toEqual(
      adminOnly.flatMap((r) => callers.map(([who]) => `${r.method ?? 'ALL'} ${r.path} ${who}: 404 as unknown`)),
    );
  });

  it('a confirmed ADMIN without the second factor gets 403 SECOND_FACTOR_REQUIRED on every admin-only route but the second factor\'s own (story 10-07)', async () => {
    const cookie = await cookieAs('ADMIN');
    const seen: string[] = [];
    for (const route of adminOnly) {
      const method = (route.method ?? 'GET').toLowerCase() as 'get';
      const res = await request(app.getHttpServer())[method](concrete(route.path)).set('Cookie', cookie);
      seen.push(`${route.method ?? 'ALL'} ${route.path}: ${res.status === 403 ? res.body.error.code : 'not 403'}`);
    }
    expect(seen).toEqual(
      adminOnly.map(
        (r) => `${r.method ?? 'ALL'} ${r.path}: ${r.path.startsWith(`/${API_PREFIX}/me/second-factor`) ? 'not 403' : 'SECOND_FACTOR_REQUIRED'}`,
      ),
    );
  });

  it('answers 401 signed out and 403 to a reader on every seller route, unchanged; an ADMIN there is never asked the second factor', async () => {
    const cookie = await readerCookie();
    const admin = await cookieAs('ADMIN');
    const seen: string[] = [];
    for (const route of sellerRoutes) {
      const method = (route.method ?? 'GET').toLowerCase() as 'get';
      const url = concrete(route.path);
      const anonymous = await request(app.getHttpServer())[method](url);
      const reader = await request(app.getHttpServer())
        [method](url)
        .set('Cookie', cookie);
      const asAdmin = await request(app.getHttpServer())[method](url).set('Cookie', admin);
      // An ADMIN on a seller route (review 6, P3): a route that lets ADMIN in (`@Roles('SELLER',
      // 'ADMIN')`) goes past both guards; a SELLER-only one answers the role guard's plain 403
      // FORBIDDEN. Never 401, never the factor asked, never a hiding 404 on a fixed path.
      const code = asAdmin.body?.error?.code;
      const stopped =
        asAdmin.status === 401 ||
        code === 'SECOND_FACTOR_REQUIRED' ||
        (asAdmin.status === 404 && code === 'NOT_FOUND' && !route.path.includes(':'));
      seen.push(`${route.method ?? 'ALL'} ${route.path}: ${anonymous.status} / ${reader.status} / admin ${stopped ? `stopped ${asAdmin.status} ${code ?? ''}` : 'ok'}`);
    }
    expect(seen).toEqual(
      sellerRoutes.map((r) => `${r.method ?? 'ALL'} ${r.path}: 401 / 403 / admin ok`),
    );
    // The plain case, end to end: the seller ping answers the ADMIN itself.
    const ping = await request(app.getHttpServer()).get('/v1/seller/ping').set('Cookie', admin).expect(200);
    expect(ping.body).toEqual({ role: 'ADMIN' });
  });

  it('never answers a middleware mount or an unknown path of a space before the guards', async () => {
    const cookie = await readerCookie();
    const probes = [
      ...middlewarePaths(app)
        .map(concrete)
        .filter((p) => PRIVILEGED.test(p)),
      `/${API_PREFIX}/admin/${randomUUID()}`,
      `/${API_PREFIX}/seller/${randomUUID()}`,
      `/${API_PREFIX}/admin/${randomUUID()}/${randomUUID()}`,
      `/${API_PREFIX}/seller/${randomUUID()}/${randomUUID()}`,
    ];
    for (const url of probes) {
      const anonymous = await request(app.getHttpServer()).get(url);
      const reader = await request(app.getHttpServer())
        .get(url)
        .set('Cookie', cookie);
      // 404 when nothing is served there; the guards' 401 / 403 when a seller route is.
      const admin = ADMIN_ONLY.test(url);
      expect(admin ? [404] : [401, 404], `${url} signed out`).toContain(anonymous.status);
      expect(admin ? [404] : [403, 404], `${url} as a reader`).toContain(reader.status);
    }
  });

  it('is not throttled: the sweep grows with every privileged route', async () => {
    const statuses = new Set<number>();
    for (let i = 0; i < 130; i++)
      statuses.add(
        (await request(app.getHttpServer()).get(`/${API_PREFIX}/admin/ping`))
          .status,
      );
    expect([...statuses]).toEqual([404]);
  });
});
