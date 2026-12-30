import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { type MailMessage, MailSender } from '../../src/common/mail/mail-sender.js';
import { OneTimeTokens } from '../../src/identity/one-time-tokens.js';
import { resetSecondFactor, type SecondFactorTables } from '../../src/identity/scripts/reset-second-factor.js';
import { SecondFactorAttempts } from '../../src/identity/second-factor/second-factor-attempts.js';
import { openSecret, readSecondFactorKey } from '../../src/identity/second-factor/second-factor-secrets.js';
import { base32Decode, stepAt, TOTP_STEP_SECONDS, totpAt } from '../../src/identity/second-factor/totp.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { TERMS_VERSION } from '../../src/identity/terms.js';

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'second-factor-e2e-';
const PASS = 'guichet-pass8';
const HOUR = 3_600_000;
const AUDIT_ACTIONS = ['SECOND_FACTOR_ENROLLED', 'SECOND_FACTOR_VERIFIED', 'SECOND_FACTOR_FAILED', 'SECOND_FACTOR_RECOVERY_USED', 'SECOND_FACTOR_RESET'];

class SilentMail extends MailSender {
  send(_message: MailMessage): Promise<void> {
    return Promise.resolve();
  }
}

/** A browser's cookies: what the API sets, kept and sent back. */
class Device {
  readonly jar = new Map<string, string>();
  take(res: request.Response): this {
    const raw = res.headers['set-cookie'] as unknown;
    for (const line of Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : []) {
      const [pair] = line.split(';');
      const name = pair!.slice(0, pair!.indexOf('='));
      const value = pair!.slice(pair!.indexOf('=') + 1);
      if (/max-age=0|expires=thu, 01 jan 1970/i.test(line)) this.jar.delete(name);
      else this.jar.set(name, value);
    }
    return this;
  }
  get cookie(): string {
    return [...this.jar].map(([name, value]) => `${name}=${value}`).join('; ');
  }
}

