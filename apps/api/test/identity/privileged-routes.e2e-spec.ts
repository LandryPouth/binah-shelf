import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { API_PREFIX, configureApp } from '../../src/app.setup.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';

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
    }>;
  };
}

/**
 * Every route the HTTP adapter really serves, read from its router after `init()`: the
 * global prefix, URI versioning and `RouterModule` paths are all applied. The app runs
 * on `@nestjs/platform-express` (Nest's default, Express 5): each route is a layer of
 * `app.router.stack` with a `route`; middleware layers have none.
 */
function servedRoutes(app: INestApplication): ServedRoute[] {
  const express = app.getHttpAdapter().getInstance() as ExpressApp;
  if (!Array.isArray(express.router?.stack))
    throw new Error(
      'the HTTP adapter has no Express router stack: the route enumeration needs updating',
    );
  return express.router.stack.flatMap(({ route }) =>
    route
      ? [route.path]
          .flat()
          .flatMap((path) =>
            Object.keys(route.methods).map((m) => ({
              method: m === '_all' ? null : m.toUpperCase(),
              path,
            })),
          )
      : [],
  );
}

/** A concrete URL for a route pattern: optional groups kept, parameters and wildcards filled in. */
const concrete = (path: string): string =>
  path.replace(/[{}]/g, '').replace(/[:*][A-Za-z0-9_]+/g, 'x');

/** `/v1/admin/…` or `/v1/seller/…`, case-insensitively as Express matches routes. */
const PRIVILEGED = new RegExp(`^/${API_PREFIX}/(admin|seller)(/|$)`, 'i');

describe('every served /v1/admin and /v1/seller route refuses the signed-out and readers (rule C3)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let routes: ServedRoute[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    routes = servedRoutes(app).filter((r) => PRIVILEGED.test(concrete(r.path)));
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

  it('reads the served routes, the two ping routes among them', () => {
    expect(servedRoutes(app).length).toBeGreaterThan(routes.length);
    expect(routes).toEqual(
      expect.arrayContaining([
        { method: 'GET', path: '/v1/admin/ping' },
        { method: 'GET', path: '/v1/seller/ping' },
      ]),
    );
  });

  it('answers 401 signed out and 403 to a reader, on every one of them', async () => {
    const register = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/register`)
      .send({
        name: 'reader',
        email: `${PREFIX}${randomUUID().slice(0, 8)}@example.com`,
        password: 'lecture8',
      })
      .expect(201);
    const raw = register.headers['set-cookie'] as unknown;
    const cookie = (Array.isArray(raw) ? (raw as string[]) : [String(raw)])
      .map((c) => c.split(';')[0])
      .join('; ');

    const seen: string[] = [];
    for (const route of routes) {
      const method = (route.method ?? 'GET').toLowerCase() as 'get';
      const url = concrete(route.path);
      const anonymous = await request(app.getHttpServer())[method](url);
      const reader = await request(app.getHttpServer())
        [method](url)
        .set('Cookie', cookie);
      seen.push(
        `${route.method ?? 'ALL'} ${route.path}: ${anonymous.status} / ${reader.status}`,
      );
    }
    expect(seen).toEqual(
      routes.map((r) => `${r.method ?? 'ALL'} ${r.path}: 401 / 403`),
    );
  });
});
