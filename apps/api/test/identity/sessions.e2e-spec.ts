import { CronExpression, SchedulerRegistry } from '@nestjs/schedule';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtSigner } from '@nestjs/authentication';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import {
  SESSION_CLEANUP_JOB,
  SessionCleanup,
} from '../../src/identity/session-cleanup.service.js';
import { SessionStore, refreshTokenId } from '../../src/identity/session.store.js';
import {
  TOKEN_AUDIENCE,
  TOKEN_ISSUER,
} from '../../src/identity/identity.config.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { TERMS_VERSION } from '../../src/identity/terms.js';

const READER_PASS = 'lecture8';
const DAY = 24 * 60 * 60 * 1000;
/** This file's own prefix: test files sharing the database clean up only their own users. */
const PREFIX = 'sessions-';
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

/** The value a response sets for `name`, `''` when it clears it, `undefined` when silent. */
function cookieValue(res: request.Response, name: string): string | undefined {
  const line = setCookies(res).find((c) => c.startsWith(`${name}=`));
  if (line === undefined) return undefined;
  const value = line.split(';')[0]!.slice(name.length + 1);
  return /max-age=0|expires=thu, 01 jan 1970/i.test(line) ? '' : value;
}

/** A browser's cookie jar, reduced to what these tests need. */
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

  header(...names: string[]): string {
    return [...this.jar]
      .filter(([name]) => names.length === 0 || names.includes(name))
      .map(([name, value]) => `${name}=${value}`)
      .join('; ');
  }

  get refresh(): string {
    return this.jar.get('refresh_token')!;
  }
}