describe('the admin second factor (story 10-07)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  const key = readSecondFactorKey({ NODE_ENV: 'test', SECOND_FACTOR_KEY: process.env.SECOND_FACTOR_KEY });

  type Admin = { id: string; email: string; device: Device };

  async function admin(label: string): Promise<Admin> {
    const email = `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
    const res = await http().post('/v1/auth/register').send({ name: `Guichet ${label}`, email, password: PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
    const user = await prisma.user.update({ where: { email }, data: { role: 'ADMIN', emailVerifiedAt: new Date() } });
    return { id: user.id, email, device: new Device().take(res) };
  }

  /** Another device of the same account: a sign-in of its own, its own session. */
  async function signIn(who: Admin): Promise<Device> {
    return new Device().take(await http().post('/v1/auth/login').send({ email: who.email, password: PASS }).expect(200));
  }

  const as = (device: Device) => ({
    get: (url: string) => http().get(url).set('Cookie', device.cookie),
    post: (url: string, body?: object) => http().post(url).set('Cookie', device.cookie).send(body ?? {}),
  });

  /** The code the admin's app shows `offset` steps from now, read from the stored (sealed) secret. */
  async function codeOf(who: Admin, offset = 0): Promise<string> {
    return codeAt(who, stepAt(Date.now()) + offset);
  }

  async function codeAt(who: Admin, step: number): Promise<string> {
    const row = await prisma.secondFactor.findUniqueOrThrow({ where: { userId: who.id } });
    const secret = openSecret(key, { ciphertext: Buffer.from(row.secretCiphertext), iv: Buffer.from(row.secretIv) }, who.id);
    return totpAt(secret, step);
  }

  /**
   * Waits, if needed, for a fresh step: a code computed `offset` steps from the test's clock must
   * still be that far from the server's when it arrives, even on a loaded machine (the verify run of
   * 14/12 crossed a step boundary between the two and saw « −1 » as « −2 »).
   */
  async function freshStep(margin = 10_000): Promise<void> {
    const left = TOTP_STEP_SECONDS * 1000 - (Date.now() % (TOTP_STEP_SECONDS * 1000));
    if (left < margin) await new Promise((resolve) => setTimeout(resolve, left + 50));
  }

  /** The step last accepted: its code, and earlier ones, are spent. */
  const spentStep = async (who: Admin) => Number((await prisma.secondFactor.findUniqueOrThrow({ where: { userId: who.id } })).lastUsedStep);

  async function enrolled(label: string): Promise<Admin & { recoveryCodes: string[] }> {
    const who = await admin(label);
    await as(who.device).post('/v1/me/second-factor/setup').expect(200);
    const res = await as(who.device).post('/v1/me/second-factor/confirm', { code: await codeOf(who) }).expect(200);
    return { ...who, recoveryCodes: res.body.recoveryCodes };
  }

  const journal = (userId: string) =>
    prisma.auditEntry.findMany({ where: { subjectId: userId, action: { in: AUDIT_ACTIONS } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
  const desk = (device: Device) => as(device).get('/v1/admin/ping');

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(MailSender).useValue(new SilentMail()).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    const users = await prisma.user.findMany({ where: { email: { startsWith: PREFIX, endsWith: '@example.com' } }, select: { id: true } });
    const userIds = users.map((u) => u.id);
    await prisma.auditEntry.deleteMany({ where: { subjectId: { in: userIds }, action: { in: AUDIT_ACTIONS } } });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  it('first time: setup gives the secret and the otpauth URI; a wrong code does not enrol; a right one enrols, opens the desk and shows 10 recovery codes once', async () => {
    const who = await admin('first');
    expect((await as(who.device).get('/v1/me/second-factor').expect(200)).body).toEqual({ enrolled: false, validUntil: null });
    expect((await desk(who.device).expect(403)).body.error.code).toBe('SECOND_FACTOR_REQUIRED');
    // Verify before any setup: nothing to check against.
    expect((await as(who.device).post('/v1/me/second-factor/verify', { code: '123456' }).expect(409)).body.error.code).toBe('SECOND_FACTOR_NOT_ENROLLED');

    const setup = (await as(who.device).post('/v1/me/second-factor/setup').expect(200)).body;
    expect(setup.secret).toMatch(/^[A-Z2-7]{32}$/);
    const uri = new URL(setup.otpauthUri);
    expect(decodeURIComponent(uri.pathname)).toBe(`/Binah Shelf:${who.email}`);
    expect(uri.searchParams.get('secret')).toBe(setup.secret);
    expect(uri.searchParams.get('issuer')).toBe('Binah Shelf');
    // The secret is stored sealed, never in clear.
    const row = await prisma.secondFactor.findUniqueOrThrow({ where: { userId: who.id } });
    expect(row.confirmedAt).toBeNull();
    expect(Buffer.from(row.secretCiphertext).includes(base32Decode(setup.secret))).toBe(false);
    expect(Buffer.from(row.secretCiphertext).toString('latin1')).not.toContain(setup.secret);
    const right = totpAt(base32Decode(setup.secret), stepAt(Date.now()));
    const wrong = right === '000000' ? '000001' : '000000';
    expect((await as(who.device).post('/v1/me/second-factor/confirm', { code: wrong }).expect(400)).body.error.code).toBe('SECOND_FACTOR_INVALID');
    expect((await prisma.secondFactor.findUniqueOrThrow({ where: { userId: who.id } })).confirmedAt).toBeNull();
    expect((await desk(who.device).expect(403)).body.error.code).toBe('SECOND_FACTOR_REQUIRED');

    const confirmed = (await as(who.device).post('/v1/me/second-factor/confirm', { code: right }).expect(200)).body;
    expect(confirmed.recoveryCodes).toHaveLength(10);
    expect(new Set(confirmed.recoveryCodes).size).toBe(10);
    expect(Date.parse(confirmed.validUntil)).toBeGreaterThan(Date.now() + 11.9 * HOUR);
    await desk(who.device).expect(200);
    expect((await as(who.device).get('/v1/me/second-factor').expect(200)).body).toEqual({ enrolled: true, validUntil: confirmed.validUntil });

    // Shown once: a second setup or confirm is refused, the codes are stored hashed only.
    expect((await as(who.device).post('/v1/me/second-factor/setup').expect(409)).body.error.code).toBe('SECOND_FACTOR_ENROLLED');
    expect((await as(who.device).post('/v1/me/second-factor/confirm', { code: right }).expect(409)).body.error.code).toBe('SECOND_FACTOR_ENROLLED');
    const stored = await prisma.recoveryCode.findMany({ where: { userId: who.id } });
    expect(stored).toHaveLength(10);
    for (const { codeHash } of stored) for (const code of confirmed.recoveryCodes) expect(codeHash).not.toContain(code);
  });

  it('a correct code opens the desk for 12 hours on that session only; another session still asks; the same code is refused the second time', async () => {
    const who = await enrolled('code');
    const other = await signIn(who);
    expect((await desk(other).expect(403)).body.error.code).toBe('SECOND_FACTOR_REQUIRED');

    // The code used at enrolment is spent: the same step is refused, the next one accepted (±30 s).
    const spent = await spentStep(who);
    expect((await as(other).post('/v1/me/second-factor/verify', { code: await codeAt(who, spent) }).expect(400)).body.error.code).toBe('SECOND_FACTOR_INVALID');
    const next = await codeAt(who, spent + 1);
    const verified = (await as(other).post('/v1/me/second-factor/verify', { code: next }).expect(200)).body;
    expect(verified.recoveryCodesLeft).toBe(10);
    // Journaled, without the code (review 4, P2).
    const line = (await journal(who.id)).at(-1)!;
    expect(line).toMatchObject({ action: 'SECOND_FACTOR_VERIFIED', actorId: who.id, after: {} });
    expect(JSON.stringify(line)).not.toContain(next);
    await desk(other).expect(200);
    expect((await as(other).post('/v1/me/second-factor/verify', { code: next }).expect(400)).body.error.code).toBe('SECOND_FACTOR_INVALID');

    // A third device signed in now still asks.
    const third = await signIn(who);
    expect((await desk(third).expect(403)).body.error.code).toBe('SECOND_FACTOR_REQUIRED');

    // 12 hours: just under, still open; at 12 hours, asked again.
    const sessionOf = async () => (await prisma.session.findFirstOrThrow({ where: { userId: who.id, secondFactorAt: { not: null }, revokedAt: null }, orderBy: { secondFactorAt: 'desc' } })).id;
    const sid = await sessionOf();
    await prisma.session.update({ where: { id: sid }, data: { secondFactorAt: new Date(Date.now() - 12 * HOUR + 60_000) } });
    await desk(other).expect(200);
    await prisma.session.update({ where: { id: sid }, data: { secondFactorAt: new Date(Date.now() - 12 * HOUR) } });
    expect((await desk(other).expect(403)).body.error.code).toBe('SECOND_FACTOR_REQUIRED');
  });

  it('accepts one step either side (±30 s), never two', async () => {
    const who = await enrolled('drift');
    const other = await signIn(who);
    await freshStep();
    expect((await as(other).post('/v1/me/second-factor/verify', { code: await codeOf(who, 2) }).expect(400)).body.error.code).toBe('SECOND_FACTOR_INVALID');
    // The enrolment spent this step; one step later is still inside the window.
    await as(other).post('/v1/me/second-factor/verify', { code: await codeOf(who, 1) }).expect(200);
    const late = await enrolled('drift-late');
    // A code a step behind the server's clock, on a factor whose last step is older.
    await prisma.secondFactor.update({ where: { userId: late.id }, data: { lastUsedStep: BigInt(stepAt(Date.now()) - 5) } });
    const lateDevice = await signIn(late);
    await freshStep();
    await as(lateDevice).post('/v1/me/second-factor/verify', { code: await codeOf(late, -1) }).expect(200);
  }, 60_000);

  it('a recovery code opens the desk once, then is refused; the count left comes back; typing is forgiving', async () => {
    const who = await enrolled('recovery');
    const [first, second] = who.recoveryCodes;
    const one = await signIn(who);
    const typed = `${first!.slice(0, 5).toLowerCase()}-${first!.slice(5)}`;
    expect((await as(one).post('/v1/me/second-factor/verify', { recoveryCode: typed }).expect(200)).body.recoveryCodesLeft).toBe(9);
    await desk(one).expect(200);
    const two = await signIn(who);
    expect((await as(two).post('/v1/me/second-factor/verify', { recoveryCode: first }).expect(400)).body.error.code).toBe('SECOND_FACTOR_INVALID');
    expect((await desk(two).expect(403)).body.error.code).toBe('SECOND_FACTOR_REQUIRED');
    expect((await as(two).post('/v1/me/second-factor/verify', { recoveryCode: second }).expect(200)).body.recoveryCodesLeft).toBe(8);
    // Neither or both: refused before any check.
    for (const body of [{}, { code: '123456', recoveryCode: second }])
      expect((await as(two).post('/v1/me/second-factor/verify', body).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
  });

  it('5 wrong codes in 15 minutes → 429, even with the right code; the journal has the enrolment and the failures, never a code', async () => {
    const who = await enrolled('limit');
    const other = await signIn(who);
    const right = await codeOf(who, 1);
    const wrong = right === '999999' ? '999998' : '999999';
    for (let i = 0; i < 4; i++) await as(other).post('/v1/me/second-factor/verify', { code: wrong }).expect(400);
    await as(other).post('/v1/me/second-factor/verify', { recoveryCode: 'ZZZZZZZZZZ' }).expect(400);
    const locked = await as(other).post('/v1/me/second-factor/verify', { code: right }).expect(429);
    expect(locked.body.error).toMatchObject({ code: 'RATE_LIMITED', details: { limit: 'secondFactor' } });
    expect(locked.body.error.details.retryAfterSeconds).toBeGreaterThan(14 * 60);
    expect(locked.body.error.details.retryAfterSeconds).toBeLessThanOrEqual(15 * 60);
    expect((await as(other).post('/v1/me/second-factor/verify', { recoveryCode: who.recoveryCodes[0] }).expect(429)).body.error.code).toBe('RATE_LIMITED');
    // The lock holds 15 minutes, then lifts: second-factor-attempts.spec.ts (in-memory clock).
    expect((await desk(other).expect(403)).body.error.code).toBe('SECOND_FACTOR_REQUIRED');

    const lines = await journal(who.id);
    expect(lines.map((line) => line.action)).toEqual([
      'SECOND_FACTOR_ENROLLED',
      'SECOND_FACTOR_FAILED',
      'SECOND_FACTOR_FAILED',
      'SECOND_FACTOR_FAILED',
      'SECOND_FACTOR_FAILED',
      'SECOND_FACTOR_FAILED',
    ]);
    expect(lines.every((line) => line.actorId === who.id && line.subjectType === 'User')).toBe(true);
    const text = JSON.stringify(lines);
    for (const code of [right, wrong, 'ZZZZZZZZZZ', ...who.recoveryCodes]) expect(text).not.toContain(code);
    // Another account is not locked by these failures.
    const neighbour = await enrolled('limit-neighbour');
    await as(await signIn(neighbour)).post('/v1/me/second-factor/verify', { code: await codeOf(neighbour, 1) }).expect(200);
  });

  it('a 409 between locks never resets the count: the third lock within 24 hours lasts 24 hours, and the 429 says so (review 2)', async () => {
    const who = await enrolled('long-lock');
    const other = await signIn(who);
    // Two locks earlier today, both over (in-memory store, as a clock cannot be moved in e2e).
    const attempts = app.get(SecondFactorAttempts);
    const now = Date.now();
    for (const at of [now - 40 * 60_000, now - 25 * 60_000]) for (let i = 0; i < 5; i++) attempts.begin(who.id, at);
    // An error reachable on demand: confirm on an enrolled account answers 409, never a failure…
    expect((await as(other).post('/v1/me/second-factor/confirm', { code: '123456' }).expect(409)).body.error.code).toBe('SECOND_FACTOR_ENROLLED');
    const right = await codeOf(who, 1);
    const wrong = right === '999999' ? '999998' : '999999';
    for (let i = 0; i < 5; i++) await as(other).post('/v1/me/second-factor/verify', { code: wrong }).expect(400);
    // …and the earlier locks still count: this third one lasts 24 hours, and the 429 gives the real wait.
    const locked = await as(other).post('/v1/me/second-factor/verify', { code: right }).expect(429);
    expect(locked.body.error).toMatchObject({ code: 'RATE_LIMITED', details: { limit: 'secondFactor' } });
    expect(locked.body.error.details.retryAfterSeconds).toBeGreaterThan(23 * 60 * 60);
    expect(locked.body.error.message).not.toContain('15 minutes');
  });

  it('a recovery code used is journaled with the count left', async () => {
    const who = await enrolled('recovery-journal');
    await as(await signIn(who)).post('/v1/me/second-factor/verify', { recoveryCode: who.recoveryCodes[3] }).expect(200);
    const last = (await journal(who.id)).at(-1)!;
    expect(last).toMatchObject({ action: 'SECOND_FACTOR_RECOVERY_USED', after: { recoveryCodesLeft: 9 } });
  });

  it('sign-out, a password change and « Déconnecter tous les appareils » end the second factor', async () => {
    const who = await enrolled('ends');
    await desk(who.device).expect(200);
    // Password change: this device stays signed in, and proves the factor again.
    const changed = await as(who.device).post('/v1/auth/password/change', { current: PASS, new: `${PASS}-2` }).expect(200);
    who.device.take(changed);
    expect((await desk(who.device).expect(403)).body.error.code).toBe('SECOND_FACTOR_REQUIRED');
    const password = `${PASS}-2`;

    // « Déconnecter tous les appareils »: the other device's session (and its factor) ends.
    const other = new Device().take(await http().post('/v1/auth/login').send({ email: who.email, password }).expect(200));
    await as(other).post('/v1/me/second-factor/verify', { code: await codeOf(who, 1) }).expect(200);
    await desk(other).expect(200);
    await as(who.device).post('/v1/me/sessions/revoke-others').expect(204);
    await desk(other).expect(404);

    // Sign-out: the session ends with its factor.
    const third = new Device().take(await http().post('/v1/auth/login').send({ email: who.email, password }).expect(200));
    await as(third).post('/v1/me/second-factor/verify', { recoveryCode: who.recoveryCodes[0] }).expect(200);
    const access = third.cookie;
    await as(third).post('/v1/auth/logout').expect(204);
    // The old access cookie, replayed, no longer opens anything.
    await http().get('/v1/admin/ping').set('Cookie', access).expect(404);
    const sessions = await prisma.session.findMany({ where: { userId: who.id, secondFactorAt: { not: null }, revokedAt: null } });
    expect(sessions).toEqual([]);
  });

  it('every setup gives a new secret: one fetched by another session before enrolment is dead, and a code from it never confirms (review 4, P1)', async () => {
    const who = await admin('setup-race');
    const intruder = await signIn(who);
    const stolen = (await as(intruder).post('/v1/me/second-factor/setup').expect(200)).body;
    const own = (await as(who.device).post('/v1/me/second-factor/setup').expect(200)).body;
    expect(own.secret).not.toBe(stolen.secret);
    // Even the same session's second setup replaces the first.
    const again = (await as(who.device).post('/v1/me/second-factor/setup').expect(200)).body;
    expect(again.secret).not.toBe(own.secret);
    await freshStep();
    const fromStolen = totpAt(base32Decode(stolen.secret), stepAt(Date.now()));
    const fromAgain = totpAt(base32Decode(again.secret), stepAt(Date.now()));
    if (fromStolen !== fromAgain) {
      expect((await as(intruder).post('/v1/me/second-factor/confirm', { code: fromStolen }).expect(400)).body.error.code).toBe('SECOND_FACTOR_INVALID');
      expect((await as(who.device).post('/v1/me/second-factor/confirm', { code: fromStolen }).expect(400)).body.error.code).toBe('SECOND_FACTOR_INVALID');
    }
    await as(who.device).post('/v1/me/second-factor/confirm', { code: fromAgain }).expect(200);
    // The enrolled secret is the newest one, never the one the other session fetched.
    expect(await codeAt(who, stepAt(Date.now()))).toBe(fromAgain);
  });

  it('a password change, a password reset and « Déconnecter les autres » drop a secret set up but not confirmed (review 4, P1)', async () => {
    const pending = async (userId: string) => prisma.secondFactor.count({ where: { userId, confirmedAt: null } });

    const changed = await admin('pending-change');
    await as(changed.device).post('/v1/me/second-factor/setup').expect(200);
    expect(await pending(changed.id)).toBe(1);
    await as(changed.device).post('/v1/auth/password/change', { current: PASS, new: `${PASS}-2` }).expect(200);
    expect(await pending(changed.id)).toBe(0);

    const reset = await admin('pending-reset');
    await as(reset.device).post('/v1/me/second-factor/setup').expect(200);
    const token = await app.get(OneTimeTokens).issue(reset.id, 'PASSWORD_RESET');
    await http().post('/v1/auth/password/reset').send({ token, password: `${PASS}-3` }).expect(204);
    expect(await pending(reset.id)).toBe(0);

    const others = await admin('pending-others');
    await as(others.device).post('/v1/me/second-factor/setup').expect(200);
    await as(others.device).post('/v1/me/sessions/revoke-others').expect(204);
    expect(await pending(others.id)).toBe(0);

    // A confirmed app is never dropped by them.
    const kept = await enrolled('kept-app');
    await as(kept.device).post('/v1/me/sessions/revoke-others').expect(204);
    expect(await prisma.secondFactor.count({ where: { userId: kept.id, confirmedAt: { not: null } } })).toBe(1);
  });

  it('the reset script, on the real database: every session is signed out, then a fresh sign-in enrols a new secret (review 5, P2)', async () => {
    const who = await enrolled('script');
    const phone = await signIn(who);
    await desk(who.device).expect(200);
    const before = await codeAt(who, stepAt(Date.now()));
    const result = await resetSecondFactor(prisma as unknown as SecondFactorTables, who.email);
    expect(result).toMatchObject({ ok: true, hadFactor: true, recoveryCodesRemoved: 10, sessionsRevoked: 2 });
    // A session left alive (the lost phone, or whoever has the password) cannot enrol its own app first.
    for (const device of [who.device, phone]) {
      await desk(device).expect(404);
      await as(device).post('/v1/me/second-factor/setup').expect(404);
      await as(device).post('/v1/auth/refresh').expect(401);
    }
    expect(await prisma.secondFactor.count({ where: { userId: who.id } })).toBe(0);
    // The owner signs in again and enrols a new secret.
    const fresh = await signIn(who);
    expect((await as(fresh).get('/v1/me/second-factor').expect(200)).body).toEqual({ enrolled: false, validUntil: null });
    const setup = (await as(fresh).post('/v1/me/second-factor/setup').expect(200)).body;
    expect(totpAt(base32Decode(setup.secret), stepAt(Date.now()))).not.toBe(before);
    expect((await journal(who.id)).at(-1)).toMatchObject({
      action: 'SECOND_FACTOR_RESET',
      actorId: '00000000-0000-0000-0000-000000000000',
      after: { sessionsRevoked: 2, recoveryCodesRemoved: 10 },
    });
    // The new secret enrols for real: its code confirms and opens the desk (review 6, P3).
    await freshStep();
    await as(fresh).post('/v1/me/second-factor/confirm', { code: totpAt(base32Decode(setup.secret), stepAt(Date.now())) }).expect(200);
    await desk(fresh).expect(200);
  });

  it('setup is limited to 5 in 15 minutes per account: the 6th is 429 RATE_LIMITED and leaves the pending secret alone (review 5, P3)', async () => {
    const who = await admin('setup-limit');
    for (let i = 0; i < 5; i += 1) await as(who.device).post('/v1/me/second-factor/setup').expect(200);
    const pendingBefore = await prisma.secondFactor.findUniqueOrThrow({ where: { userId: who.id } });
    // Another session of the same account shares the bucket.
    const sixth = await as(await signIn(who)).post('/v1/me/second-factor/setup').expect(429);
    expect(sixth.body.error.code).toBe('RATE_LIMITED');
    expect(sixth.body.error.details).toEqual({ limit: 'perUserSecondFactorSetup' });
    const pendingAfter = await prisma.secondFactor.findUniqueOrThrow({ where: { userId: who.id } });
    expect(Buffer.from(pendingAfter.secretCiphertext)).toEqual(Buffer.from(pendingBefore.secretCiphertext));
    // Another account has its own bucket.
    await as((await admin('setup-limit-other')).device).post('/v1/me/second-factor/setup').expect(200);
  });

  it('deleting the account removes its second factor and recovery codes (review 1)', async () => {
    const who = await enrolled('deleted');
    expect(await prisma.recoveryCode.count({ where: { userId: who.id } })).toBe(10);
    await http().delete('/v1/me').set('Cookie', who.device.cookie).send({ confirmation: 'SUPPRIMER', current: PASS }).expect(204);
    expect(await prisma.secondFactor.findUnique({ where: { userId: who.id } })).toBeNull();
    expect(await prisma.recoveryCode.count({ where: { userId: who.id } })).toBe(0);
  });

  it('an ADMIN who is also on /seller is never asked the second factor there', async () => {
    const who = await admin('seller-space');
    const res = await as(who.device).get('/v1/seller/ping').expect(200);
    expect(res.body).toEqual({ role: 'ADMIN' });
  });
});
