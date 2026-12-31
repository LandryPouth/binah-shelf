import { createHmac } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtSigner } from '@nestjs/authentication';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { MailSender } from '../../src/common/mail/mail-sender.js';
import { AccountEmails } from '../../src/identity/account-emails.service.js';
import { deletedEmail, DELETED_NAME, REAUTH_WINDOW_MS } from '../../src/identity/account.service.js';
import { SID_REQUIRED_AFTER, TOKEN_AUDIENCE, TOKEN_ISSUER } from '../../src/identity/identity.config.js';
import { refreshTokenId } from '../../src/identity/session.store.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { emailWith, FakeMailSender, setCookies } from './account-email-helpers.js';
import { TERMS_VERSION } from '../../src/identity/terms.js';

const READER_PASS = 'lecture8';
const NEW_PASS = 'nouveau-pass9';
/** This file's own prefix: test files sharing the database clean up only their own users. */
const PREFIX = 'account-';
const email = emailWith(PREFIX);

const PHONE = 'Mozilla/5.0 (Linux; Android 14; TECNO KJ5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const LAPTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0';

/** An HS256 token signed with the app's key, with exactly these claims (no `iat` added). */
function hs256(claims: object): string {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const body = `${part({ alg: 'HS256', typ: 'JWT' })}.${part(claims)}`;
  return `${body}.${createHmac('sha256', process.env.JWT_SECRET!).update(body).digest('base64url')}`;
}

/** The value a response sets for `name`, `''` when it clears it, `undefined` when silent. */
function cookieValue(res: request.Response, name: string): string | undefined {
  const line = setCookies(res).find((c) => c.startsWith(`${name}=`));
  if (line === undefined) return undefined;
  const value = line.split(';')[0]!.slice(name.length + 1);
  return /max-age=0|expires=thu, 01 jan 1970/i.test(line) ? '' : value;
}

/** A browser's cookie jar. */
class Device {
  readonly jar = new Map<string, string>();

  take(res: request.Response): this {
    for (const name of ['access_token', 'refresh_token', 'signed_in']) {
      const value = cookieValue(res, name);
      if (value === '') this.jar.delete(name);
      else if (value !== undefined) this.jar.set(name, value);
    }
    return this;
  }

  get cookie(): string {
    return [...this.jar].map(([name, value]) => `${name}=${value}`).join('; ');
  }

  get refresh(): string {
    return this.jar.get('refresh_token')!;
  }
}

