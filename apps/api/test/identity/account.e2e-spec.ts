import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtSigner } from '@nestjs/authentication';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { deletedEmail, DELETED_NAME } from '../../src/identity/account.service.js';
import { TOKEN_AUDIENCE, TOKEN_ISSUER } from '../../src/identity/identity.config.js';
import { refreshTokenId } from '../../src/identity/session.store.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { emailWith, setCookies } from './account-email-helpers.js';

const READER_PASS = 'lecture8';
const NEW_PASS = 'nouveau-pass9';
/** This file's own prefix: test files sharing the database clean up only their own users. */
const PREFIX = 'account-';
const email = emailWith(PREFIX);

const PHONE = 'Mozilla/5.0 (Linux; Android 14; TECNO KJ5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const LAPTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0';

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
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
  });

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
      .send({ name: 'Aïcha Ngono', email: address, password: READER_PASS })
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

      const res = await change(phone, { current: READER_PASS, new: NEW_PASS }).expect(204);
      phone.take(res);
      expect(cookieValue(res, 'access_token')).toBeTruthy();
      expect(cookieValue(res, 'refresh_token')).toBeTruthy();

      await me(phone).expect(200);
      expect((await sessionOf(phone)).id).toBe(phoneSession);
      expect((await sessionOf(phone)).revokedAt).toBeNull();
      for (const other of [laptop, tablet]) {
        await me(other).expect(401);
        await http().post('/v1/auth/refresh').set('cookie', other.cookie).expect(401);
        expect((await sessionOf(other)).revokedAt).not.toBeNull();
      }
      await http().post('/v1/auth/login').send({ email: address, password: READER_PASS }).expect(401);
      await signIn(address, LAPTOP, NEW_PASS);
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

    it('an account opened with Google sets its first password without a current one', async () => {
      const { device, address } = await signUp('social');
      const user = await prisma.user.update({
        where: { email: address },
        data: { passwordHash: null, socialAccounts: { create: { provider: 'google', providerUserId: `g-${address}` } } },
      });
      const profile = await http().get('/v1/me').set('cookie', device.cookie).expect(200);
      expect(profile.body).toMatchObject({ hasPassword: false, providers: ['google'] });

      device.take(await change(device, { new: NEW_PASS }).expect(204));
      await me(device).expect(200);
      await signIn(address, LAPTOP, NEW_PASS);
      const after = await http().get('/v1/me').set('cookie', device.cookie).expect(200);
      expect(after.body).toMatchObject({ id: user.id, hasPassword: true, providers: ['google'] });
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
      const forged = new JwtSigner({
        key: process.env.JWT_SECRET!,
        issuer: TOKEN_ISSUER,
        audience: TOKEN_AUDIENCE,
        ttl: '15m',
      }).sign({ sub: id, sid: (await sessionOf(theirs)).id });
      await http().get('/v1/auth/me').set('cookie', `access_token=${forged}`).expect(401);
    });

    it('a token from before 02-06 (no sid) still reads, but must renew before « Déconnecter les autres »', async () => {
      const { device } = await signUp('legacy');
      const id = (await me(device).expect(200)).body.id as string;
      const legacy = new JwtSigner({
        key: process.env.JWT_SECRET!,
        issuer: TOKEN_ISSUER,
        audience: TOKEN_AUDIENCE,
        ttl: '15m',
      }).sign({ sub: id });
      const rows = (await http().get('/v1/me/sessions').set('cookie', `access_token=${legacy}`).expect(200)).body as { current: boolean }[];
      expect(rows.every((row) => !row.current)).toBe(true);
      await http().post('/v1/me/sessions/revoke-others').set('cookie', `access_token=${legacy}`).expect(401);
      expect((await sessionOf(device)).revokedAt).toBeNull();
    });
  });

  describe('deletion', () => {
    it('delete anonymises, frees the email, revokes', async () => {
      const { device: phone, address } = await signUp('delete');
      const laptop = await signIn(address);
      const user = await prisma.user.update({
        where: { email: address },
        data: { socialAccounts: { create: { provider: 'facebook', providerUserId: `f-${address}` } } },
      });

      const refused = await http().delete('/v1/me').set('cookie', phone.cookie).send({ confirmation: 'supprimer' }).expect(400);
      expect(refused.body.error.code).toBe('VALIDATION_FAILED');
      await http().delete('/v1/me').set('cookie', phone.cookie).send({}).expect(400);
      await me(phone).expect(200);

      const res = await http().delete('/v1/me').set('cookie', phone.cookie).send({ confirmation: 'SUPPRIMER' }).expect(204);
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
      expect(await prisma.session.count({ where: { userId: user.id, revokedAt: null } })).toBe(0);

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
        .send({ name: 'Nouvelle Aïcha', email: address, password: READER_PASS })
        .expect(201);
      expect(again.body.id).not.toBe(user.id);
    });
  });
});
