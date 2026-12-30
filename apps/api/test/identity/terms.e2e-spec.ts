import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { API_PREFIX, configureApp } from '../../src/app.setup.js';
import { MailSender } from '../../src/common/mail/mail-sender.js';
import { AccountEmails } from '../../src/identity/account-emails.service.js';
import { SOCIAL_CONFIG } from '../../src/identity/social/social.tokens.js';
import { SOCIAL_FETCH, type SocialFetch } from '../../src/identity/social/social-providers.js';
import { TERMS_VERSION } from '../../src/identity/terms.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { cookieHeader, emailWith, FakeMailSender, setCookies, tokenOf } from './account-email-helpers.js';
import { concrete, servedRoutes } from '../fixtures/served-routes.js';

// The sweep calls every route twice; the global throttler (120 a minute) would answer 429.
const throttleLimit = process.env.THROTTLE_LIMIT;
process.env.THROTTLE_LIMIT = '1000000';
const { AppModule } = await import('../../src/app.module.js');
if (throttleLimit === undefined) delete process.env.THROTTLE_LIMIT;
else process.env.THROTTLE_LIMIT = throttleLimit;

const PREFIX = 'terms-';
const email = emailWith(PREFIX);
const PASS = 'lecture8';

/**
 * Google's and Facebook's token and profile endpoints, faked at the HTTP boundary (as in
 * `identity/social.e2e-spec.ts`): a code names the profile to answer. Never the network.
 */
const profiles = new Map<string, Record<string, unknown>>();
const fakeProviders: SocialFetch = (input, init) => {
  const url = new URL(input);
  const json = (value: unknown) => Promise.resolve(new Response(JSON.stringify(value), { status: 200 }));
  if (url.pathname.endsWith('/token') || url.pathname.endsWith('/oauth/access_token')) {
    const body = typeof init?.body === 'string' ? init.body : undefined;
    const code = (body ? new URLSearchParams(body) : url.searchParams).get('code') ?? '';
    return json({ access_token: `at:${code}` });
  }
  const bearer = String((init?.headers as Record<string, string> | undefined)?.authorization ?? '');
  return json(profiles.get(bearer.replace('Bearer at:', '')));
};

/**
 * The routes a signed-in account reaches before accepting: what the session needs, the acceptance
 * itself, and leaving instead (its own profile, which says how it proves who it is, and deletion).
 * Sign-out and renewal read the refresh cookie, not the session.
 */
const OPEN_BEFORE_ACCEPTING = ['DELETE /v1/me', 'GET /v1/auth/me', 'GET /v1/me', 'POST /v1/me/terms'];

/** The box ticked on the version shown, as the web sends it. */
const TICKED = { acceptTerms: true, termsVersion: TERMS_VERSION };
/** Versions the server does not serve: an older page, a newer one, a page that sends none. */
const OTHER_VERSIONS: [string, Record<string, unknown>][] = [
  ['an older version', { acceptTerms: true, termsVersion: '0' }],
  ['an unknown version', { acceptTerms: true, termsVersion: '99' }],
  ['no version (a page from before)', { acceptTerms: true }],
  ['a number instead of the version', { acceptTerms: true, termsVersion: Number(TERMS_VERSION) }],
];

