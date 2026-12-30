import { createHash } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { MailSender } from '../../src/common/mail/mail-sender.js';
import { AccountEmails } from '../../src/identity/account-emails.service.js';
import { AuthService } from '../../src/identity/auth.service.js';
import { readIdentityConfig } from '../../src/identity/identity.config.js';
import { IDENTITY_CONFIG } from '../../src/identity/identity.tokens.js';
import { SocialAccounts } from '../../src/identity/social/social-accounts.service.js';
import { seal } from '../../src/identity/social/social-cookies.js';
import { SOCIAL_CONFIG, SOCIAL_COOKIE_KEY } from '../../src/identity/social/social.tokens.js';
import { SOCIAL_FETCH, type SocialFetch } from '../../src/identity/social/social-providers.js';
import { SessionStore } from '../../src/identity/session.store.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { cookieHeader, emailWith, FakeMailSender, nextIp, setCookies, tokenOf } from './account-email-helpers.js';
import { TERMS_VERSION } from '../../src/identity/terms.js';

const PREFIX = 'social-';
const email = emailWith(PREFIX);
/** An address Google is the authority for: it may link an existing account directly. */
const gmail = (label: string) => email(label).replace(/@example\.com$/, '@gmail.com');
const PASS = 'lecture8';
const PROOF = process.env.EDGE_PROXY_SECRET!;
const WEB = 'http://localhost:3000';

type Profile = Record<string, unknown>;

/**
 * Google's and Facebook's token and profile endpoints, faked at the HTTP boundary: a
 * code names the profile to answer. Records every call; never reaches the network.
 */
class FakeProviders {
  readonly profiles = new Map<string, Profile>();
  readonly calls: { url: URL; body?: string }[] = [];
  refuseToken = false;
  private readonly spent = new Set<string>();
  private n = 0;

  /** A fresh code that will answer `profile`. */
  code(profile: Profile): string {
    const code = `code-${(this.n += 1)}`;
    this.profiles.set(code, profile);
    return code;
  }

  readonly fetch: SocialFetch = (input, init) => {
    const url = new URL(input);
    const body = typeof init?.body === 'string' ? init.body : undefined;
    this.calls.push({ url, body });
    const json = (status: number, value: unknown) => Promise.resolve(new Response(JSON.stringify(value), { status }));
    if (url.pathname.endsWith('/token') || url.pathname.endsWith('/oauth/access_token')) {
      if (this.refuseToken) return json(400, { error: 'invalid_grant' });
      const code = (body ? new URLSearchParams(body) : url.searchParams).get('code') ?? '';
      // Single use, as at Google and Facebook: a replayed code is refused.
      if (!this.profiles.has(code) || this.spent.has(code)) return json(400, { error: 'invalid_grant' });
      this.spent.add(code);
      return json(200, { access_token: `at:${code}` });
    }
    const bearer = String((init?.headers as Record<string, string> | undefined)?.authorization ?? '');
    const profile = this.profiles.get(bearer.replace('Bearer at:', ''));
    return profile ? json(200, profile) : json(401, { error: 'invalid_token' });
  };
}

/** The site answers on two origins (apex and www, or a preview): the provider must come back to the one clicked. */
const SECOND_ORIGIN = 'https://www.binah.example';

async function appWith(config: object, providers: FakeProviders, mail: FakeMailSender): Promise<INestApplication> {
  const identity = readIdentityConfig({ ...process.env, FRONTEND_URL: `${WEB},${SECOND_ORIGIN}` });
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(IDENTITY_CONFIG)
    .useValue(identity)
    .overrideProvider(MailSender)
    .useValue(mail)
    .overrideProvider(SOCIAL_CONFIG)
    .useValue(config)
    .overrideProvider(SOCIAL_FETCH)
    .useValue(providers.fetch)
    .compile();
  const app = configureApp(moduleRef.createNestApplication());
  await app.init();
  return app;
}

const cookieNamed = (res: request.Response, name: string) =>
  setCookies(res).find((c) => c.startsWith(`${name}=`))?.split(';')[0];
/** The `social_state_<id>` cookie a start sets (one per sign-in started). */
const stateSetCookie = (res: request.Response) => setCookies(res).find((c) => c.startsWith('social_state_'));
/** The expiry sealed inside a flow cookie (`base64url(json).mac`). */
const sealedExp = (cookie: string) =>
  (JSON.parse(Buffer.from(cookie.split('=')[1]!.split('.')[0]!, 'base64url').toString()) as { exp: number }).exp;

