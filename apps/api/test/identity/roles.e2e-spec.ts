import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { grantRole } from '../../src/identity/scripts/grant-role.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import type { UserRole } from '../../src/identity/public/index.js';
import { proveSecondFactor } from '../fixtures/second-factor.js';
import { TERMS_VERSION } from '../../src/identity/terms.js';

const READER_PASS = 'lecture8';
/** This file's own prefix: test files sharing the database clean up only their own users. */
const PREFIX = 'roles-';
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

/** The `name=value` pairs a response sets, ready to send back as a `Cookie` header. */
function cookieHeader(res: request.Response): string {
  return setCookies(res)
    .map((c) => c.split(';')[0])
    .join('; ');
}

describe('roles (rule C3): the API decides who reaches the seller and admin spaces', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  /** A signed-in account with `role`, and the cookies of its session. */
  async function signedIn(label: string, role: UserRole) {
    const address = email(label);
    const res = await http()
      .post('/v1/auth/register')
      .send({ name: label, email: address, password: READER_PASS, acceptTerms: true, termsVersion: TERMS_VERSION })
      .expect(201);
    if (role !== 'READER') {
      const user = await prisma.user.update({
        where: { email: address },
        // An admin's address is confirmed, or `@Roles('ADMIN')` refuses it (story 02-04).
        data: { role, ...(role === 'ADMIN' && { emailVerifiedAt: new Date() }) },
      });
      // And its session holds the second factor (story 10-07; second-factor.e2e-spec.ts tests the codes).
      if (role === 'ADMIN') await proveSecondFactor(prisma, user.id);
    }
    return { email: address, cookie: cookieHeader(res) };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = configureApp(moduleRef.createNestApplication());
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

  it('reader is forbidden, anonymous unauthorised; the admin space is a 404 to both (story 10-07)', async () => {
    const reader = await signedIn('reader', 'READER');
    const hidden = await http()
      .get('/v1/admin/ping')
      .set('Cookie', reader.cookie)
      .expect(404);
    expect(hidden.body.error.code).toBe('NOT_FOUND');
    await http()
      .get('/v1/seller/ping')
      .set('Cookie', reader.cookie)
      .expect(403);

    const anonymous = await http().get('/v1/admin/ping').expect(404);
    expect(anonymous.body.error.code).toBe('NOT_FOUND');
    await http().get('/v1/seller/ping').expect(401);
  });

  it('admin reaches admin and seller', async () => {
    const admin = await signedIn('admin', 'ADMIN');
    const res = await http()
      .get('/v1/admin/ping')
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(res.body).toEqual({ role: 'ADMIN' });
    await http().get('/v1/seller/ping').set('Cookie', admin.cookie).expect(200);
  });

  it('seller reaches seller only', async () => {
    const seller = await signedIn('seller', 'SELLER');
    const res = await http()
      .get('/v1/seller/ping')
      .set('Cookie', seller.cookie)
      .expect(200);
    expect(res.body).toEqual({ role: 'SELLER' });
    await http().get('/v1/admin/ping').set('Cookie', seller.cookie).expect(404);
  });

  it('admin:grant opens the admin space at the next request, and refuses an unknown email', async () => {
    const reader = await signedIn('promoted', 'READER');
    await http().get('/v1/admin/ping').set('Cookie', reader.cookie).expect(404);

    // Signed up by email, not yet confirmed: ADMIN is refused.
    const refused = await grantRole(
      prisma,
      reader.email.toUpperCase(),
      'ADMIN',
    );
    expect(refused).toMatchObject({ ok: false, reason: 'unverified-email' });
    await http().get('/v1/admin/ping').set('Cookie', reader.cookie).expect(404);

    // Confirmed (the link of story 02-04), the grant goes through.
    await prisma.user.update({
      where: { email: reader.email },
      data: { emailVerifiedAt: new Date() },
    });
    const granted = await grantRole(
      prisma,
      reader.email.toUpperCase(),
      'ADMIN',
    );
    expect(granted).toMatchObject({
      ok: true,
      account: { id: expect.any(String), emailVerifiedAt: expect.any(Date) },
    });
    // A new ADMIN enrols at their first visit (story 10-07): the guichet asks the second factor first.
    const ask = await http().get('/v1/admin/ping').set('Cookie', reader.cookie).expect(403);
    expect(ask.body.error.code).toBe('SECOND_FACTOR_REQUIRED');
    await proveSecondFactor(prisma, granted.ok ? granted.account.id : '');
    await http().get('/v1/admin/ping').set('Cookie', reader.cookie).expect(200);

    // seller:grant on this admin would lower the role: refused without the explicit flag.
    expect(await grantRole(prisma, reader.email, 'SELLER')).toMatchObject({
      ok: false,
      reason: 'downgrade',
      account: { role: 'ADMIN' },
    });
    await http().get('/v1/admin/ping').set('Cookie', reader.cookie).expect(200);

    const before = await prisma.user.count({ where: { role: 'ADMIN' } });
    expect(await grantRole(prisma, email('nobody'), 'ADMIN')).toEqual({
      ok: false,
      reason: 'unknown-email',
    });
    expect(await prisma.user.count({ where: { role: 'ADMIN' } })).toBe(before);
  });

  it('demoted admin refused after refresh, and already on the next request', async () => {
    const admin = await signedIn('demoted', 'ADMIN');
    await http().get('/v1/admin/ping').set('Cookie', admin.cookie).expect(200);

    await prisma.user.update({
      where: { email: admin.email },
      data: { role: 'READER' },
    });
    // The role is read from the database on each guarded request: the access token
    // still valid for 15 minutes carries no role the guard trusts.
    await http().get('/v1/admin/ping').set('Cookie', admin.cookie).expect(404);

    const refreshed = await http()
      .post('/v1/auth/refresh')
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(refreshed.body.role).toBe('READER');
    await http()
      .get('/v1/admin/ping')
      .set('Cookie', cookieHeader(refreshed))
      .expect(404);
  });

  it('an admin whose email is not confirmed is refused like a reader, on admin and seller routes', async () => {
    const admin = await signedIn('unconfirmed', 'ADMIN');
    await prisma.user.update({
      where: { email: admin.email },
      data: { emailVerifiedAt: null },
    });
    const res = await http()
      .get('/v1/admin/ping')
      .set('Cookie', admin.cookie)
      .expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    await http().get('/v1/seller/ping').set('Cookie', admin.cookie).expect(403);
  });

  it('a deleted account is refused by the role guard, even with a valid token', async () => {
    const admin = await signedIn('deleted', 'ADMIN');
    await prisma.user.update({
      where: { email: admin.email },
      data: { deletedAt: new Date() },
    });
    await http().get('/v1/admin/ping').set('Cookie', admin.cookie).expect(404);
    await http().get('/v1/seller/ping').set('Cookie', admin.cookie).expect(401);
  });
});