describe('terms accepted at sign-up (story 13-03)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const mail = new FakeMailSender();
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    const creds = { clientId: 'test-client', clientSecret: 'test-secret' };
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailSender)
      .useValue(mail)
      .overrideProvider(SOCIAL_CONFIG)
      .useValue({ google: creds, facebook: creds })
      .overrideProvider(SOCIAL_FETCH)
      .useValue(fakeProviders)
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    const users = await prisma.user.findMany({
      where: { email: { startsWith: PREFIX, endsWith: '@example.com' } },
      select: { id: true },
    });
    const ids = users.map((u) => u.id);
    await prisma.session.deleteMany({ where: { userId: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
    await app.close();
  });

  const register = (body: Record<string, unknown>) => http().post('/v1/auth/register').send({ name: 'Lectrice', password: PASS, ...body });
  const stored = (address: string) =>
    prisma.user.findUnique({ where: { email: address }, select: { termsAcceptedAt: true, termsVersion: true } });
  const me = (cookie: string) => http().get('/v1/auth/me').set('Cookie', cookie);
  // A private route like any other: the cart stays closed until the terms are accepted.
  const account = (cookie: string) => http().get('/v1/cart').set('Cookie', cookie);
  const accept = (cookie: string, body: Record<string, unknown> = TICKED) =>
    http().post('/v1/me/terms').set('Cookie', cookie).send(body);

  /** The whole Google or Facebook round trip; the callback's answer. */
  async function comeBack(provider: 'google' | 'facebook', profile: Record<string, unknown>) {
    const left = await http().get(`/v1/auth/social/${provider}`).expect(302);
    const state = new URL(left.headers.location as string).searchParams.get('state')!;
    const code = `code-${randomUUID()}`;
    profiles.set(code, profile);
    return http().get(`/v1/auth/social/${provider}/callback`).query({ state, code }).set('Cookie', cookieHeader(left)).expect(302);
  }

  /** A first Google sign-in: the new account, not yet accepted, and its session. */
  async function firstGoogle(label: string): Promise<{ address: string; cookie: string }> {
    const address = email(label);
    const res = await comeBack('google', { sub: `g-${address}`, email: address, email_verified: true, name: 'Aïcha Ngono' });
    return { address, cookie: cookieHeader(res) };
  }

  const refused = (res: request.Response) => {
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('TERMS_NOT_ACCEPTED');
  };

  describe('sign-up by email', () => {
    it.each([
      ['no box', {}],
      ['the box unticked', { acceptTerms: false }],
      ['a string instead of a tick', { acceptTerms: 'true' }],
    ])('%s: 400 TERMS_REQUIRED and no account', async (_label, extra) => {
      const address = email('no-box');
      const res = await register({ email: address, ...extra }).expect(400);
      expect(res.body.error.code).toBe('TERMS_REQUIRED');
      expect(setCookies(res)).toEqual([]);
      expect(await stored(address)).toBeNull();
    });

    it('ticked: the version and its date are stored, and the session opens at once', async () => {
      const address = email('ticked');
      const before = Date.now();
      const res = await register({ email: address, ...TICKED }).expect(201);
      expect(res.body.termsAccepted).toBe(true);
      const row = (await stored(address))!;
      expect(row.termsVersion).toBe(TERMS_VERSION);
      expect(row.termsAcceptedAt!.getTime()).toBeGreaterThanOrEqual(before);
      await account(cookieHeader(res)).expect(200);
    });

    it.each(OTHER_VERSIONS)('%s: 409 TERMS_VERSION_CHANGED, no account, no session', async (_label, body) => {
      const address = email('other-version');
      const res = await register({ email: address, ...body }).expect(409);
      expect(res.body.error.code).toBe('TERMS_VERSION_CHANGED');
      expect(setCookies(res)).toEqual([]);
      expect(await stored(address)).toBeNull();
    });
  });

  it.each(OTHER_VERSIONS)('accepting %s: 409 TERMS_VERSION_CHANGED, nothing stored, still refused', async (_label, body) => {
    const { address, cookie } = await firstGoogle('other-accept');
    expect((await accept(cookie, body).expect(409)).body.error.code).toBe('TERMS_VERSION_CHANGED');
    expect(await stored(address)).toEqual({ termsAcceptedAt: null, termsVersion: null });
    refused(await account(cookie));
  });

  describe('sign-up by Google or Facebook', () => {
    it('Google: the new account is refused until it accepts, then unlocked', async () => {
      const { address, cookie } = await firstGoogle('google');
      expect(await stored(address)).toEqual({ termsAcceptedAt: null, termsVersion: null });
      expect((await me(cookie).expect(200)).body.termsAccepted).toBe(false);
      refused(await account(cookie));
      refused(await http().put(`/v1/cart/items/${randomUUID()}`).set('Cookie', cookie));
      expect((await accept(cookie, {}).expect(400)).body.error.code).toBe('TERMS_REQUIRED');
      expect((await accept(cookie, { acceptTerms: false }).expect(400)).body.error.code).toBe('TERMS_REQUIRED');
      refused(await account(cookie));

      await accept(cookie).expect(204);
      expect(await stored(address)).toMatchObject({ termsVersion: TERMS_VERSION, termsAcceptedAt: expect.any(Date) });
      expect((await me(cookie).expect(200)).body.termsAccepted).toBe(true);
      await account(cookie).expect(200);
    });

    it('Facebook (its address proven by email link): the same refusal, the same acceptance', async () => {
      const address = email('facebook');
      const back = await comeBack('facebook', { id: `f-${address}`, name: 'Paul Essomba' });
      const asked = await http().post('/v1/auth/social/email').set('Cookie', cookieHeader(back)).send({ email: address }).expect(202);
      // The mail leaves after the answer.
      await app.get(AccountEmails).idle();
      const token = tokenOf(mail.to(address).at(-1), '/complete-email');
      const done = await http().post('/v1/auth/social/email/confirm').set('Cookie', cookieHeader(asked)).send({ token }).expect(200);
      const cookie = cookieHeader(done);
      expect(await stored(address)).toEqual({ termsAcceptedAt: null, termsVersion: null });
      refused(await account(cookie));
      await accept(cookie).expect(204);
      await account(cookie).expect(200);
    });
  });

  describe('a new version of the terms', () => {
    it('an account that accepted an older one is asked again, and its new acceptance is stored', async () => {
      const address = email('bump');
      const cookie = cookieHeader(await register({ email: address, ...TICKED }).expect(201));
      const old = new Date('2026-01-01T00:00:00Z');
      await prisma.user.update({ where: { email: address }, data: { termsVersion: '0', termsAcceptedAt: old } });
      expect((await me(cookie).expect(200)).body.termsAccepted).toBe(false);
      refused(await account(cookie));
      await accept(cookie).expect(204);
      const row = (await stored(address))!;
      expect(row.termsVersion).toBe(TERMS_VERSION);
      expect(row.termsAcceptedAt!.getTime()).toBeGreaterThan(old.getTime());
      await account(cookie).expect(200);
    });

    it('accepting again keeps the date of the first acceptance of this version', async () => {
      const address = email('twice');
      const cookie = cookieHeader(await register({ email: address, ...TICKED }).expect(201));
      const first = (await stored(address))!.termsAcceptedAt;
      await accept(cookie).expect(204);
      expect((await stored(address))!.termsAcceptedAt).toEqual(first);
    });

    it('a newer acceptance (the version lowered again) still counts, and is never overwritten', async () => {
      const address = email('newer');
      const cookie = cookieHeader(await register({ email: address, ...TICKED }).expect(201));
      const newer = { termsVersion: String(Number(TERMS_VERSION) + 1), termsAcceptedAt: new Date('2026-02-02T00:00:00Z') };
      await prisma.user.update({ where: { email: address }, data: newer });
      expect((await me(cookie).expect(200)).body.termsAccepted).toBe(true);
      await account(cookie).expect(200);
      await accept(cookie).expect(204);
      expect(await stored(address)).toEqual(newer);
    });

    it('an ADMIN accepts like everyone: the guichet stays hidden until then', async () => {
      const { address, cookie } = await firstGoogle('admin');
      await prisma.user.update({ where: { email: address }, data: { role: 'ADMIN' } });
      await http().get('/v1/admin/ping').set('Cookie', cookie).expect(404);
      refused(await account(cookie));
      await accept(cookie).expect(204);
      const res = await http().get('/v1/admin/ping').set('Cookie', cookie).expect(403);
      expect(res.body.error.code).toBe('SECOND_FACTOR_REQUIRED');
    });
  });

  describe('what stays open', () => {
    it('public reading, renewing the session and signing out', async () => {
      const { cookie } = await firstGoogle('open');
      await http().get('/v1/sitemap/books').set('Cookie', cookie).expect(200);
      await http().get('/v1/stores').set('Cookie', cookie).expect(200);
      const renewed = await http().post('/v1/auth/refresh').set('Cookie', cookie).expect(200);
      expect(renewed.body.termsAccepted).toBe(false);
      await http().post('/v1/auth/logout').set('Cookie', cookieHeader(renewed)).expect(204);
    });

    it('deleting the account is open before accepting, after the same proof of identity, and erases the acceptance', async () => {
      const address = email('delete');
      const res = await register({ email: address, ...TICKED }).expect(201);
      const id = res.body.id as string;
      await prisma.user.update({ where: { id }, data: { termsVersion: '0' } });
      const cookie = cookieHeader(res);
      expect((await http().get('/v1/me').set('Cookie', cookie).expect(200)).body).toMatchObject({ hasPassword: true, providers: [] });
      const wrong = await http().delete('/v1/me').set('Cookie', cookie).send({ confirmation: 'SUPPRIMER', current: 'pas-le-bon' }).expect(400);
      expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
      await http().delete('/v1/me').set('Cookie', cookie).send({ confirmation: 'SUPPRIMER', current: PASS }).expect(204);
      const row = await prisma.user.findUniqueOrThrow({ where: { id }, select: { termsAcceptedAt: true, termsVersion: true, deletedAt: true } });
      expect(row).toEqual({ termsAcceptedAt: null, termsVersion: null, deletedAt: expect.any(Date) });
      await prisma.user.delete({ where: { id } });
    });

    it('a Google account that refuses is forgotten: name, email and provider id go, without ever accepting', async () => {
      const { address, cookie } = await firstGoogle('forget');
      const { id } = await prisma.user.findUniqueOrThrow({ where: { email: address }, select: { id: true } });
      expect((await http().get('/v1/me').set('Cookie', cookie).expect(200)).body).toMatchObject({ hasPassword: false, providers: ['google'] });
      // A sign-in of less than 10 minutes is the proof (as for any account without a password).
      await prisma.session.updateMany({ where: { userId: id }, data: { createdAt: new Date(Date.now() - 11 * 60_000) } });
      const stale = await http().delete('/v1/me').set('Cookie', cookie).send({ confirmation: 'SUPPRIMER' }).expect(403);
      expect(stale.body.error.code).toBe('REAUTH_REQUIRED');
      const again = cookieHeader(await comeBack('google', { sub: `g-${address}`, email: address, email_verified: true, name: 'Aïcha Ngono' }));
      await http().delete('/v1/me').set('Cookie', again).send({ confirmation: 'SUPPRIMER' }).expect(204);
      const row = await prisma.user.findUniqueOrThrow({
        where: { id },
        select: { name: true, email: true, termsVersion: true, socialAccounts: { select: { id: true } } },
      });
      expect(row).toEqual({ name: 'Compte supprimé', email: `deleted-${id}@deleted.invalid`, termsVersion: null, socialAccounts: [] });
      await prisma.user.delete({ where: { id } });
    });
  });

  it('every served route that needs a session refuses an account that has not accepted, but the four open before it', async () => {
    const { cookie } = await firstGoogle('sweep');
    const open: string[] = [];
    let behindSession = 0;
    // The root routes (the provider's webhooks) are proven by a signature, never by a session.
    for (const route of servedRoutes(app).filter((r) => r.path.startsWith(`/${API_PREFIX}/`))) {
      const method = (route.method ?? 'GET').toLowerCase() as 'get';
      const path = concrete(route.path);
      const name = `${route.method ?? 'ALL'} ${route.path}`;
      // Renewal and sign-out live on the refresh cookie: not behind the session guard.
      if (path === `/${API_PREFIX}/auth/refresh`) continue;
      const anonymous = await http()[method](path).catch((error: Error) => {
        throw new Error(`${name}, signed out: ${error.message}`);
      });
      if (anonymous.status !== 401 || anonymous.body.error?.code !== 'UNAUTHENTICATED') continue;
      behindSession += 1;
      const res = await http()[method](path)
        .set('Cookie', cookie)
        .catch((error: Error) => {
          throw new Error(`${name}: ${error.message}`);
        });
      if (!(res.status === 403 && res.body.error?.code === 'TERMS_NOT_ACCEPTED')) open.push(name);
    }
    expect(behindSession).toBeGreaterThan(50);
    expect(open.sort()).toEqual([...OPEN_BEFORE_ACCEPTING].sort());
  });
});