describe('/v1/me: « Mon compte » (story 02-06)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let emails: AccountEmails;
  const mail = new FakeMailSender();
  const http = () => request(app.getHttpServer());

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

  afterEach(() => vi.restoreAllMocks());

  afterAll(async () => {
    const users = await prisma.user.findMany({
      where: {
        OR: [
          { email: { startsWith: PREFIX, endsWith: '@example.com' } },
          { email: { endsWith: '@deleted.invalid' }, name: DELETED_NAME },
        ],
      },
      select: { id: true },
    });
    const userIds = users.map((u) => u.id);
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  async function signUp(label: string, userAgent = PHONE): Promise<{ device: Device; address: string }> {
    const address = email(label);
    const res = await http()
      .post('/v1/auth/register')
      .set('user-agent', userAgent)
      .send({ name: 'Aïcha Ngono', email: address, password: READER_PASS, acceptTerms: true, termsVersion: TERMS_VERSION })
      .expect(201);
    return { device: new Device().take(res), address };
  }

  async function signIn(address: string, userAgent = LAPTOP, password = READER_PASS): Promise<Device> {
    const res = await http()
      .post('/v1/auth/login')
      .set('user-agent', userAgent)
      .send({ email: address, password })
      .expect(200);
    return new Device().take(res);
  }

  const me = (device: Device) => http().get('/v1/auth/me').set('cookie', device.cookie);
  const sessionOf = async (device: Device) =>
    (
      await prisma.refreshToken.findUniqueOrThrow({
        where: { id: refreshTokenId(device.refresh) },
        include: { session: true },
      })
    ).session;

  const signer = (now?: () => number) =>
    new JwtSigner({
      key: process.env.JWT_SECRET!,
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE,
      ttl: '15m',
      ...(now && { now }),
    });

  /** Turns the account into one opened with Google: no password, a linked provider. */
  const socialOnly = (address: string) =>
    prisma.user.update({
      where: { email: address },
      data: { passwordHash: null, socialAccounts: { create: { provider: 'google', providerUserId: `g-${address}` } } },
    });

  /** The device's session was opened (its sign-in) longer ago than the re-authentication window. */
  const signedInLongAgo = async (device: Device) =>
    prisma.session.update({
      where: { id: (await sessionOf(device)).id },
      data: { createdAt: new Date(Date.now() - REAUTH_WINDOW_MS - 60_000) },
    });

  /** The account emails sent to `address` so far, by subject. */
  const subjectsTo = async (address: string) => {
    await emails.idle();
    return mail.to(address).map((message) => message.subject);
  };

  describe('profile', () => {
    it('GET answers the reader’s own account, with its providers and no secret', async () => {
      const { device, address } = await signUp('profile');
      const res = await http().get('/v1/me').set('cookie', device.cookie).expect(200);
      expect(res.body).toEqual({
        id: expect.any(String),
        name: 'Aïcha Ngono',
        email: address,
        emailVerified: false,
        hasPassword: true,
        providers: [],
        memberSince: expect.any(String),
        locale: 'fr',
      });
      expect(JSON.stringify(res.body)).not.toMatch(/hash|token/i);
      await http().get('/v1/me').expect(401);
    });

    it('rename and 81 chars refused: the new name everywhere, a long or blank one refused', async () => {
      const { device } = await signUp('rename');
      const res = await http().patch('/v1/me').set('cookie', device.cookie).send({ name: '  Aïcha Bello  ' }).expect(200);
      expect(res.body.name).toBe('Aïcha Bello');
      expect((await me(device).expect(200)).body.name).toBe('Aïcha Bello');

      const long = await http().patch('/v1/me').set('cookie', device.cookie).send({ name: 'a'.repeat(81) }).expect(400);
      expect(long.body.error.code).toBe('VALIDATION_FAILED');
      expect(long.body.error.message).toMatch(/invalides/);
      await http().patch('/v1/me').set('cookie', device.cookie).send({ name: '    ' }).expect(400);
      await http().patch('/v1/me').set('cookie', device.cookie).send({ name: 'a'.repeat(80) }).expect(200);
      // An id in the body is not a way to rename someone else.
      const other = await signUp('rename-other');
      const victim = (await me(other.device).expect(200)).body.id as string;
      await http().patch('/v1/me').set('cookie', device.cookie).send({ id: victim, name: 'Pirate' }).expect(400);
      expect((await me(other.device).expect(200)).body.name).toBe('Aïcha Ngono');
    });
  });

  describe('password', () => {
    const change = (device: Device, body: object) =>
      http().post('/v1/auth/password/change').set('cookie', device.cookie).send(body);

    it('change password revokes the others: this device stays signed in, the others are out at once', async () => {
      const { device: phone, address } = await signUp('change');
      const laptop = await signIn(address);
      const tablet = await signIn(address);
      const phoneSession = (await sessionOf(phone)).id;
      const phoneAccessBefore = phone.jar.get('access_token')!;

      const res = await change(phone, { current: READER_PASS, new: NEW_PASS }).expect(200);
      expect(res.body).toEqual({ staysSignedIn: true });
      phone.take(res);
      expect(cookieValue(res, 'access_token')).toBeTruthy();
      expect(cookieValue(res, 'refresh_token')).toBeTruthy();

      await me(phone).expect(200);
      expect((await sessionOf(phone)).id).toBe(phoneSession);
      expect((await sessionOf(phone)).revokedAt).toBeNull();
      // Every access token signed before the change dies, this device's old one included,
      // although its session lives on (`credentialsChangedAt`).
      expect((await prisma.user.findUniqueOrThrow({ where: { email: address } })).credentialsChangedAt).not.toBeNull();
      await http().get('/v1/auth/me').set('cookie', `access_token=${phoneAccessBefore}`).expect(401);
      for (const other of [laptop, tablet]) {
        await me(other).expect(401);
        await http().post('/v1/auth/refresh').set('cookie', other.cookie).expect(401);
        expect((await sessionOf(other)).revokedAt).not.toBeNull();
      }
      await http().post('/v1/auth/login').send({ email: address, password: READER_PASS }).expect(401);
      await signIn(address, LAPTOP, NEW_PASS);
      expect(await subjectsTo(address)).toContain('Votre mot de passe a été modifié');
    });

    it('without this session’s refresh cookie, no session is kept: every device signed out, the cookies cleared', async () => {
      const { device: phone, address } = await signUp('no-refresh');
      const laptop = await signIn(address);
      const accessOnly = `access_token=${phone.jar.get('access_token')!}`;

      const res = await http().post('/v1/auth/password/change').set('cookie', accessOnly).send({ current: READER_PASS, new: NEW_PASS }).expect(200);
      expect(res.body).toEqual({ staysSignedIn: false });
      expect(cookieValue(res, 'access_token')).toBe('');
      expect(cookieValue(res, 'signed_in')).toBe('');
      for (const device of [phone, laptop]) expect((await sessionOf(device)).revokedAt).not.toBeNull();
    });

    it('a refresh cookie of another session (or another account) keeps nothing either', async () => {
      const { device: phone, address } = await signUp('other-refresh');
      const laptop = await signIn(address);
      const { device: stranger } = await signUp('other-refresh-stranger');
      const mixed = `access_token=${phone.jar.get('access_token')!}; refresh_token=${laptop.refresh}`;

      const res = await http().post('/v1/auth/password/change').set('cookie', mixed).send({ current: READER_PASS, new: NEW_PASS }).expect(200);
      expect(res.body).toEqual({ staysSignedIn: false });
      for (const device of [phone, laptop]) expect((await sessionOf(device)).revokedAt).not.toBeNull();

      const { device: second, address: secondAddress } = await signUp('other-refresh-2');
      const foreign = `access_token=${second.jar.get('access_token')!}; refresh_token=${stranger.refresh}`;
      const again = await http().post('/v1/auth/password/change').set('cookie', foreign).send({ current: READER_PASS, new: NEW_PASS }).expect(200);
      expect(again.body).toEqual({ staysSignedIn: false });
      expect((await sessionOf(second)).revokedAt).not.toBeNull();
      // The stranger's own session is untouched.
      expect((await sessionOf(stranger)).revokedAt).toBeNull();
      expect(secondAddress).toBeTruthy();
    });

    it('a refresh racing the change (its token spent within the grace window) still ends with tokens signed after it', async () => {
      const { device, address } = await signUp('race');
      const spent = device.refresh;
      device.take(await http().post('/v1/auth/refresh').set('cookie', `refresh_token=${spent}`).expect(200));
      // The browser sends the spent token once more, as a second tab would, with the change.
      await new Promise((resolve) => setTimeout(resolve, 1_100));
      const res = await http()
        .post('/v1/auth/password/change')
        .set('cookie', `access_token=${device.jar.get('access_token')!}; refresh_token=${spent}`)
        .send({ current: READER_PASS, new: NEW_PASS })
        .expect(200);
      expect(res.body).toEqual({ staysSignedIn: true });
      device.take(res);
      await me(device).expect(200);
      expect(address).toBeTruthy();
    });

    it('wrong current password: 400 INVALID_CREDENTIALS, nothing changes', async () => {
      const { device, address } = await signUp('wrong');
      const laptop = await signIn(address);
      const before = await prisma.user.findUniqueOrThrow({ where: { email: address } });

      const res = await change(device, { current: 'pas-le-bon', new: NEW_PASS }).expect(400);
      expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
      await change(device, { new: NEW_PASS }).expect(400);

      const after = await prisma.user.findUniqueOrThrow({ where: { email: address } });
      expect(after.passwordHash).toBe(before.passwordHash);
      expect(after.credentialsChangedAt).toBeNull();
      await me(device).expect(200);
      await me(laptop).expect(200);
    });

    it('a new password shorter than 8 characters is refused', async () => {
      const { device } = await signUp('short');
      const res = await change(device, { current: READER_PASS, new: 'court' }).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    });

    it('an account opened with Google sets its first password within 10 minutes of signing in, signing the others out', async () => {
      const { device, address } = await signUp('social');
      const other = await signIn(address);
      const user = await socialOnly(address);
      const profile = await http().get('/v1/me').set('cookie', device.cookie).expect(200);
      expect(profile.body).toMatchObject({ hasPassword: false, providers: ['google'] });

      const res = await change(device, { new: NEW_PASS }).expect(200);
      expect(res.body).toEqual({ staysSignedIn: true });
      device.take(res);
      await me(device).expect(200);
      await me(other).expect(401);
      expect((await sessionOf(other)).revokedAt).not.toBeNull();
      await signIn(address, LAPTOP, NEW_PASS);
      const after = await http().get('/v1/me').set('cookie', device.cookie).expect(200);
      expect(after.body).toMatchObject({ id: user.id, hasPassword: true, providers: ['google'] });
      expect(await subjectsTo(address)).toContain('Votre mot de passe a été modifié');
    });

    it('a first password from a sign-in older than 10 minutes is refused: 403 REAUTH_REQUIRED, nothing changes', async () => {
      const { device, address } = await signUp('social-stale');
      const other = await signIn(address);
      await socialOnly(address);
      await signedInLongAgo(device);

      const res = await change(device, { new: NEW_PASS }).expect(403);
      expect(res.body.error.code).toBe('REAUTH_REQUIRED');
      expect(res.body.error.message).toMatch(/reconnectez-vous avec Google ou Facebook/);
      const row = await prisma.user.findUniqueOrThrow({ where: { email: address } });
      expect(row.passwordHash).toBeNull();
      expect(row.credentialsChangedAt).toBeNull();
      await me(device).expect(200);
      await me(other).expect(200);
      expect(await subjectsTo(address)).not.toContain('Votre mot de passe a été modifié');
    });

    it('a first password asked with a token that names no session is refused', async () => {
      const { device, address } = await signUp('social-nosid');
      const user = await socialOnly(address);
      // A token signed just before the cut-over, still valid then: it names no session.
      const at = SID_REQUIRED_AFTER.getTime();
      const legacy = signer(() => at - 60_000).sign({ sub: user.id });
      vi.spyOn(Date, 'now').mockImplementation(() => at + 60_000);
      const res = await http()
        .post('/v1/auth/password/change')
        .set('cookie', `access_token=${legacy}; refresh_token=${device.refresh}`)
        .send({ new: NEW_PASS })
        .expect(403);
      expect(res.body.error.code).toBe('REAUTH_REQUIRED');
    });

    it('five wrong current passwords a minute: the sixth try is refused, even the right one', async () => {
      const { device } = await signUp('limit');
      for (let i = 0; i < 5; i++) await change(device, { current: `faux-${i}`, new: NEW_PASS }).expect(400);
      await change(device, { current: READER_PASS, new: NEW_PASS }).expect(429);
    });
  });

  describe('devices', () => {
    const list = (device: Device) => http().get('/v1/me/sessions').set('cookie', device.cookie);

    it('list, revoke one, revoke others', async () => {
      const { device: phone, address } = await signUp('devices');
      const laptop = await signIn(address, LAPTOP);
      const unknown = await signIn(address, 'curl/8.5');

      const rows = (await list(phone).expect(200)).body as { id: string; device: string | null; current: boolean }[];
      expect(rows).toHaveLength(3);
      expect(rows.filter((row) => row.current)).toEqual([expect.objectContaining({ id: (await sessionOf(phone)).id })]);
      expect(new Set(rows.map((row) => row.device))).toEqual(new Set(['Chrome · Android', 'Firefox · Windows', null]));
      expect(JSON.stringify(rows)).not.toMatch(/token/i);

      // One row: that device is out at once (its access token too), the others stay.
      const laptopSession = (await sessionOf(laptop)).id;
      await http().delete(`/v1/me/sessions/${laptopSession}`).set('cookie', phone.cookie).expect(204);
      await me(laptop).expect(401);
      await http().post('/v1/auth/refresh').set('cookie', laptop.cookie).expect(401);
      await me(unknown).expect(200);
      expect((await list(phone).expect(200)).body).toHaveLength(2);

      // « Déconnecter les autres »: only this one is left.
      await http().post('/v1/me/sessions/revoke-others').set('cookie', phone.cookie).expect(204);
      await me(unknown).expect(401);
      await me(phone).expect(200);
      const left = (await list(phone).expect(200)).body as { current: boolean }[];
      expect(left).toEqual([expect.objectContaining({ current: true })]);
    });

    it('foreign session 404: another reader’s session id revokes nothing', async () => {
      const { device: mine } = await signUp('mine');
      const { device: theirs } = await signUp('theirs');
      const theirSession = (await sessionOf(theirs)).id;

      const res = await http().delete(`/v1/me/sessions/${theirSession}`).set('cookie', mine.cookie).expect(404);
      expect(res.body.error.code).toBe('SESSION_NOT_FOUND');
      expect((await sessionOf(theirs)).revokedAt).toBeNull();
      await me(theirs).expect(200);
      await http().delete('/v1/me/sessions/inconnue').set('cookie', mine.cookie).expect(404);
    });

    it('signing this device out from the list clears its cookies', async () => {
      const { device } = await signUp('self');
      const res = await http().delete(`/v1/me/sessions/${(await sessionOf(device)).id}`).set('cookie', device.cookie).expect(204);
      expect(cookieValue(res, 'access_token')).toBe('');
      await me(device).expect(401);
    });

    it('a sign-out ends the access token at once, not after its 15 minutes', async () => {
      const { device } = await signUp('logout');
      const access = device.jar.get('access_token')!;
      await http().post('/v1/auth/logout').set('cookie', device.cookie).expect(204);
      await http().get('/v1/auth/me').set('cookie', `access_token=${access}`).expect(401);
    });

    it('an access token naming a session that is not its own is refused', async () => {
      const { device: mine } = await signUp('forged-mine');
      const { device: theirs } = await signUp('forged-theirs');
      const id = (await me(mine).expect(200)).body.id as string;
      const forged = signer().sign({ sub: id, sid: (await sessionOf(theirs)).id });
      await http().get('/v1/auth/me').set('cookie', `access_token=${forged}`).expect(401);
    });

    it('a token naming a session that does not exist, or a sid that is not a string, is refused', async () => {
      const { device } = await signUp('ghost');
      const id = (await me(device).expect(200)).body.id as string;
      for (const sid of ['sans-session', 42, null])
        await http().get('/v1/auth/me').set('cookie', `access_token=${signer().sign({ sub: id, sid })}`).expect(401);
      // Even signed before the cut-over, a `sid` that is not a string is no legacy token.
      const at = SID_REQUIRED_AFTER.getTime();
      vi.spyOn(Date, 'now').mockImplementation(() => at + 60_000);
      for (const sid of [42, null])
        await http().get('/v1/auth/me').set('cookie', `access_token=${signer(() => at - 60_000).sign({ sub: id, sid })}`).expect(401);
    });

    it('a token whose session is past its absolute end is refused', async () => {
      const { device } = await signUp('ended');
      await prisma.session.update({ where: { id: (await sessionOf(device)).id }, data: { expiresAt: new Date(Date.now() - 1_000) } });
      await me(device).expect(401);
    });

    it('a token without sid signed after the cut-over is refused, and so is one with no date', async () => {
      const { device } = await signUp('nosid');
      const id = (await me(device).expect(200)).body.id as string;
      await http().get('/v1/auth/me').set('cookie', `access_token=${signer().sign({ sub: id })}`).expect(401);
      // Neither `sid` nor `iat`: nothing dates it before the cut-over, so it is no legacy token.
      const at = SID_REQUIRED_AFTER.getTime();
      vi.spyOn(Date, 'now').mockImplementation(() => at + 60_000);
      const undated = (claims: object) => hs256({ iss: TOKEN_ISSUER, aud: TOKEN_AUDIENCE, sub: id, exp: Math.floor(at / 1000) + 600, ...claims });
      await http().get('/v1/auth/me').set('cookie', `access_token=${undated({ iat: Math.floor(at / 1000) - 60 })}`).expect(200);
      await http().get('/v1/auth/me').set('cookie', `access_token=${undated({})}`).expect(401);
      await http().get('/v1/auth/me').set('cookie', `access_token=${undated({ iat: 'hier' })}`).expect(401);
    });

    it('a token from before the cut-over (no sid) still reads, but must renew before listing or signing out devices', async () => {
      const { device } = await signUp('legacy');
      const id = (await me(device).expect(200)).body.id as string;
      const at = SID_REQUIRED_AFTER.getTime();
      const legacy = signer(() => at - 60_000).sign({ sub: id });
      vi.spyOn(Date, 'now').mockImplementation(() => at + 60_000);
      const cookie = `access_token=${legacy}`;
      await http().get('/v1/auth/me').set('cookie', cookie).expect(200);
      await http().get('/v1/me/sessions').set('cookie', cookie).expect(401);
      await http().post('/v1/me/sessions/revoke-others').set('cookie', cookie).expect(401);
      expect((await sessionOf(device)).revokedAt).toBeNull();
    });

    it('the guard reads the account and the session in one query', async () => {
      const { device } = await signUp('one-query');
      const raw = vi.spyOn(prisma, '$queryRaw');
      const findUser = vi.spyOn(prisma.user, 'findFirst');
      const findSession = vi.spyOn(prisma.session, 'findUnique');
      await me(device).expect(200);
      expect(raw).toHaveBeenCalledTimes(1);
      expect(findUser).not.toHaveBeenCalled();
      expect(findSession).not.toHaveBeenCalled();
    });
  });

  describe('deletion', () => {
    it('the word is « SUPPRIMER » or « DELETE », as typed on /fr or /en; any other word, empty or lower-case is refused (story 12-08)', async () => {
      for (const confirmation of ['delete', 'Delete', 'EFFACER', '', ' ', 'SUPPRIMER DELETE']) {
        const { device } = await signUp(`delete-word-${confirmation.trim().length}-${Math.random().toString(36).slice(2, 7)}`);
        const refused = await http().delete('/v1/me').set('cookie', device.cookie).send({ confirmation, current: READER_PASS }).expect(400);
        expect(refused.body.error).toMatchObject({ code: 'VALIDATION_FAILED', details: [expect.objectContaining({ field: 'confirmation' })] });
        await me(device).expect(200);
      }
      const english = await signUp('delete-word-en');
      await http().delete('/v1/me').set('cookie', english.device.cookie).send({ confirmation: 'DELETE', current: READER_PASS }).expect(204);
      expect(await prisma.user.findUnique({ where: { email: english.address } })).toBeNull();
      const french = await signUp('delete-word-fr');
      await http().delete('/v1/me').set('cookie', french.device.cookie).send({ confirmation: 'SUPPRIMER', current: READER_PASS }).expect(204);
      expect(await prisma.user.findUnique({ where: { email: french.address } })).toBeNull();
    });

    it('delete anonymises, frees the email, revokes', async () => {
      const { device: phone, address } = await signUp('delete');
      const laptop = await signIn(address);
      const user = await prisma.user.update({
        where: { email: address },
        data: { socialAccounts: { create: { provider: 'facebook', providerUserId: `f-${address}` } } },
      });

      // A pending emailed link (reset, confirmation) dies with the account.
      await http().post('/v1/auth/email/send-confirmation').set('cookie', phone.cookie).expect(202);
      await emails.idle();
      expect(await prisma.oneTimeToken.count({ where: { userId: user.id } })).toBeGreaterThan(0);

      const refused = await http().delete('/v1/me').set('cookie', phone.cookie).send({ confirmation: 'supprimer', current: READER_PASS }).expect(400);
      expect(refused.body.error.code).toBe('VALIDATION_FAILED');
      await http().delete('/v1/me').set('cookie', phone.cookie).send({}).expect(400);
      await me(phone).expect(200);

      const res = await http().delete('/v1/me').set('cookie', phone.cookie).send({ confirmation: 'SUPPRIMER', current: READER_PASS }).expect(204);
      expect(cookieValue(res, 'access_token')).toBe('');
      expect(cookieValue(res, 'refresh_token')).toBe('');
      expect(cookieValue(res, 'signed_in')).toBe('');

      const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, include: { socialAccounts: true } });
      expect(row).toMatchObject({
        name: DELETED_NAME,
        email: deletedEmail(user.id),
        passwordHash: null,
        emailVerifiedAt: null,
        socialAccounts: [],
      });
      expect(row.deletedAt).not.toBeNull();
      // Its sessions are gone, device labels with them.
      expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
      expect(await prisma.oneTimeToken.count({ where: { userId: user.id } })).toBe(0);
      // The old address heard it, the last email it gets: final, and what to do if it was not them.
      expect((await subjectsTo(address)).at(-1)).toBe('Votre compte Binah Shelf est supprimé');
      const notice = mail.to(address).at(-1)!.text;
      expect(notice).toMatch(/Ni le compte ni ses données ne peuvent être restaurés/);
      expect(notice).toMatch(/changez le mot de passe de votre boîte mail/);
      expect(notice).not.toMatch(/répondez/i);

      // No guard accepts the old tokens, on this device or another.
      for (const device of [phone, laptop]) {
        await me(device).expect(401);
        await http().get('/v1/me').set('cookie', device.cookie).expect(401);
        await http().post('/v1/auth/refresh').set('cookie', device.cookie).expect(401);
      }
      await http().post('/v1/auth/login').send({ email: address, password: READER_PASS }).expect(401);

      // The address is free: a new, separate account.
      const again = await http()
        .post('/v1/auth/register')
        .send({ name: 'Nouvelle Aïcha', email: address, password: READER_PASS, acceptTerms: true, termsVersion: TERMS_VERSION })
        .expect(201);
      expect(again.body.id).not.toBe(user.id);
    });

    it('an account with a password must give it: missing or wrong, nothing is deleted', async () => {
      const { device, address } = await signUp('delete-pass');
      const missing = await http().delete('/v1/me').set('cookie', device.cookie).send({ confirmation: 'SUPPRIMER' }).expect(400);
      expect(missing.body.error.code).toBe('INVALID_CREDENTIALS');
      const wrong = await http().delete('/v1/me').set('cookie', device.cookie).send({ confirmation: 'SUPPRIMER', current: 'pas-le-bon' }).expect(400);
      expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
      const row = await prisma.user.findUniqueOrThrow({ where: { email: address } });
      expect(row.deletedAt).toBeNull();
      await me(device).expect(200);
      expect(await subjectsTo(address)).not.toContain('Votre compte Binah Shelf est supprimé');
    });

    it('an account opened with Google deletes within 10 minutes of signing in, not from an older session', async () => {
      const { device, address } = await signUp('delete-social');
      const fresh = await signIn(address);
      const user = await socialOnly(address);
      await signedInLongAgo(device);
      const stale = await http().delete('/v1/me').set('cookie', device.cookie).send({ confirmation: 'SUPPRIMER' }).expect(403);
      expect(stale.body.error.code).toBe('REAUTH_REQUIRED');
      expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).deletedAt).toBeNull();

      await http().delete('/v1/me').set('cookie', fresh.cookie).send({ confirmation: 'SUPPRIMER' }).expect(204);
      expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).deletedAt).not.toBeNull();
      expect((await subjectsTo(address)).at(-1)).toBe('Votre compte Binah Shelf est supprimé');
    });
  });
});
