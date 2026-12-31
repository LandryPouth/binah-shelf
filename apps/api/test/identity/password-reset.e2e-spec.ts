import type { INestApplication } from '@nestjs/common';
import { JwtSigner, PasswordHasher, TokenService } from '@nestjs/authentication';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { MailSender } from '../../src/common/mail/mail-sender.js';
import { AccountEmails } from '../../src/identity/account-emails.service.js';
import { TOKEN_AUDIENCE, TOKEN_ISSUER } from '../../src/identity/identity.config.js';
import { OneTimeTokens } from '../../src/identity/one-time-tokens.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import {
  cookieHeader,
  emailWith,
  FakeMailSender,
  nextIp,
  refreshCookie,
  tokenOf,
} from './account-email-helpers.js';
import { TERMS_VERSION } from '../../src/identity/terms.js';

const OLD_PASS = 'lecture8';
const NEW_PASS = 'nouveau8';
const PREFIX = 'reset-';
const email = emailWith(PREFIX);
const PROOF = process.env.EDGE_PROXY_SECRET!;

describe('password reset: POST /v1/auth/password/forgot and /reset', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let emails: AccountEmails;
  const mail = new FakeMailSender();
  const http = () => request(app.getHttpServer());

  const register = async (address: string) =>
    http().post('/v1/auth/register').send({ name: 'Lectrice', email: address, password: OLD_PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
  const login = (address: string, password: string) =>
    http().post('/v1/auth/login').send({ email: address, password });
  const forgot = (address: string, ip = nextIp()) =>
    http()
      .post('/v1/auth/password/forgot')
      .set('x-binah-client-ip', ip)
      .set('x-binah-edge', PROOF)
      .send({ email: address });
  const reset = (token: string, password = NEW_PASS) =>
    http().post('/v1/auth/password/reset').send({ token, password });
  /** Asks for a link and returns its token, once the background send has run. */
  async function resetToken(address: string): Promise<string> {
    await emails.idle(); // the sign-up's confirmation email first: the link is the last one
    await forgot(address).expect(202);
    await emails.idle();
    return tokenOf(mail.to(address).at(-1), '/reset-password');
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailSender)
      .useValue(mail)
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    emails = app.get(AccountEmails);
  });

  beforeEach(() => {
    mail.failing = false;
  });

  afterAll(async () => {
    const users = await prisma.user.findMany({
      where: { email: { startsWith: PREFIX, endsWith: '@example.com' } },
      select: { id: true },
    });
    const userIds = users.map((u) => u.id);
    // Clean-up only: other e2e files delete their own users in parallel, and the
    // cascades can deadlock in Postgres (P2034). Retry a few times rather than
    // fail a suite whose assertions all passed.
    for (let attempt = 1; ; attempt++) {
      try {
        await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
        break;
      } catch (error) {
        const deadlock = (error as { code?: string }).code === 'P2034';
        if (!deadlock || attempt === 3) throw error;
        await new Promise((resolve) => setTimeout(resolve, 100 * attempt));
      }
    }
    await app.close();
  });

  it('existing account receives one link', async () => {
    const address = email('known');
    await register(address);
    await emails.idle();
    const before = mail.to(address).length; // the confirmation email of the sign-up
    const res = await forgot(address.toUpperCase()).expect(202);
    expect(res.body).toEqual({});
    await emails.idle();
    const sent = mail.to(address).slice(before);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.subject).toBe('Choisir un nouveau mot de passe');
    const token = tokenOf(sent[0], '/reset-password');
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(sent[0]!.text).toContain(sent[0]!.link);
    expect(sent[0]!.html).toContain('Binah Shelf');

    // Stored hashed, valid 30 minutes.
    const user = await prisma.user.findUniqueOrThrow({ where: { email: address } });
    const rows = await prisma.oneTimeToken.findMany({ where: { userId: user.id, purpose: 'PASSWORD_RESET' } });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.hash).not.toContain(token);
    expect(rows[0]!.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0]!.expiresAt.getTime() - rows[0]!.createdAt.getTime()).toBe(30 * 60_000);
  });

  it('an account without a language hears the page’s, sent in the body, not the browser’s Accept-Language (review 12-02 round 1, P2-1)', async () => {
    const address = email('page-locale');
    await register(address);
    await prisma.user.update({ where: { email: address }, data: { locale: null } });
    await emails.idle();
    const before = mail.to(address).length;
    await forgot(address).set('Accept-Language', 'fr-FR,fr;q=0.9').send({ email: address, locale: 'en' }).expect(202);
    await emails.idle();
    const [sent] = mail.to(address).slice(before);
    expect(sent!.subject).not.toBe('Choisir un nouveau mot de passe');
    tokenOf(sent, '/reset-password', 'en');
  });

  it('a locale that is not fr or en is refused: 400', async () => {
    const res = await forgot(email('locale-de')).send({ email: email('locale-de'), locale: 'de' }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
  });

  it('unknown email: same 202, nothing sent', async () => {
    const known = email('twin');
    await register(known);
    await emails.idle();
    const count = mail.sent.length;
    const unknown = email('nobody');
    const a = await forgot(unknown).expect(202);
    const b = await forgot(known).expect(202);
    expect(a.body).toEqual(b.body);
    expect(Object.keys(a.headers).sort()).toEqual(Object.keys(b.headers).sort());
    await emails.idle();
    expect(mail.to(unknown)).toHaveLength(0);
    expect(mail.sent.length).toBe(count + 1);
    // A deleted account is unknown too.
    await prisma.user.update({ where: { email: known }, data: { deletedAt: new Date() } });
    await forgot(known).expect(202);
    await emails.idle();
    expect(mail.sent.length).toBe(count + 1);
  });

  it('new password works, old fails, sessions revoked', async () => {
    const address = email('reset');
    const signUp = await register(address);
    const other = await login(address, OLD_PASS).expect(200);
    const token = await resetToken(address);

    await reset(token, NEW_PASS).expect(204);

    await login(address, OLD_PASS).expect(401);
    await login(address, NEW_PASS).expect(200);
    // Every earlier session: refresh refused, and the access cookie no longer opens /me.
    for (const res of [signUp, other]) {
      await http().post('/v1/auth/refresh').set('Cookie', refreshCookie(res)).expect(401);
      await http().get('/v1/auth/me').set('Cookie', cookieHeader(res)).expect(401);
    }
    const user = await prisma.user.findUniqueOrThrow({ where: { email: address } });
    const live = await prisma.session.count({ where: { userId: user.id, revokedAt: null } });
    expect(live).toBe(1); // only the sign-in made with the new password
    // Following the link proved the inbox.
    expect(user.emailVerifiedAt).not.toBeNull();
  });

  it('an access token minted in the same second, just before the reset, is refused; a sign-in right after works', async () => {
    const address = email('same-second');
    await register(address);
    const token = await resetToken(address);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: address } });
    // The clock stops 400 ms into a second: a refresh signs its token at 300 ms, just
    // before the reset (at 400 ms) revokes its session.
    const second = Math.floor(Date.now() / 1000) * 1000;
    // It names its session (`sid`, story 02-06), as every token a refresh signs.
    const session = await prisma.session.findFirstOrThrow({ where: { userId: user.id } });
    const minted = new JwtSigner({
      key: process.env.JWT_SECRET!,
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE,
      ttl: '15m',
      now: () => second + 300,
    }).sign({ sub: user.id, sid: session.id });
    vi.useFakeTimers({ toFake: ['Date'], now: second + 400 });
    try {
      await reset(token).expect(204);
      // The reader signs in again at once, still in that second: the sign-in waits for it
      // to pass, so its own fresh token is not caught by the reset.
      vi.useRealTimers();
      vi.useFakeTimers({ toFake: ['Date'], now: second + 500, shouldAdvanceTime: true });
      const again = await login(address, NEW_PASS).expect(200);
      await http().get('/v1/auth/me').set('Cookie', cookieHeader(again)).expect(200);
    } finally {
      vi.useRealTimers();
    }
    await http().get('/v1/auth/me').set('Cookie', `access_token=${minted}`).expect(401);
  });

  /**
   * A sign-in whose password check ran before a reset: `onChecked` runs right after the
   * old password verified (the user row already read), `onIssued` right after its session
   * was created. Returns the refresh token that session got, whatever the answer was.
   */
  async function loginRacing(
    address: string,
    onChecked: () => Promise<void>,
    onIssued: () => void = () => {},
  ): Promise<{ status: number; refreshToken: string }> {
    const hasher = app.get(PasswordHasher);
    const tokenService = app.get(TokenService);
    const verify = hasher.verify.bind(hasher);
    const issueReal = tokenService.issue.bind(tokenService);
    let refreshToken: string | undefined;
    const verifySpy = vi.spyOn(hasher, 'verify').mockImplementation(async (...args) => {
      const ok = await verify(...args);
      verifySpy.mockRestore();
      await onChecked();
      return ok;
    });
    const issueSpy = vi.spyOn(tokenService, 'issue').mockImplementation(async (...args) => {
      const pair = await issueReal(...args);
      issueSpy.mockRestore();
      refreshToken = pair.refreshToken;
      onIssued();
      return pair;
    });
    try {
      const res = await login(address, OLD_PASS);
      if (!refreshToken) throw new Error('no session was created');
      return { status: res.status, refreshToken };
    } finally {
      verifySpy.mockRestore();
      issueSpy.mockRestore();
    }
  }

  it('a sign-in with the old password racing the reset keeps no session', async () => {
    const address = email('login-race');
    await register(address);
    const token = await resetToken(address);
    // Old password checked → the reset commits (and revokes every session) → the sign-in
    // creates its session.
    const { status, refreshToken } = await loginRacing(address, async () => {
      await reset(token, NEW_PASS).expect(204);
    });
    await http().post('/v1/auth/refresh').set('Cookie', `refresh_token=${refreshToken}`).expect(401);
    expect(status).toBe(401);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: address } });
    expect(await prisma.session.count({ where: { userId: user.id, revokedAt: null } })).toBe(0);
    await login(address, NEW_PASS).expect(200);
  });

  it('a sign-in creating its session while the reset is still committing keeps no session', async () => {
    const address = email('login-race-open');
    await register(address);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: address } });
    const passwordHash = await app.get(PasswordHasher).hash(NEW_PASS);
    // The reset's own writes, in its order, held open: its session revocation runs before
    // the sign-in's session exists, its commit lands after the sign-in re-reads the user.
    let written!: () => void;
    const writesDone = new Promise<void>((resolve) => (written = resolve));
    let commit!: () => void;
    const gate = new Promise<void>((resolve) => (commit = resolve));
    let resetTx: Promise<void> | undefined;
    const { status, refreshToken } = await loginRacing(
      address,
      async () => {
        resetTx = prisma.$transaction(async (tx) => {
          await tx.user.update({
            where: { id: user.id },
            data: { passwordHash, credentialsChangedAt: new Date(Math.ceil(Date.now() / 1000) * 1000) },
          });
          await tx.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
          written();
          await gate;
        });
        await writesDone;
      },
      () => setTimeout(commit, 300),
    );
    await resetTx;
    await http().post('/v1/auth/refresh').set('Cookie', `refresh_token=${refreshToken}`).expect(401);
    expect(status).toBe(401);
    expect(await prisma.session.count({ where: { userId: user.id, revokedAt: null } })).toBe(0);
  });

  it('an unknown token is refused before the new password is hashed', async () => {
    const hash = vi.spyOn(app.get(PasswordHasher), 'hash');
    try {
      expect((await reset('y'.repeat(43)).expect(400)).body.error.code).toBe('RESET_TOKEN_INVALID');
      expect(hash).not.toHaveBeenCalled();
    } finally {
      hash.mockRestore();
    }
  });

  it('two links asked at the same moment: only one stays live', async () => {
    const address = email('concurrent');
    await register(address);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: address } });
    const tokens = app.get(OneTimeTokens);
    for (let round = 0; round < 5; round++) {
      await Promise.all([tokens.issue(user.id, 'PASSWORD_RESET'), tokens.issue(user.id, 'PASSWORD_RESET')]);
      expect(await prisma.oneTimeToken.count({ where: { userId: user.id, purpose: 'PASSWORD_RESET' } })).toBe(1);
    }
  });

  it('used and expired tokens refused', async () => {
    const address = email('spent');
    await register(address);
    const token = await resetToken(address);
    await reset(token).expect(204);
    const used = await reset(token, 'encore888').expect(400);
    expect(used.body.error.code).toBe('RESET_TOKEN_INVALID');

    // 31 minutes old.
    const stale = await resetToken(address);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: address } });
    const ago = (min: number) => new Date(Date.now() - min * 60_000);
    await prisma.oneTimeToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { createdAt: ago(31), expiresAt: ago(1) },
    });
    expect((await reset(stale).expect(400)).body.error.code).toBe('RESET_TOKEN_INVALID');

    expect((await reset('x'.repeat(43)).expect(400)).body.error.code).toBe('RESET_TOKEN_INVALID');
  });

  it('a new request voids the previous link; a confirmation token is not a reset token', async () => {
    const address = email('twice');
    await register(address);
    const first = await resetToken(address);
    const second = await resetToken(address);
    expect((await reset(first).expect(400)).body.error.code).toBe('RESET_TOKEN_INVALID');
    const confirmation = tokenOf(mail.to(address).find((m) => m.link.includes('/confirm-email')), '/confirm-email');
    expect((await reset(confirmation).expect(400)).body.error.code).toBe('RESET_TOKEN_INVALID');
    await login(address, OLD_PASS).expect(200);
    await reset(second).expect(204);
    await login(address, NEW_PASS).expect(200);
  });

  it('a short password is refused before the token is spent', async () => {
    const address = email('short');
    await register(address);
    const token = await resetToken(address);
    const res = await reset(token, '7lettre').expect(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    await reset(token).expect(204);
  });

  it('two resets racing with one token: only one wins', async () => {
    const address = email('race');
    await register(address);
    const token = await resetToken(address);
    const statuses = (await Promise.all([reset(token, 'premier8'), reset(token, 'second88')])).map((r) => r.status);
    expect(statuses.sort()).toEqual([204, 400]);
  });

  it('opened while signed in as someone else: the token owner is reset, this browser is signed out', async () => {
    const owner = email('owner');
    await register(owner);
    const token = await resetToken(owner);
    const someone = await register(email('someone'));

    const res = await reset(token).set('Cookie', cookieHeader(someone)).expect(204);
    const cleared = (res.headers['set-cookie'] as unknown as string[]).map((c) => c.split('=')[0]);
    expect(cleared).toEqual(expect.arrayContaining(['access_token', 'refresh_token', 'signed_in']));
    await http().post('/v1/auth/refresh').set('Cookie', refreshCookie(someone)).expect(401);
    await login(owner, NEW_PASS).expect(200);
  });

  it('a social-only account is offered its provider, with no reset link', async () => {
    const address = email('social');
    await prisma.user.create({ data: { name: 'Sociale', email: address } });
    await forgot(address).expect(202);
    await emails.idle();
    const [sent] = mail.to(address);
    expect(sent!.subject).toBe('Votre compte Binah Shelf');
    expect(sent!.text).toMatch(/Google ou Facebook/);
    expect(new URL(sent!.link).pathname).toBe('/fr/login');
    expect(sent!.link).not.toContain('token');
    expect(await prisma.oneTimeToken.count({ where: { user: { email: address } } })).toBe(0);
  });

  it('Resend down: forgot still answers 202', async () => {
    const address = email('down');
    await register(address);
    mail.failing = true;
    await forgot(address).expect(202);
    await emails.idle();
    expect(mail.to(address).filter((m) => m.subject.includes('mot de passe'))).toHaveLength(0);
  });

  it('429 on the fourth request', async () => {
    // Per email, whichever address asks, known or not.
    const known = email('limited');
    await register(known);
    for (const address of [known, email('unknown')]) {
      for (let i = 0; i < 3; i++) await forgot(address).expect(202);
      const res = await forgot(address).expect(429);
      expect(res.body.error.code).toBe('RATE_LIMITED');
    }
    // Per address, whatever the email.
    const ip = nextIp();
    for (let i = 0; i < 3; i++) await forgot(email(`ip${i}`), ip).expect(202);
    await forgot(email('ip3'), ip).expect(429);
    await forgot(email('ip4')).expect(202);
  });
});