describe('/v1/auth sessions: refresh, sign-out, expiry', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  const realNow = Date.now.bind(Date);

  /** Moves the clock forward: the refresh grace window and token lifetimes read Date.now. */
  const later = (ms: number) =>
    vi.spyOn(Date, 'now').mockImplementation(() => realNow() + ms);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterEach(() => vi.restoreAllMocks());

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

  async function signUp(
    label: string,
  ): Promise<{ device: Device; address: string }> {
    const address = email(label);
    const res = await http()
      .post('/v1/auth/register')
      .send({ name: 'Aïcha Bello', email: address, password: READER_PASS, acceptTerms: true, termsVersion: TERMS_VERSION })
      .expect(201);
    return { device: new Device().take(res), address };
  }

  async function signIn(address: string): Promise<Device> {
    const res = await http()
      .post('/v1/auth/login')
      .send({ email: address, password: READER_PASS })
      .expect(200);
    return new Device().take(res);
  }

  const refresh = (cookie: string) =>
    http().post('/v1/auth/refresh').set('cookie', cookie);

  /** Waits until the sign-out's revocation of this token's session is committed. */
  const revoked = async (refreshToken: string) => {
    for (let i = 0; i < 200; i++) {
      if ((await sessionOf(refreshToken)).revokedAt) return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error('the session was never revoked');
  };

  const sessionOf = async (refreshToken: string) =>
    (
      await prisma.refreshToken.findUniqueOrThrow({
        where: { id: refreshTokenId(refreshToken) },
        include: { session: true },
      })
    ).session;

  it('signing in also sets the signed_in hint: httpOnly, on the whole site, no secret in it', async () => {
    const res = await http()
      .post('/v1/auth/register')
      .send({ name: 'Aïcha', email: email('hint'), password: READER_PASS, acceptTerms: true, termsVersion: TERMS_VERSION })
      .expect(201);
    const hint = setCookies(res).find((c) => c.startsWith('signed_in='))!;
    expect(hint).toMatch(/^signed_in=1;/);
    expect(hint).toMatch(/HttpOnly/i);
    expect(hint).toMatch(/Path=\/(;|$)/);
    expect(hint).toMatch(/SameSite=Lax/i);
  });

  it('refresh rotates: new cookies, the session marked used, the reader still signed in', async () => {
    const { device } = await signUp('rotate');
    const before = await sessionOf(device.refresh);
    const old = Object.fromEntries(device.jar);
    later(5_000);

    const res = await refresh(device.header('refresh_token')).expect(200);

    expect(res.body).toMatchObject({ name: 'Aïcha Bello', role: 'READER' });
    expect(JSON.stringify(res.body)).not.toMatch(/token/i);
    device.take(res);
    expect(device.jar.get('refresh_token')).not.toBe(old.refresh_token);
    expect(device.jar.get('access_token')).not.toBe(old.access_token);
    expect(device.jar.get('signed_in')).toBe('1');
    const after = await sessionOf(device.refresh);
    expect(after.id).toBe(before.id);
    expect(after.lastUsedAt.getTime()).toBeGreaterThan(
      before.lastUsedAt.getTime(),
    );
    await http()
      .get('/v1/auth/me')
      .set('cookie', device.header('access_token'))
      .expect(200);
  });

  it('reused refresh token revokes its session, and only that one', async () => {
    const { device, address } = await signUp('reuse');
    const laptop = await signIn(address);
    const first = device.refresh;
    device.take(await refresh(device.header('refresh_token')).expect(200));
    const newest = device.refresh;

    // Past the grace window: the spent token presented again is a theft.
    later(21_000);
    const reused = await refresh(`refresh_token=${first}`).expect(401);
    expect(reused.body.error.code).toBe('UNAUTHENTICATED');

    expect((await sessionOf(newest)).revokedAt).not.toBeNull();
    await refresh(`refresh_token=${newest}`).expect(401);

    // The reader's other device is another session: it stays signed in.
    expect((await sessionOf(laptop.refresh)).revokedAt).toBeNull();
    laptop.take(await refresh(laptop.header('refresh_token')).expect(200));
    await http()
      .get('/v1/auth/me')
      .set('cookie', laptop.header('access_token'))
      .expect(200);
  });

  it('two tabs refreshing with the same token at once both stay signed in', async () => {
    const { device } = await signUp('tabs');
    const cookie = device.header('refresh_token');

    const [a, b] = await Promise.all([refresh(cookie), refresh(cookie)]);

    expect([a.status, b.status]).toEqual([200, 200]);
    expect(cookieValue(a, 'refresh_token')).toBe(
      cookieValue(b, 'refresh_token'),
    );
    const successor = cookieValue(a, 'refresh_token')!;
    expect((await sessionOf(successor)).revokedAt).toBeNull();
    await refresh(`refresh_token=${successor}`).expect(200);
  });

  it('within the grace window the spent token gives back the same successor, no new one', async () => {
    const { device } = await signUp('grace');
    const first = device.refresh;
    const one = await refresh(`refresh_token=${first}`).expect(200);
    later(15_000);
    const two = await refresh(`refresh_token=${first}`).expect(200);
    expect(cookieValue(two, 'refresh_token')).toBe(
      cookieValue(one, 'refresh_token'),
    );
    // The sign-in's own token (spent at once to name the session, story 02-06), the
    // register answer's, and one successor: no fourth.
    expect(
      await prisma.refreshToken.count({
        where: { sessionId: (await sessionOf(first)).id },
      }),
    ).toBe(3);
  });

  it('logout clears cookies and revokes', async () => {
    const { device } = await signUp('logout');
    const oldAccess = device.jar.get('access_token')!;
    const oldRefresh = device.refresh;

    const res = await http()
      .post('/v1/auth/logout')
      .set('cookie', device.header())
      .expect(204);

    for (const name of ['access_token', 'refresh_token', 'signed_in'])
      expect(cookieValue(res, name)).toBe('');
    const cleared = setCookies(res).find((c) =>
      c.startsWith('refresh_token='),
    )!;
    expect(cleared).toMatch(/Path=\/api\/v1\/auth/);
    for (const name of ['access_token', 'signed_in'])
      expect(
        setCookies(res).find((c) => c.startsWith(`${name}=`)),
      ).toMatch(/Path=\/(;|$)/);
    expect((await sessionOf(oldRefresh)).revokedAt).not.toBeNull();

    // The refresh token dies at once.
    await refresh(`refresh_token=${oldRefresh}`).expect(401);
    // The access token names its session (`sid`, story 02-06): it dies at once too,
    // not 15 minutes later.
    await http()
      .get('/v1/auth/me')
      .set('cookie', `access_token=${oldAccess}`)
      .expect(401);
  });

  it('logout is idempotent: 204 without a session, again, or with only the refresh cookie', async () => {
    await http().post('/v1/auth/logout').expect(204);
    await http()
      .post('/v1/auth/logout')
      .set('cookie', 'refresh_token=not-a-token')
      .expect(204);

    // An expired access token does not matter: sign-out is keyed on the refresh cookie.
    const { device } = await signUp('expired-access');
    const cookie = device.header('refresh_token');
    await http().post('/v1/auth/logout').set('cookie', cookie).expect(204);
    expect((await sessionOf(device.refresh)).revokedAt).not.toBeNull();
    await http().post('/v1/auth/logout').set('cookie', cookie).expect(204);
  });

  it('logout on one device keeps the other', async () => {
    const { device: phone, address } = await signUp('two-devices');
    const laptop = await signIn(address);
    expect((await sessionOf(phone.refresh)).id).not.toBe(
      (await sessionOf(laptop.refresh)).id,
    );

    await http()
      .post('/v1/auth/logout')
      .set('cookie', phone.header())
      .expect(204);

    laptop.take(await refresh(laptop.header('refresh_token')).expect(200));
    await http()
      .get('/v1/auth/me')
      .set('cookie', laptop.header('access_token'))
      .expect(200);
    await refresh(phone.header('refresh_token')).expect(401);
  });

  it('logout right after a refresh also refuses the spent token inside the grace window', async () => {
    const { device } = await signUp('logout-grace');
    const first = device.refresh;
    device.take(await refresh(`refresh_token=${first}`).expect(200));
    await http()
      .post('/v1/auth/logout')
      .set('cookie', device.header())
      .expect(204);
    await refresh(`refresh_token=${first}`).expect(401);
  });

  it('stale session refused: unused for more than 30 days', async () => {
    const { device } = await signUp('stale');
    later(31 * DAY);
    const res = await refresh(device.header('refresh_token')).expect(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('a session used within 30 days keeps going, every refresh renewing the 30 days', async () => {
    const { device } = await signUp('active');
    later(29 * DAY);
    device.take(await refresh(device.header('refresh_token')).expect(200));
    later(58 * DAY);
    await refresh(device.header('refresh_token')).expect(200);
  });

  it('a refused refresh clears the cookies, a missing one is a plain 401', async () => {
    const missing = await http().post('/v1/auth/refresh').expect(401);
    expect(missing.body.error.code).toBe('UNAUTHENTICATED');
    expect(setCookies(missing)).toEqual([]);

    const bad = await refresh('refresh_token=forged-value').expect(401);
    for (const name of ['access_token', 'refresh_token', 'signed_in'])
      expect(cookieValue(bad, name)).toBe('');
  });

  it('a leftover signed_in hint without a refresh cookie is cleared, so the browser stops trying', async () => {
    const res = await refresh('signed_in=1').expect(401);
    expect(cookieValue(res, 'signed_in')).toBe('');
  });

  it('a server error during refresh keeps the cookies: the session is still alive', async () => {
    const { device } = await signUp('blip');
    vi.spyOn(app.get(SessionStore), 'getRefreshToken').mockRejectedValueOnce(
      new Error('database unreachable'),
    );
    const failed = await refresh(device.header('refresh_token', 'signed_in')).expect(500);
    for (const name of ['access_token', 'refresh_token', 'signed_in'])
      expect(cookieValue(failed, name)).toBeUndefined();
    await refresh(device.header('refresh_token')).expect(200);
  });

  it('inside the grace window, a spent token of a session revoked meanwhile is refused', async () => {
    const { device } = await signUp('grace-revoked');
    const first = device.refresh;
    await refresh(`refresh_token=${first}`).expect(200);
    await app
      .get(SessionStore)
      .revokeRefreshTokenFamily((await sessionOf(first)).id);
    later(5_000);
    await refresh(`refresh_token=${first}`).expect(401);
  });

  it('logout while a refresh of the same token is in flight: that refresh is refused and clears the cookies, the spent token too', async () => {
    const { device } = await signUp('logout-inflight');
    const first = device.refresh;
    const store = app.get(SessionStore);
    const save = store.saveRefreshToken.bind(store);
    // Hold the rotation right after the library checked the session, before it returns.
    let reached = () => {};
    const atSave = new Promise<void>((resolve) => {
      reached = resolve;
    });
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.spyOn(store, 'saveRefreshToken').mockImplementationOnce(async (record) => {
      reached();
      await held;
      return save(record);
    });

    const inflight = refresh(`refresh_token=${first}`).then((res) => res);
    await atSave;
    // The sign-out revokes at once, then waits for the held rotation before answering.
    const signOut = http()
      .post('/v1/auth/logout')
      .set('cookie', `refresh_token=${first}`)
      .then((res) => res);
    await revoked(first);
    release();

    const res = await inflight;
    expect(res.status).toBe(401);
    for (const name of ['access_token', 'refresh_token', 'signed_in'])
      expect(cookieValue(res, name)).toBe('');
    expect((await signOut).status).toBe(204);
    later(5_000);
    await refresh(`refresh_token=${first}`).expect(401);
  });

  it('a sign-out that fails on the server still clears the cookies of this device', async () => {
    const { device } = await signUp('logout-blip');
    vi.spyOn(app.get(SessionStore), 'getRefreshToken').mockRejectedValueOnce(
      new Error('database unreachable'),
    );
    const failed = await http()
      .post('/v1/auth/logout')
      .set('cookie', device.header('access_token', 'refresh_token', 'signed_in'))
      .expect(500);
    for (const name of ['access_token', 'refresh_token', 'signed_in'])
      expect(cookieValue(failed, name)).toBe('');
  });

  it('a refresh past its last check when the sign-out lands answers first: the sign-out clears last', async () => {
    const { device } = await signUp('logout-last');
    const first = device.refresh;
    const store = app.get(SessionStore);
    const save = store.saveRefreshToken.bind(store);
    const isRevoked = store.isRefreshTokenFamilyRevoked.bind(store);
    // Hold the rotation after its own last revocation check said "live" (the one after
    // the successor is saved), as if the sign-out's revocation landed right then.
    let saved = false;
    vi.spyOn(store, 'saveRefreshToken').mockImplementationOnce(async (record) => {
      await save(record);
      saved = true;
    });
    let reached = () => {};
    const atLastCheck = new Promise<void>((resolve) => {
      reached = resolve;
    });
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const spy = vi
      .spyOn(store, 'isRefreshTokenFamilyRevoked')
      .mockImplementation(async (familyId) => {
        const answer = await isRevoked(familyId);
        if (saved) {
          saved = false;
          reached();
          await held;
        }
        return answer;
      });

    const inflight = refresh(`refresh_token=${first}`).then((res) => res);
    await atLastCheck;
    let signedOut = false;
    const signOut = http()
      .post('/v1/auth/logout')
      .set('cookie', `refresh_token=${first}`)
      .then((res) => {
        signedOut = true;
        return res;
      });
    await revoked(first);
    await new Promise((resolve) => setTimeout(resolve, 50));
    // The session is revoked, yet the sign-out has not answered: it waits for the refresh.
    expect(signedOut).toBe(false);
    release();

    const res = await inflight;
    expect(res.status).toBe(200);
    const out = await signOut;
    expect(out.status).toBe(204);
    for (const name of ['access_token', 'refresh_token', 'signed_in'])
      expect(cookieValue(out, name)).toBe('');
    spy.mockRestore();
  });

  it('inside the grace window, a spent token of a deleted account is refused', async () => {
    const { device, address } = await signUp('grace-deleted');
    const first = device.refresh;
    await refresh(`refresh_token=${first}`).expect(200);
    await prisma.user.update({
      where: { email: address },
      data: { deletedAt: new Date() },
    });
    later(5_000);
    await refresh(`refresh_token=${first}`).expect(401);
  });

  it('inside the grace window, a spent token of a session past its absolute end is refused', async () => {
    const { device } = await signUp('grace-ended');
    const first = device.refresh;
    await refresh(`refresh_token=${first}`).expect(200);
    await prisma.session.update({
      where: { id: (await sessionOf(first)).id },
      data: { expiresAt: new Date(realNow() - 1_000) },
    });
    later(5_000);
    await refresh(`refresh_token=${first}`).expect(401);
  });

  it('a deleted account cannot refresh', async () => {
    const { device, address } = await signUp('deleted');
    await prisma.user.update({
      where: { email: address },
      data: { deletedAt: new Date() },
    });
    await refresh(device.header('refresh_token')).expect(401);
    expect((await sessionOf(device.refresh)).revokedAt).not.toBeNull();
  });

  it('access tokens allow 30 s of clock skew, not more', async () => {
    const { device, address } = await signUp('skew');
    const user = await prisma.user.findUniqueOrThrow({
      where: { email: address },
    });
    // Each names the device's live session (`sid`, story 02-06), as every token signed now.
    const sid = (await sessionOf(device.refresh)).id;
    const signAt = (ms: number) =>
      new JwtSigner({
        key: process.env.JWT_SECRET!,
        issuer: TOKEN_ISSUER,
        audience: TOKEN_AUDIENCE,
        ttl: '15m',
        now: () => realNow() + ms,
      }).sign({ sub: user.id, sid });
    const me = (token: string) =>
      http().get('/v1/auth/me').set('cookie', `access_token=${token}`);

    await me(signAt(-15 * 60 * 1000 - 20_000)).expect(200); // expired 20 s ago, within the 30 s leeway
    await me(signAt(-15 * 60 * 1000 - 40_000)).expect(401); // expired 40 s ago
  });

  it('the daily job deletes sessions revoked or expired for more than 30 days, nothing else', async () => {
    const { address } = await signUp('cleanup');
    const user = await prisma.user.findUniqueOrThrow({
      where: { email: address },
    });
    const now = realNow();
    const make = (data: {
      revokedAt?: Date;
      expiresAt?: Date;
      lastUsedAt?: Date;
    }) =>
      prisma.session.create({
        data: {
          id: randomUUID(),
          userId: user.id,
          expiresAt: data.expiresAt ?? new Date(now + 100 * DAY),
          lastUsedAt: data.lastUsedAt ?? new Date(now),
          revokedAt: data.revokedAt ?? null,
        },
      });
    const revokedLongAgo = await make({ revokedAt: new Date(now - 31 * DAY) });
    const revokedRecently = await make({ revokedAt: new Date(now - 2 * DAY) });
    const endedLongAgo = await make({ expiresAt: new Date(now - 31 * DAY) });
    const endedRecently = await make({ expiresAt: new Date(now - 2 * DAY) });
    // Its last token died 30 days after its last use, more than 30 days ago.
    const idleLongAgo = await make({ lastUsedAt: new Date(now - 61 * DAY) });
    const idleRecently = await make({ lastUsedAt: new Date(now - 45 * DAY) });
    const active = await make({});

    // purge() runs over the whole test database: the assertions only read this test's ids.
    await app.get(SessionCleanup).purge(new Date(now));

    const left = await prisma.session.findMany({
      where: {
        id: {
          in: [
            revokedLongAgo,
            revokedRecently,
            endedLongAgo,
            endedRecently,
            idleLongAgo,
            idleRecently,
            active,
          ].map((s) => s.id),
        },
      },
      select: { id: true },
    });
    expect(left.map((s) => s.id).sort()).toEqual(
      [revokedRecently.id, endedRecently.id, idleRecently.id, active.id].sort(),
    );
  });

  it('the daily job keeps every spent token of a live session, so a replay is still caught as a reuse', async () => {
    const { address } = await signUp('cleanup-tokens');
    const user = await prisma.user.findUniqueOrThrow({
      where: { email: address },
    });
    const now = realNow();
    const session = await prisma.session.create({
      data: {
        id: randomUUID(),
        userId: user.id,
        expiresAt: new Date(now + 100 * DAY),
        lastUsedAt: new Date(now),
      },
    });
    const token = (expiresAt: Date, usedAt: Date | null) =>
      prisma.refreshToken.create({
        data: {
          id: randomUUID(),
          sessionId: session.id,
          createdAt: new Date(expiresAt.getTime() - 30 * DAY),
          expiresAt,
          usedAt,
        },
      });
    const spentLongAgo = await token(new Date(now - 31 * DAY), new Date(now - 60 * DAY));
    const spentRecently = await token(new Date(now - 2 * DAY), new Date(now - 31 * DAY));
    const newest = await token(new Date(now + 30 * DAY), null);

    // purge() runs over the whole test database: the assertions only read this test's ids.
    await app.get(SessionCleanup).purge(new Date(now));

    const left = await prisma.refreshToken.findMany({
      where: { sessionId: session.id },
      select: { id: true },
    });
    expect(left.map((t) => t.id).sort()).toEqual(
      [spentLongAgo.id, spentRecently.id, newest.id].sort(),
    );
  });

  it('the cleanup runs every day at 3 am: the job is registered with the scheduler', () => {
    const job = app.get(SchedulerRegistry).getCronJob(SESSION_CLEANUP_JOB);
    expect(String(job.cronTime.source)).toBe(CronExpression.EVERY_DAY_AT_3AM);
  });
});
