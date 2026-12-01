import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { AppLogger } from '../../src/common/logging/app-logger.js';
import { DevPhoneCodeSender } from '../../src/common/phone-messages/dev-phone-code-sender.js';
import { PhoneCodeSender } from '../../src/common/phone-messages/phone-code-sender.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';

/** This file's own prefix: the accounts it creates start with it and are deleted by it. */
const PREFIX = 'e2e-phone-';
const PASS = 'lecture8';
const PROOF = process.env.EDGE_PROXY_SECRET!;
/** The board's number, as a seller types it. */
const TYPED = '6 99 12 40 21';
const E164 = '+237699124021';
const MASKED = '+237 6•• •• •• 21';

function cookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown;
  const list = Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  return list.map((c) => c.split(';')[0]).join('; ');
}

/**
 * Story 03-02 against the real test database, with the real dev sender (its terminal line
 * captured instead of printed) and the logger captured, so the whole file also proves that no
 * full number and no code reach the logs (criterion 8).
 */
describe('phone verification by WhatsApp code (story 03-02)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const terminal: string[] = [];
  const logs: string[] = [];
  /** Every code the dev sender printed, to prove none reached the logs. */
  const codes: string[] = [];
  const http = () => request(app.getHttpServer());

  /** The last code the dev sender printed for `masked`. */
  function lastCode(masked = MASKED): string {
    const line = terminal.filter((l) => l.startsWith(`[code] ${masked} → `)).at(-1);
    if (!line) throw new Error('no code printed');
    return line.trim().slice(-6);
  }

  async function account(label: string) {
    const address = `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
    const res = await http().post('/v1/auth/register').send({ name: `${PREFIX}${label}`, email: address, password: PASS }).expect(201);
    const user = await prisma.user.update({ where: { email: address }, data: { emailVerifiedAt: new Date() } });
    return { id: user.id, cookie: cookieHeader(res) };
  }

  const ask = (cookie: string, phone = TYPED) => http().post('/v1/phone-verifications').set('Cookie', cookie).send({ phone });
  const check = (cookie: string, code: string) => http().post('/v1/phone-verifications/check').set('Cookie', cookie).send({ code });
  const latest = (userId: string) => prisma.phoneVerification.findFirstOrThrow({ where: { userId }, orderBy: { createdAt: 'desc' } });
  const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, '0');

  async function cleanUp(): Promise<void> {
    const users = await prisma.user.findMany({ where: { email: { startsWith: PREFIX } }, select: { id: true } });
    const ids = users.map((u) => u.id);
    await prisma.auditEntry.deleteMany({ where: { subjectId: { in: ids } } });
    await prisma.store.deleteMany({ where: { ownerId: { in: ids } } });
    await prisma.session.deleteMany({ where: { userId: { in: ids } } });
    // Their codes go with them (ON DELETE CASCADE).
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
  }

  beforeAll(async () => {
    const sender = new DevPhoneCodeSender(process.env, (line) => {
      terminal.push(line);
      const code = /→ ([0-9]{6})\n$/.exec(line)?.[1];
      if (code) codes.push(code);
    });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PhoneCodeSender)
      .useValue(sender)
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    app.useLogger(new AppLogger((line) => logs.push(line), { format: 'json' }));
    await app.init();
    prisma = app.get(PrismaService);
    await cleanUp();
  });

  afterAll(async () => {
    await cleanUp();
    await app.close();
  });

  it('dev sender prints the code, the database holds its hash', async () => {
    const reader = await account('dev');
    const res = await ask(reader.cookie).expect(201);
    expect(res.body).toEqual({ phoneMasked: MASKED, expiresAt: expect.any(String), resendAfter: expect.any(String) });
    const sentAt = Date.now();
    expect(Date.parse(res.body.expiresAt) - sentAt).toBeGreaterThan(9 * 60_000);
    expect(Date.parse(res.body.expiresAt) - sentAt).toBeLessThanOrEqual(10 * 60_000);
    expect(Date.parse(res.body.resendAfter) - sentAt).toBeLessThanOrEqual(60_000);

    const code = lastCode();
    expect(terminal.at(-1)).toBe(`[code] ${MASKED} → ${code}\n`);
    // The answer holds neither the code nor the number.
    expect(JSON.stringify(res.body)).not.toContain(code);
    expect(JSON.stringify(res.body)).not.toContain('699124021');
    // The database holds its hash only.
    const row = await latest(reader.id);
    expect(row).toMatchObject({ phoneE164: E164, attempts: 0, consumedAt: null, verifiedAt: null });
    expect(row.codeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(row)).not.toContain(code);
    expect(row.providerMessageId).toMatch(/^wamid\.dev-/);
  });

  it('right code verifies once', async () => {
    const reader = await account('right');
    await ask(reader.cookie).expect(201);
    const code = lastCode();
    const res = await check(reader.cookie, code).expect(200);
    expect(res.body).toEqual({ phoneMasked: MASKED, verifiedAt: expect.any(String) });
    const row = await latest(reader.id);
    expect(row.verifiedAt).toBeInstanceOf(Date);
    expect(row.consumedAt).toEqual(row.verifiedAt);

    const again = await check(reader.cookie, code).expect(410);
    expect(again.body.error.code).toBe('CODE_DEAD');
    // Malformed codes cost no try and never reach the comparison.
    for (const bad of ['12345', '1234567', '12345a', ' 123456']) {
      const res400 = await check(reader.cookie, bad).expect(400);
      expect(res400.body.error.code).toBe('VALIDATION_FAILED');
    }
  });

  it('three wrong codes kill the code', async () => {
    const reader = await account('wrong');
    await ask(reader.cookie).expect(201);
    const code = lastCode();
    for (const left of [2, 1, 0]) {
      const res = await check(reader.cookie, wrong(code)).expect(422);
      expect(res.body.error).toMatchObject({ code: 'CODE_INVALID', details: { attemptsLeft: left } });
    }
    expect(
      (await check(reader.cookie, wrong(code)).expect(410)).body.error.message,
    ).toMatch(/ne marche plus/);
    expect((await check(reader.cookie, code).expect(410)).body.error.code).toBe('CODE_DEAD');
    expect((await latest(reader.id)).attempts).toBe(3);
  });

  it('wrong codes at once: never more than 3 answers before the code dies', async () => {
    const reader = await account('race');
    await ask(reader.cookie).expect(201);
    const code = lastCode();
    const tries = await Promise.all(Array.from({ length: 8 }, (_, i) => check(reader.cookie, wrong(String(Number(code) + i)))));
    expect(tries.filter((r) => r.status === 422)).toHaveLength(3);
    expect(tries.filter((r) => r.status === 410)).toHaveLength(5);
    await check(reader.cookie, code).expect(410);
  });

  it('expiry, hourly limit and resend delay', async () => {
    // Expired: a code created 10 minutes ago.
    const late = await account('late');
    await ask(late.cookie).expect(201);
    const code = lastCode();
    const tenMinutesAgo = new Date(Date.now() - 10 * 60_000);
    const row = await latest(late.id);
    await prisma.phoneVerification.update({ where: { id: row.id }, data: { createdAt: tenMinutesAgo, expiresAt: tenMinutesAgo } });
    expect((await check(late.cookie, code).expect(410)).body.error.code).toBe('CODE_DEAD');

    // « Renvoyer » 30 s after (well, at once): 429 with the seconds to wait.
    const eager = await account('eager');
    await ask(eager.cookie).expect(201);
    const soon = await ask(eager.cookie, '+237 699 124 021').expect(429);
    expect(soon.body.error).toMatchObject({ code: 'RESEND_TOO_SOON' });
    expect(soon.body.error.details.retryAfter).toBeGreaterThan(0);
    expect(soon.body.error.details.retryAfter).toBeLessThanOrEqual(60);
    // 61 s later it is allowed.
    const first = await latest(eager.id);
    const past = new Date(Date.now() - 61_000);
    await prisma.phoneVerification.update({ where: { id: first.id }, data: { createdAt: past } });
    await ask(eager.cookie).expect(201);

    // Three codes in the last hour: the 4th is 429 TOO_MANY_CODES, the provider down not counted.
    const busy = await account('busy');
    await ask(busy.cookie, '699 00 00 01').expect(201);
    await ask(busy.cookie, '699 00 00 02').expect(201);
    const down = await ask(busy.cookie, '699 99 99 99').expect(503);
    expect(down.body.error).toMatchObject({ code: 'PHONE_PROVIDER_UNAVAILABLE', message: expect.stringMatching(/Réessayez dans un instant/) });
    await ask(busy.cookie, '699 00 00 03').expect(201);
    const fourth = await ask(busy.cookie, '699 00 00 04').expect(429);
    expect(fourth.body.error.code).toBe('TOO_MANY_CODES');
    expect(fourth.body.error.details.retryAfter).toBeGreaterThan(55 * 60);
    expect(await prisma.phoneVerification.count({ where: { userId: busy.id } })).toBe(3);
  });

  it('the newest code replaces the older: the older answers 410', async () => {
    const reader = await account('tabs');
    await ask(reader.cookie, '699 11 11 11').expect(201);
    const older = lastCode('+237 6•• •• •• 11');
    await ask(reader.cookie, '699 22 22 22').expect(201);
    const newer = lastCode('+237 6•• •• •• 22');
    if (older === newer) return; // one chance in a million: nothing to tell apart
    expect((await check(reader.cookie, older).expect(410)).body.error.code).toBe('CODE_DEAD');
    // The stale code cost no try of the live one.
    expect((await latest(reader.id)).attempts).toBe(0);
    await check(reader.cookie, newer).expect(200);
  });

  it('a number with no WhatsApp: 422, the code dead but counted; a foreign number: 400', async () => {
    const reader = await account('nowa');
    const res = await ask(reader.cookie, '699 99 00 00').expect(422);
    expect(res.body.error.code).toBe('PHONE_NOT_ON_WHATSAPP');
    const row = await latest(reader.id);
    expect(row.expiresAt.getTime()).toBeLessThanOrEqual(Date.now());
    const foreign = await ask(reader.cookie, '+33 6 12 34 56 78').expect(400);
    expect(foreign.body.error.code).toBe('INVALID_PHONE');
  });

  it('« Être rappelé par l’équipe » journals one request a day', async () => {
    const reader = await account('callback');
    const call = (phone: string) => http().post('/v1/phone-verifications/callback').set('Cookie', reader.cookie).send({ phone });
    await call('699 99 00 00').expect(204);
    await call('699 99 00 00').expect(204);
    const journal = await prisma.auditEntry.findMany({ where: { subjectId: reader.id } });
    expect(journal).toHaveLength(1);
    expect(journal[0]).toMatchObject({ actorId: reader.id, action: 'PHONE_CALLBACK_REQUESTED', subjectType: 'User', after: { phone: '+237699990000' } });
    expect((await call('12').expect(400)).body.error.code).toBe('INVALID_PHONE');
  });

  it('verified through the code, the application is accepted', async () => {
    const reader = await account('apply');
    const body = { name: `${PREFIX}Boutique ${randomUUID().slice(0, 6)}`, city: 'YAOUNDE', district: 'Bastos', phone: TYPED };
    const before = await http().post('/v1/shop-application').set('Cookie', reader.cookie).send(body).expect(409);
    expect(before.body.error.code).toBe('PHONE_NOT_VERIFIED');
    await ask(reader.cookie).expect(201);
    await check(reader.cookie, lastCode()).expect(200);
    await http().post('/v1/shop-application').set('Cookie', reader.cookie).send(body).expect(201);
  });

  it('signed out: 401 on every route, nothing created', async () => {
    const before = await prisma.phoneVerification.count();
    await http().post('/v1/phone-verifications').send({ phone: TYPED }).expect(401);
    await http().post('/v1/phone-verifications/check').send({ code: '123456' }).expect(401);
    await http().post('/v1/phone-verifications/callback').send({ phone: TYPED }).expect(401);
    expect(await prisma.phoneVerification.count()).toBe(before);
  });

  it('a per-address limit on both routes, before any account limit', async () => {
    const reader = await account('flood');
    const saved = process.env.PHONE_CODE_IP_LIMIT;
    delete process.env.PHONE_CODE_IP_LIMIT;
    try {
      const from = (path: string, body: object) =>
        http().post(path).set('Cookie', reader.cookie).set('x-binah-client-ip', '192.0.2.203').set('x-binah-edge', PROOF).send(body);
      for (let i = 0; i < 10; i++) await from('/v1/phone-verifications', { phone: 'x' }).expect(400);
      expect((await from('/v1/phone-verifications', { phone: 'x' }).expect(429)).body.error.code).toBe('RATE_LIMITED');
      for (let i = 0; i < 30; i++) await from('/v1/phone-verifications/check', { code: 'x' }).expect(400);
      expect((await from('/v1/phone-verifications/check', { code: 'x' }).expect(429)).body.error.code).toBe('RATE_LIMITED');
    } finally {
      process.env.PHONE_CODE_IP_LIMIT = saved;
    }
  });

  it('logs hold no number or code', () => {
    const log = logs.join('');
    expect(logs.length).toBeGreaterThan(0);
    expect(codes.length).toBeGreaterThan(5);
    for (const secret of [...codes, '699124021', '699990000', '699999999', '699000001', '699111111'])
      expect(log).not.toContain(secret);
    expect(log).not.toContain('[code]');
    // The failures are logged, by their constant only.
    const failures = logs.map((l) => JSON.parse(l) as Record<string, unknown>).filter((r) => r.msg === 'Phone code not delivered');
    expect(failures.map((f) => String(f.errorCode)).sort((a, b) => a.localeCompare(b))).toEqual(['NOT_ON_WHATSAPP', 'PROVIDER_UNAVAILABLE']);
  });
});