describe('sign in with Google or Facebook (story 02-05)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const mail = new FakeMailSender();
  const providers = new FakeProviders();
  const http = () => request(app.getHttpServer());
  const creds = { clientId: 'test-client', clientSecret: 'test-secret' };

  /** Leaves for the provider: its address, and the browser's state cookie. */
  async function start(provider: 'google' | 'facebook', next?: string, host?: string, held?: string) {
    let req = http()
      .get(`/v1/auth/social/${provider}`)
      .query(next === undefined ? {} : { next });
    if (host) req = req.set('x-forwarded-host', host);
    if (held) req = req.set('Cookie', held);
    const res = await req.expect(302);
    const location = new URL(res.headers.location as string);
    const cookie = stateSetCookie(res)?.split(';')[0];
    expect(cookie).toBeDefined();
    return { location, state: location.searchParams.get('state')!, cookie: cookie!, res };
  }

  /** The whole round trip: start, then the provider's redirect back with `profile`. */
  async function signInWith(provider: 'google' | 'facebook', profile: Profile, next?: string) {
    return signInWithCookie(provider, profile, undefined, next);
  }

  /** The same, from a browser that already holds `cookie` (another session). */
  async function signInWithCookie(provider: 'google' | 'facebook', profile: Profile, cookie: string | undefined, next?: string) {
    const s = await start(provider, next);
    return http()
      .get(`/v1/auth/social/${provider}/callback`)
      .query({ state: s.state, code: providers.code(profile) })
      .set('Cookie', cookie ? `${cookie}; ${s.cookie}` : s.cookie)
      .expect(302);
  }

  const register = (address: string) =>
    http().post('/v1/auth/register').send({ name: 'Lectrice', email: address, password: PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
  const login = (address: string, password = PASS) => http().post('/v1/auth/login').send({ email: address, password });
  const me = (cookie: string) => http().get('/v1/auth/me').set('Cookie', cookie);
  const googleProfile = (address: string, extra: Profile = {}) => ({
    sub: `g-${address}`,
    email: address,
    email_verified: true,
    name: 'Aïcha Ngono',
    ...extra,
  });

  beforeAll(async () => {
    app = await appWith({ google: creds, facebook: creds }, providers, mail);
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

  beforeEach(() => {
    providers.refuseToken = false;
  });

  describe('leaving for the provider', () => {
    it('sends Google a random state, an S256 PKCE challenge and the callback of the web origin', async () => {
      const first = await start('google', '/books/x');
      const second = await start('google', '/books/x');
      expect(first.location.origin + first.location.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
      expect(first.location.searchParams.get('redirect_uri')).toBe(`${WEB}/api/v1/auth/social/google/callback`);
      expect(first.location.searchParams.get('code_challenge_method')).toBe('S256');
      expect(first.state).toMatch(/^[\w-]{43}$/);
      expect(first.state).not.toBe(second.state);
      // The state cookie: httpOnly, Lax, on the social routes only, 10 minutes.
      const raw = stateSetCookie(first.res)!;
      expect(raw.startsWith(`social_state_${first.state.slice(0, 16)}=`)).toBe(true);
      expect(raw).toMatch(/HttpOnly/i);
      expect(raw).toMatch(/SameSite=Lax/i);
      expect(raw).toMatch(/Path=\/api\/v1\/auth\/social(;|$)/);
      expect(raw).toMatch(/Max-Age=600/);
      // Nothing readable in it: no state, no verifier, no next in clear.
      expect(first.cookie).not.toContain(first.state);
    });

    it('the code is exchanged with the verifier whose hash was the challenge', async () => {
      const s = await start('google');
      const code = providers.code(googleProfile(email('pkce')));
      await http().get('/v1/auth/social/google/callback').query({ state: s.state, code }).set('Cookie', s.cookie).expect(302);
      const exchange = [...providers.calls].reverse().find((c) => c.url.pathname.endsWith('/token'))!;
      const verifier = new URLSearchParams(exchange.body).get('code_verifier')!;
      expect(createHash('sha256').update(verifier).digest('base64url')).toBe(s.location.searchParams.get('code_challenge'));
      expect(new URLSearchParams(exchange.body).get('redirect_uri')).toBe(`${WEB}/api/v1/auth/social/google/callback`);
    });

    it('comes back to the origin the reader clicked on, if it is one of the site; any other host gets the first', async () => {
      const www = await start('google', undefined, 'www.binah.example');
      expect(www.location.searchParams.get('redirect_uri')).toBe(`${SECOND_ORIGIN}/api/v1/auth/social/google/callback`);
      const code = providers.code(googleProfile(email('www')));
      await http().get('/v1/auth/social/google/callback').query({ state: www.state, code }).set('Cookie', www.cookie).expect(302);
      const exchange = [...providers.calls].reverse().find((c) => c.url.pathname.endsWith('/token'))!;
      expect(new URLSearchParams(exchange.body).get('redirect_uri')).toBe(`${SECOND_ORIGIN}/api/v1/auth/social/google/callback`);
      const evil = await start('google', undefined, 'evil.example');
      expect(evil.location.searchParams.get('redirect_uri')).toBe(`${WEB}/api/v1/auth/social/google/callback`);
    });

    it('every answer setting a flow or session cookie is no-store', async () => {
      const s = await start('google');
      expect(s.res.headers['cache-control']).toBe('no-store');
      const res = await http()
        .get('/v1/auth/social/google/callback')
        .query({ state: s.state, code: providers.code(googleProfile(email('nostore'))) })
        .set('Cookie', s.cookie)
        .expect(302);
      expect(res.headers['cache-control']).toBe('no-store');
    });

    it('an unknown provider is a 404', async () => {
      await http().get('/v1/auth/social/twitter').expect(404);
      await http().get('/v1/auth/social/twitter/callback').expect(404);
    });

    it('lists the configured providers', async () => {
      const res = await http().get('/v1/auth/providers').expect(200);
      expect(res.body).toEqual({ providers: ['google', 'facebook'] });
    });
  });

  describe('find, link or create', () => {
    it('AC1: a verified email unknown to Binah creates an account without password, signed in, sent to next', async () => {
      const address = email('new');
      const res = await signInWith('google', googleProfile(address), '/books/le-ventre?from=search');
      expect(res.headers.location).toBe('/books/le-ventre?from=search');
      const cookie = cookieHeader(res);
      expect(cookie).toMatch(/access_token=/);
      expect(cookie).toMatch(/refresh_token=/);
      expect(cookie).toMatch(/signed_in=1/);
      const user = await prisma.user.findUniqueOrThrow({ where: { email: address }, include: { socialAccounts: true } });
      expect(user.passwordHash).toBeNull();
      expect(user.emailVerifiedAt).not.toBeNull();
      expect(user.name).toBe('Aïcha Ngono');
      expect(user.socialAccounts).toMatchObject([{ provider: 'google', providerUserId: `g-${address}` }]);
      const who = await me(cookie).expect(200);
      expect(who.body).toMatchObject({ email: address, emailVerified: true });
    });

    it('signing in with Google over another session revokes that session', async () => {
      const other = await register(email('previous'));
      const res = await signInWithCookie('google', googleProfile(email('replacing')), cookieHeader(other));
      await me(cookieHeader(res)).expect(200);
      const refresh = setCookies(other).find((c) => c.startsWith('refresh_token='))!.split(';')[0]!;
      await http().post('/v1/auth/refresh').set('Cookie', refresh).expect(401);
    });

    it('a known provider account signs the same user in again, whatever its email says now', async () => {
      const address = email('again');
      await signInWith('google', googleProfile(address));
      const res = await signInWith('google', googleProfile(address, { email: email('changed') }));
      expect((await me(cookieHeader(res)).expect(200)).body.email).toBe(address);
      expect(await prisma.user.count({ where: { email: { startsWith: `${PREFIX}changed` } } })).toBe(0);
    });

    it('AC2: an existing account with the same verified Gmail address is linked, not duplicated, and signed in', async () => {
      const address = gmail('existing');
      await register(address);
      const before = await prisma.user.findUniqueOrThrow({ where: { email: address } });

      const res = await signInWith('google', googleProfile(address));
      expect(res.headers.location).toBe('/');
      expect(await prisma.user.count({ where: { email: address } })).toBe(1);
      const after = await prisma.user.findUniqueOrThrow({ where: { email: address }, include: { socialAccounts: true } });
      expect(after.id).toBe(before.id);
      expect(after.socialAccounts).toHaveLength(1);
      expect((await me(cookieHeader(res)).expect(200)).body.id).toBe(before.id);
    });

    it('linking clears a password set before the address was proven, and revokes its sessions', async () => {
      // Someone signed up with the address first (never confirmed); the owner arrives with Google.
      const address = gmail('squatted');
      const squatter = await register(address);
      const res = await signInWith('google', googleProfile(address));

      const user = await prisma.user.findUniqueOrThrow({ where: { email: address } });
      expect(user.passwordHash).toBeNull();
      expect(user.credentialsChangedAt).not.toBeNull();
      await login(address).expect(401);
      // The squatter's session is gone: its access token is refused, its refresh too.
      await me(cookieHeader(squatter)).expect(401);
      const refresh = setCookies(squatter).find((c) => c.startsWith('refresh_token='))!.split(';')[0]!;
      await http().post('/v1/auth/refresh').set('Cookie', refresh).expect(401);
      // The owner's fresh session works (it waited out credentialsChangedAt).
      await me(cookieHeader(res)).expect(200);
      // And the owner is told, at the address now proven.
      await app.get(AccountEmails).idle();
      expect(mail.to(address).map((m) => m.subject)).toContain('Votre compte s’ouvre désormais avec Google');
    });

    it('an account opened by Google has no password: signing in again sends no notice', async () => {
      const address = email('nopassword');
      await signInWith('google', googleProfile(address));
      await signInWith('google', googleProfile(address));
      await app.get(AccountEmails).idle();
      expect(mail.to(address)).toHaveLength(0);
    });

    it('two first sign-ins of one Google account at once both sign in, one account, one link', async () => {
      for (const label of ['race-new', 'race-existing']) {
        const address = gmail(label);
        if (label === 'race-existing') await register(address);
        const [a, b] = await Promise.all([start('google'), start('google')]);
        const profile = googleProfile(address);
        const results = await Promise.all(
          [a, b].map((s) =>
            http().get('/v1/auth/social/google/callback').query({ state: s.state, code: providers.code(profile) }).set('Cookie', s.cookie),
          ),
        );
        expect(results.map((r) => r.headers.location)).toEqual(['/', '/']);
        expect(await prisma.user.count({ where: { email: address } })).toBe(1);
        expect(await prisma.socialAccount.count({ where: { providerUserId: profile.sub } })).toBe(1);
      }
    });

    it('AC3: an unverified email matching an account never links: sign in with the password first', async () => {
      const address = email('unverified');
      await register(address);
      const res = await signInWith('google', googleProfile(address, { email_verified: false }), '/cart');
      expect(res.headers.location).toBe('/login?next=%2Fcart&social=email_exists&social_provider=google');
      expect(cookieNamed(res, 'access_token')).toBeUndefined();
      const user = await prisma.user.findUniqueOrThrow({ where: { email: address }, include: { socialAccounts: true } });
      expect(user.socialAccounts).toHaveLength(0);
      expect(user.passwordHash).not.toBeNull();
      await login(address).expect(200);
    });

    it('a Facebook email is never trusted to link an existing account', async () => {
      const address = email('fb-existing');
      await register(address);
      const res = await signInWith('facebook', { id: `f-${address}`, email: address, name: 'X' });
      expect(res.headers.location).toBe('/login?social=email_exists&social_provider=facebook');
      expect(await prisma.socialAccount.count({ where: { providerUserId: `f-${address}` } })).toBe(0);
    });

    it('a Workspace address whose hd is its domain links an existing account directly', async () => {
      const address = email('workspace');
      await register(address);
      const res = await signInWith('google', googleProfile(address, { hd: 'example.com' }));
      expect(res.headers.location).toBe('/');
      const user = await prisma.user.findUniqueOrThrow({ where: { email: address }, include: { socialAccounts: true } });
      expect(user.socialAccounts).toHaveLength(1);
      expect(user.passwordHash).toBeNull();
    });

    it('a verified address Google is not the authority for never links an existing account at once: the inbox proves it first', async () => {
      const address = email('not-authoritative');
      const owner = await register(address);
      // An hd naming another domain changes nothing.
      const res = await signInWith('google', googleProfile(address, { hd: 'other.example' }));
      expect(res.headers.location).toBe('/complete-email?provider=google');
      expect(cookieNamed(res, 'access_token')).toBeUndefined();
      const untouched = await prisma.user.findUniqueOrThrow({ where: { email: address }, include: { socialAccounts: true } });
      expect(untouched.passwordHash).not.toBeNull();
      expect(untouched.socialAccounts).toHaveLength(0);
      await login(address).expect(200);
      const refresh = setCookies(owner).find((c) => c.startsWith('refresh_token='))!.split(';')[0]!;
      await http().post('/v1/auth/refresh').set('Cookie', refresh).expect(200);
      // The address Google gave is offered on the page, then proven by the link, in this browser.
      const pending = cookieNamed(res, 'social_pending')!;
      expect((await http().get('/v1/auth/social/pending').set('Cookie', pending).expect(200)).body).toEqual({
        provider: 'google',
        email: address,
      });
      const asked = await http()
        .post('/v1/auth/social/email')
        .set('x-binah-client-ip', nextIp())
        .set('x-binah-edge', PROOF)
        .set('Cookie', pending)
        .send({ email: address })
        .expect(202);
      await app.get(AccountEmails).idle();
      const token = tokenOf(mail.to(address).filter((m) => m.subject.startsWith('Terminer')).at(-1), '/complete-email');
      await http().post('/v1/auth/social/email/confirm').set('Cookie', cookieNamed(asked, 'social_pending')!).send({ token }).expect(200);
      const linked = await prisma.user.findUniqueOrThrow({ where: { email: address }, include: { socialAccounts: true } });
      expect(linked.socialAccounts).toMatchObject([{ provider: 'google', providerUserId: `g-${address}` }]);
      expect(linked.passwordHash).toBeNull();
    });

    it('a verified address Google is not the authority for still creates a new account directly', async () => {
      const address = email('new-elsewhere');
      const res = await signInWith('google', googleProfile(address));
      expect(res.headers.location).toBe('/');
      expect(await prisma.user.count({ where: { email: address } })).toBe(1);
    });

    it('an account that already has another Google account is refused: no silent switch', async () => {
      const address = gmail('two-googles');
      await signInWith('google', googleProfile(address, { sub: 'g-first' + address }));
      const res = await signInWith('google', googleProfile(address, { sub: 'g-second' + address }));
      expect(res.headers.location).toBe('/login?social=already_linked&social_provider=google');
      expect(cookieNamed(res, 'access_token')).toBeUndefined();
      expect(await prisma.socialAccount.count({ where: { providerUserId: 'g-second' + address } })).toBe(0);
    });

    it('a deleted account linked to the provider is not signed in', async () => {
      const address = email('deleted');
      await signInWith('google', googleProfile(address));
      await prisma.user.update({ where: { email: address }, data: { deletedAt: new Date() } });
      const res = await signInWith('google', googleProfile(address));
      expect(res.headers.location).toBe('/login?social=failed&social_provider=google');
    });

    it('a sign-in right after a password reset waits out credentialsChangedAt: its token is accepted', async () => {
      const address = email('after-reset');
      await signInWith('google', googleProfile(address));
      const changedAt = new Date(Math.ceil(Date.now() / 1000) * 1000);
      await prisma.user.update({ where: { email: address }, data: { credentialsChangedAt: changedAt } });
      const res = await signInWith('google', googleProfile(address));
      await me(cookieHeader(res)).expect(200);
    });

    it('a password reset committed while the session is created revokes it: no session survives', async () => {
      const address = email('racing-reset');
      await signInWith('google', googleProfile(address));
      // The reset lands after the account was read, while its session is being created.
      const user = await prisma.user.findUniqueOrThrow({ where: { email: address } });
      const s = await start('google');
      const code = providers.code(googleProfile(address));
      const liveSessions = () => prisma.session.count({ where: { userId: user.id, revokedAt: null } });
      const before = await liveSessions();
      const store = app.get(SessionStore);
      const label = store.labelDevice.bind(store);
      const racing = vi.spyOn(store, 'labelDevice').mockImplementationOnce(async (...args) => {
        await prisma.user.update({
          where: { id: user.id },
          data: { credentialsChangedAt: new Date(Math.ceil(Date.now() / 1000) * 1000) },
        });
        return label(...args);
      });
      const res = await http().get('/v1/auth/social/google/callback').query({ state: s.state, code }).set('Cookie', s.cookie).expect(302);
      expect(racing).toHaveBeenCalledTimes(1);
      racing.mockRestore();
      expect(res.headers.location).toBe('/login?social=failed&social_provider=google');
      expect(cookieNamed(res, 'access_token')).toBeUndefined();
      expect(await liveSessions()).toBe(before);
    });

    it('the « password removed » notice goes out even when the sign-in after the link fails', async () => {
      const address = gmail('notice-race');
      await register(address);
      const user = await prisma.user.findUniqueOrThrow({ where: { email: address } });
      const store = app.get(SessionStore);
      const label = store.labelDevice.bind(store);
      const racing = vi.spyOn(store, 'labelDevice').mockImplementationOnce(async (...args) => {
        await prisma.user.update({
          where: { id: user.id },
          data: { credentialsChangedAt: new Date(Math.ceil(Date.now() / 1000) * 1000 + 1000) },
        });
        return label(...args);
      });
      const res = await signInWith('google', googleProfile(address));
      racing.mockRestore();
      expect(res.headers.location).toBe('/login?social=failed&social_provider=google');
      expect((await prisma.user.findUniqueOrThrow({ where: { email: address } })).passwordHash).toBeNull();
      await app.get(AccountEmails).idle();
      expect(mail.to(address).map((m) => m.subject)).toContain('Votre compte s’ouvre désormais avec Google');
    });
  });

  describe('failures land on /login with a reason, never an error page', () => {
    it('AC4: a state that does not match the cookie is refused before any provider call', async () => {
      const s = await start('google', '/cart');
      const calls = providers.calls.length;
      const res = await http()
        .get('/v1/auth/social/google/callback')
        // Same cookie name (first 16 characters), different state: the cookie is found, the state refused.
        .query({ state: `${s.state.slice(0, 16)}${'z'.repeat(27)}`, code: providers.code(googleProfile(email('forged'))) })
        .set('Cookie', s.cookie)
        .expect(302);
      expect(res.headers.location).toBe('/login?next=%2Fcart&social=failed&social_provider=google');
      expect(providers.calls.length).toBe(calls);
      expect(cookieNamed(res, 'access_token')).toBeUndefined();
      // The state cookie is spent either way.
      expect(stateSetCookie(res)).toMatch(/Expires=Thu, 01 Jan 1970|Max-Age=0/i);
    });

    it('a malformed state finds no cookie and is refused', async () => {
      const s = await start('google');
      const forged = 'forged-state';
      const res = await http()
        .get('/v1/auth/social/google/callback')
        .query({ state: forged, code: providers.code(googleProfile(email('forged2'))) })
        .set('Cookie', s.cookie)
        .expect(302);
      expect(res.headers.location).toBe('/login?social=failed&social_provider=google');
    });

    it('a forged error with a wrong state says « failed », never « cancelled »', async () => {
      const s = await start('google');
      const res = await http()
        .get('/v1/auth/social/google/callback')
        .query({ state: s.state.slice(0, 16) + 'y'.repeat(27), error: 'access_denied' })
        .set('Cookie', s.cookie)
        .expect(302);
      expect(res.headers.location).toBe('/login?social=failed&social_provider=google');
    });

    it('a Facebook cancel comes back without state (Meta\'s documented URL): « cancelled » for this browser\'s sign-in', async () => {
      const s = await start('facebook', '/cart');
      const res = await http()
        .get('/v1/auth/social/facebook/callback')
        .query({ error_reason: 'user_denied', error: 'access_denied', error_description: 'Permissions error.' })
        .set('Cookie', s.cookie)
        .expect(302);
      expect(res.headers.location).toBe('/login?next=%2Fcart&social=cancelled&social_provider=facebook');
      expect(stateSetCookie(res)).toMatch(/Expires=Thu, 01 Jan 1970|Max-Age=0/i);
      // Without a sign-in started in this browser, the same URL is a failure.
      const alone = await http().get('/v1/auth/social/facebook/callback').query({ error: 'access_denied' }).expect(302);
      expect(alone.headers.location).toBe('/login?social=failed&social_provider=facebook');
    });

    it('two sign-ins started in two tabs do not overwrite each other: both callbacks succeed', async () => {
      const first = await start('google', '/a');
      const second = await start('google', '/b');
      const both = `${first.cookie}; ${second.cookie}`;
      const callbackOf = (s: typeof first, label: string) =>
        http()
          .get('/v1/auth/social/google/callback')
          .query({ state: s.state, code: providers.code(googleProfile(email(label))) })
          .set('Cookie', both)
          .expect(302);
      expect((await callbackOf(first, 'tab1')).headers.location).toBe('/a');
      expect((await callbackOf(second, 'tab2')).headers.location).toBe('/b');
    });

    it('repeated starts keep only the newest 3 state cookies: older ones are expired', async () => {
      const held: string[] = [];
      for (let i = 0; i < 3; i += 1) {
        held.push((await start('google', `/tap-${i}`, undefined, held.join('; ') || undefined)).cookie);
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      const fourth = await start('google', '/tap-3', undefined, held.join('; '));
      const cleared = setCookies(fourth.res).filter((c) => /Expires=Thu, 01 Jan 1970|Max-Age=0/i.test(c));
      expect(cleared.map((c) => c.split('=')[0])).toEqual([held[0]!.split('=')[0]]);
    });

    it('a next too long for a state cookie goes home', async () => {
      const long = `/search?q=${'a'.repeat(600)}`;
      const s = await start('google', long);
      expect(stateSetCookie(s.res)!.length).toBeLessThan(1200);
      const res = await http()
        .get('/v1/auth/social/google/callback')
        .query({ state: s.state, code: providers.code(googleProfile(email('long-next'))) })
        .set('Cookie', s.cookie)
        .expect(302);
      expect(res.headers.location).toBe('/');
    });

    it('revoking the previous session is best effort: its failure still signs in and redirects', async () => {
      const other = await register(email('logout-fails'));
      const auth = app.get(AuthService);
      const failing = vi.spyOn(auth, 'logout').mockRejectedValueOnce(new Error('connection lost'));
      const res = await signInWithCookie('google', googleProfile(email('logout-fails-new')), cookieHeader(other));
      expect(failing).toHaveBeenCalledTimes(1);
      failing.mockRestore();
      expect(res.headers.location).toBe('/');
      await me(cookieHeader(res)).expect(200);
    });

    it('a replayed callback (same cookie, spent code) fails: the provider refuses a spent code', async () => {
      const s = await start('google');
      const code = providers.code(googleProfile(email('replay')));
      const once = () => http().get('/v1/auth/social/google/callback').query({ state: s.state, code }).set('Cookie', s.cookie).expect(302);
      expect((await once()).headers.location).toBe('/');
      expect((await once()).headers.location).toBe('/login?social=failed&social_provider=google');
    });

    it('no state cookie (another browser, a forged link) is refused', async () => {
      const s = await start('google');
      const res = await http().get('/v1/auth/social/google/callback').query({ state: s.state, code: providers.code(googleProfile(email('nocookie'))) }).expect(302);
      expect(res.headers.location).toBe('/login?social=failed&social_provider=google');
    });

    it('a Google state cookie does not serve the Facebook callback', async () => {
      const s = await start('google');
      const res = await http()
        .get('/v1/auth/social/facebook/callback')
        .query({ state: s.state, code: providers.code({ id: 'f-x' }) })
        .set('Cookie', s.cookie)
        .expect(302);
      expect(res.headers.location).toBe('/login?social=failed&social_provider=facebook');
    });

    it('a cancelled consent says so', async () => {
      const s = await start('google');
      const res = await http()
        .get('/v1/auth/social/google/callback')
        .query({ state: s.state, error: 'access_denied' })
        .set('Cookie', s.cookie)
        .expect(302);
      expect(res.headers.location).toBe('/login?social=cancelled&social_provider=google');
    });

    it('a provider refusing the code is a failure', async () => {
      providers.refuseToken = true;
      const res = await signInWith('google', googleProfile(email('refused')));
      expect(res.headers.location).toBe('/login?social=failed&social_provider=google');
    });

    it('an unexpected failure (the database) still lands on /login, never on an error page', async () => {
      const failing = vi.spyOn(app.get(SocialAccounts), 'match').mockRejectedValueOnce(new Error('connection lost'));
      const res = await signInWith('google', googleProfile(email('crash')));
      failing.mockRestore();
      expect(res.headers.location).toBe('/login?social=failed&social_provider=google');
    });

    it('next is a path of this site only', async () => {
      for (const next of ['https://evil.example/', '//evil.example', '/login']) {
        const res = await signInWith('google', googleProfile(email('next')), next);
        expect(res.headers.location).toBe('/');
      }
    });
  });

  describe('no trusted email: ask for one, prove it by link, in the same browser', () => {
    async function pendingFor(profile: Profile) {
      const res = await signInWith('facebook', profile, '/shelf');
      expect(res.headers.location).toBe('/complete-email?provider=facebook');
      expect(cookieNamed(res, 'access_token')).toBeUndefined();
      return cookieNamed(res, 'social_pending')!;
    }
    const ask = (pending: string | undefined, address: string) => {
      const req = http()
        .post('/v1/auth/social/email')
        .set('x-binah-client-ip', nextIp())
        .set('x-binah-edge', PROOF)
        .send({ email: address });
      return pending ? req.set('Cookie', pending) : req;
    };

    it('the link speaks the page’s language sent in the body, not the browser’s Accept-Language (review 12-02 round 1, P2-1)', async () => {
      const pending = await pendingFor({ id: `f-locale-${Date.now()}`, name: 'Paul Biya Jr' });
      const address = email('fb-page-locale');
      await ask(pending, address).set('Accept-Language', 'fr-FR,fr;q=0.9').send({ email: address, locale: 'en' }).expect(202);
      await app.get(AccountEmails).idle();
      const sent = mail.to(address);
      expect(sent).toHaveLength(1);
      expect(sent[0]!.subject).not.toBe('Terminer votre connexion avec Facebook');
      tokenOf(sent[0], '/complete-email', 'en');
    });

    it('a locale that is not fr or en is refused: 400, nothing sent', async () => {
      const pending = await pendingFor({ id: `f-locale-de-${Date.now()}`, name: 'Paul Biya Jr' });
      const address = email('fb-locale-de');
      const res = await ask(pending, address).send({ email: address, locale: 'de' }).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
      await app.get(AccountEmails).idle();
      expect(mail.to(address)).toHaveLength(0);
    });

    it('Facebook without email: the typed address gets a link; following it here creates the account, signed in', async () => {
      const id = `f-noemail-${Date.now()}`;
      const pending = await pendingFor({ id, name: 'Paul Biya Jr' });
      const address = email('fb-typed');
      const asked = await ask(pending, address).expect(202);
      await app.get(AccountEmails).idle();
      const sent = mail.to(address);
      expect(sent).toHaveLength(1);
      expect(sent[0]!.subject).toBe('Terminer votre connexion avec Facebook');
      const token = tokenOf(sent[0], '/complete-email');
      // Nothing is stored before the address is proven.
      expect(await prisma.user.count({ where: { email: address } })).toBe(0);

      const renewed = cookieNamed(asked, 'social_pending')!;
      const done = await http().post('/v1/auth/social/email/confirm').set('Cookie', renewed).send({ token }).expect(200);
      expect(done.body).toEqual({ next: '/shelf' });
      const user = await prisma.user.findUniqueOrThrow({ where: { email: address }, include: { socialAccounts: true } });
      expect(user.emailVerifiedAt).not.toBeNull();
      expect(user.passwordHash).toBeNull();
      expect(user.socialAccounts).toMatchObject([{ provider: 'facebook', providerUserId: id }]);
      await me(cookieHeader(done)).expect(200);
      // Next time, Facebook alone signs in.
      const again = await signInWith('facebook', { id, name: 'Paul Biya Jr' });
      expect(again.headers.location).toBe('/');
    });

    it('a Facebook email unknown to Binah is never stored unverified: it goes through the link too, offered on the page', async () => {
      const address = email('fb-unverified');
      const pending = await pendingFor({ id: `f-${address}`, email: address });
      expect(await prisma.user.count({ where: { email: address } })).toBe(0);
      const shown = await http().get('/v1/auth/social/pending').set('Cookie', pending).expect(200);
      expect(shown.body).toEqual({ provider: 'facebook', email: address });
      // Nothing waiting is a normal state of the page, not an error.
      const none = await http().get('/v1/auth/social/pending').expect(200);
      expect(none.body).toEqual({ provider: null, email: null });
      expect(none.headers['cache-control']).toBe('no-store');
    });

    it('the link followed in another browser (no pending cookie, or another one) does nothing', async () => {
      const victim = email('victim');
      // A stranger's Facebook account, typing someone else's address.
      const strangers = await pendingFor({ id: `f-stranger-${Date.now()}` });
      const asked = await ask(strangers, victim).expect(202);
      await app.get(AccountEmails).idle();
      const token = tokenOf(mail.to(victim)[0], '/complete-email');
      // The owner clicks in their own browser: no cookie, or a pending sign-in of their own.
      await http().post('/v1/auth/social/email/confirm').send({ token }).expect(400);
      const own = await pendingFor({ id: `f-owner-${Date.now()}` });
      await http().post('/v1/auth/social/email/confirm').set('Cookie', own).send({ token }).expect(400);
      // A wrong token with the right cookie neither.
      await http()
        .post('/v1/auth/social/email/confirm')
        .set('Cookie', cookieNamed(asked, 'social_pending')!)
        .send({ token: 'x'.repeat(43) })
        .expect(400);
      expect(await prisma.user.count({ where: { email: victim } })).toBe(0);
    });

    /** Asks for a link to `address` and returns the token and the renewed pending cookie. */
    async function linkFor(pending: string, address: string) {
      const asked = await ask(pending, address).expect(202);
      await app.get(AccountEmails).idle();
      const sent = mail.to(address).filter((m) => m.subject.startsWith('Terminer'));
      return { token: tokenOf(sent.at(-1), '/complete-email'), cookie: cookieNamed(asked, 'social_pending')! };
    }
    const confirmWith = (cookie: string, token: string) =>
      http().post('/v1/auth/social/email/confirm').set('Cookie', cookie).send({ token });

    it('a proven address of an existing password account: linked, password cleared, its sessions revoked, owner told', async () => {
      const address = email('confirm-squatted');
      const squatter = await register(address);
      const id = `f-confirm-${Date.now()}`;
      const { token, cookie } = await linkFor(await pendingFor({ id }), address);
      const done = await confirmWith(cookie, token).expect(200);
      expect(done.headers['cache-control']).toBe('no-store');
      const user = await prisma.user.findUniqueOrThrow({ where: { email: address }, include: { socialAccounts: true } });
      expect(user.passwordHash).toBeNull();
      expect(user.socialAccounts).toMatchObject([{ provider: 'facebook', providerUserId: id }]);
      await login(address).expect(401);
      const refresh = setCookies(squatter).find((c) => c.startsWith('refresh_token='))!.split(';')[0]!;
      await http().post('/v1/auth/refresh').set('Cookie', refresh).expect(401);
      await me(cookieHeader(done)).expect(200);
      await app.get(AccountEmails).idle();
      expect(mail.to(address).map((m) => m.subject)).toContain('Votre compte s’ouvre désormais avec Facebook');
    });

    it('a proven address whose account has another Facebook: 409 naming the provider, no link', async () => {
      const address = email('confirm-linked');
      const firstId = `f-first-${Date.now()}`;
      await linkFor(await pendingFor({ id: firstId }), address).then(({ token, cookie }) => confirmWith(cookie, token).expect(200));
      const secondId = `f-second-${Date.now()}`;
      const { token, cookie } = await linkFor(await pendingFor({ id: secondId }), address);
      const res = await confirmWith(cookie, token).expect(409);
      expect(res.body.error).toMatchObject({ code: 'SOCIAL_ALREADY_LINKED', details: { provider: 'facebook' } });
      expect(await prisma.socialAccount.count({ where: { providerUserId: secondId } })).toBe(0);
    });

    it('a proven address of a deleted account is refused', async () => {
      const address = email('confirm-deleted');
      await register(address);
      await prisma.user.update({ where: { email: address }, data: { deletedAt: new Date() } });
      const { token, cookie } = await linkFor(await pendingFor({ id: `f-deleted-${Date.now()}` }), address);
      const res = await confirmWith(cookie, token).expect(400);
      expect(res.body.error.code).toBe('SOCIAL_LINK_INVALID');
    });

    it('asking again never extends the waiting sign-in past its first 30 minutes', async () => {
      const pending = await pendingFor({ id: `f-renew-${Date.now()}` });
      await new Promise((resolve) => setTimeout(resolve, 1_100));
      const asked = await ask(pending, email('renew')).expect(202);
      const renewed = cookieNamed(asked, 'social_pending')!;
      expect(sealedExp(renewed)).toBe(sealedExp(pending));
      const maxAge = Number(/Max-Age=(\d+)/i.exec(setCookies(asked).find((c) => c.startsWith('social_pending='))!)![1]);
      expect(maxAge).toBeLessThan(30 * 60);
    });

    it('an expired pending sign-in is refused, asking and confirming alike', async () => {
      const key = app.get<Buffer>(SOCIAL_COOKIE_KEY);
      const expired = `social_pending=${seal(key, { p: 'facebook', id: 'f-old', nm: null, n: '/', e: 'x@example.com', h: 'aa' }, 1_000, Date.now() - 60_000)}`;
      expect((await ask(expired, email('expired')).expect(400)).body.error.code).toBe('SOCIAL_LINK_INVALID');
      expect((await confirmWith(expired, 'x'.repeat(43)).expect(400)).body.error.code).toBe('SOCIAL_LINK_INVALID');
    });

    it('asking for a link without a pending sign-in is refused', async () => {
      const res = await ask(undefined, email('nopending')).expect(400);
      expect(res.body.error.code).toBe('SOCIAL_LINK_INVALID');
    });

    it('asking is limited like « mot de passe oublié »: 3 in 15 minutes per address', async () => {
      const pending = await pendingFor({ id: `f-limit-${Date.now()}` });
      const address = email('limited');
      for (let i = 0; i < 3; i++) await ask(pending, address).expect(202);
      await ask(pending, address).expect(429);
    });
  });
});

describe('sign in with Google or Facebook, no keys configured', () => {
  let app: INestApplication;
  const providers = new FakeProviders();

  beforeAll(async () => {
    app = await appWith({}, providers, new FakeMailSender());
  });
  afterAll(async () => {
    await app.close();
  });

  it('AC5: lists no provider, and both routes answer 404', async () => {
    const http = () => request(app.getHttpServer());
    expect((await http().get('/v1/auth/providers').expect(200)).body).toEqual({ providers: [] });
    const res = await http().get('/v1/auth/social/google').expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    await http().get('/v1/auth/social/google/callback').query({ state: 's', code: 'c' }).expect(404);
    await http().get('/v1/auth/social/facebook').expect(404);
    expect(providers.calls).toHaveLength(0);
  });
});
