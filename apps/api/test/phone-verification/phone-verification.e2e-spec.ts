import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { AppLogger } from '../../src/common/logging/app-logger.js';
import { type MailMessage, MailSender } from '../../src/common/mail/mail-sender.js';
import { DevPhoneCodeSender } from '../../src/common/phone-messages/dev-phone-code-sender.js';
import {
  PhoneCodeSender,
  type PhoneDeliveryCode,
  PhoneDeliveryError,
  type SentCode,
} from '../../src/common/phone-messages/phone-code-sender.js';
import { maskPhone } from '../../src/common/phone-messages/phone-mask.js';
import { PHONE_VERIFICATION_CLEANUP_JOB, PhoneVerificationCleanup } from '../../src/phone-verification/phone-verification-cleanup.service.js';
import { normalizeCameroonPhone } from '../../src/common/phone/cameroon-phone.js';
import { SYSTEM_ACTOR_ID } from '../../src/audit/public/index.js';
import { PhoneCallbacks } from '../../src/phone-verification/public/index.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { SchedulerRegistry } from '@nestjs/schedule';
import { TERMS_VERSION } from '../../src/identity/public/index.js';

/** This file's own prefix: the accounts it creates start with it and are deleted by it. */
const PREFIX = 'e2e-phone-';
const PASS = 'lecture8';
const PROOF = process.env.EDGE_PROXY_SECRET!;
const HOUR = 3600_000;

/** No account email leaves the test (deleting an account tells the old address). */
class SilentMail extends MailSender {
  send(_message: MailMessage): Promise<void> {
    return Promise.resolve();
  }
}

function cookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown;
  const list = Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  return list.map((c) => c.split(';')[0]).join('; ');
}

/** Every number this file used, as E.164: none may reach the logs. */
const used = new Set<string>();

/**
 * A number of its own for each test, as a seller types it (« 6 7x xx xx xx »): the cap of 5 codes
 * an hour per number counts every account, so tests must not share one. Never the dev sender's
 * failure endings (0000, 9999).
 */
function freshNumber(): string {
  for (;;) {
    const digits = `67${String(randomInt(0, 10_000_000)).padStart(7, '0')}`;
    if (digits.endsWith('0000') || digits.endsWith('9999')) continue;
    const typed = `${digits.slice(0, 1)} ${digits.slice(1, 3)} ${digits.slice(3, 5)} ${digits.slice(5, 7)} ${digits.slice(7)}`;
    used.add(normalizeCameroonPhone(typed)!);
    return typed;
  }
}

/** A number the dev sender answers « pas de WhatsApp » for. */
function noWhatsAppNumber(): string {
  const typed = `6 7${randomInt(0, 10)} ${String(randomInt(0, 100)).padStart(2, '0')} 00 00`;
  used.add(normalizeCameroonPhone(typed)!);
  return typed;
}

const e164 = (typed: string) => normalizeCameroonPhone(typed)!;

/**
 * Story 03-02 against the real test database, with the real dev sender (its terminal line
 * captured instead of printed) behind a switch that can hold or fail one send, and the logger
 * captured, so the whole file also proves that no full number and no code reach the logs.
 */
describe('phone verification by WhatsApp code (story 03-02)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const terminal: string[] = [];
  const logs: string[] = [];
  /** Every code the dev sender printed, to prove none reached the logs. */
  const codes: string[] = [];
  /** Accounts deleted here: anonymised, their email no longer carries the prefix. */
  const deletedIds: string[] = [];
  const http = () => request(app.getHttpServer());

  /** Holds the next send to `phoneE164` until `release()`, or fails the next send. */
  const control: { holdFor?: string; held?: Promise<void>; release?: () => void; failWith?: PhoneDeliveryCode } = {};
  function hold(phoneE164: string): void {
    control.holdFor = phoneE164;
    control.held = new Promise((resolve) => (control.release = resolve));
  }

  /** The last code the dev sender printed for `typed`. */
  function lastCode(typed: string): string {
    const masked = maskPhone(e164(typed));
    const line = terminal.filter((l) => l.startsWith(`[code] ${masked} → `)).at(-1);
    if (!line) throw new Error('no code printed');
    return line.trim().slice(-6);
  }

  async function account(label: string, { confirmed = true } = {}) {
    const address = `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
    const res = await http().post('/v1/auth/register').send({ name: `${PREFIX}${label}`, email: address, password: PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
    const user = confirmed
      ? await prisma.user.update({ where: { email: address }, data: { emailVerifiedAt: new Date() } })
      : await prisma.user.findUniqueOrThrow({ where: { email: address } });
    return { id: user.id, cookie: cookieHeader(res) };
  }

  const ask = (cookie: string, phone: string) => http().post('/v1/phone-verifications').set('Cookie', cookie).send({ phone });
  const check = (cookie: string, code: string) => http().post('/v1/phone-verifications/check').set('Cookie', cookie).send({ code });
  const callback = (cookie: string, phone: string) => http().post('/v1/phone-verifications/callback').set('Cookie', cookie).send({ phone });
  const latest = (userId: string) => prisma.phoneVerification.findFirstOrThrow({ where: { userId }, orderBy: { createdAt: 'desc' } });
  const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, '0');

  async function cleanUp(): Promise<void> {
    const users = await prisma.user.findMany({ where: { email: { startsWith: PREFIX } }, select: { id: true } });
    const ids = [...users.map((u) => u.id), ...deletedIds];
    await prisma.auditEntry.deleteMany({ where: { OR: [{ subjectId: { in: ids } }, { actorId: { in: ids } }] } });
    await prisma.store.deleteMany({ where: { ownerId: { in: ids } } });
    await prisma.session.deleteMany({ where: { userId: { in: ids } } });
    // Their codes go with them (ON DELETE CASCADE).
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
  }

  beforeAll(async () => {
    const dev = new DevPhoneCodeSender(process.env, (line) => {
      terminal.push(line);
      const code = /→ ([0-9]{6})\n$/.exec(line)?.[1];
      if (code) codes.push(code);
    });
    const sender = {
      async sendCode(phoneE164: string, code: string, locale: 'fr'): Promise<SentCode> {
        const failure = control.failWith;
        if (failure) {
          control.failWith = undefined;
          throw new PhoneDeliveryError(failure);
        }
        if (control.holdFor === phoneE164) {
          control.holdFor = undefined;
          await control.held;
        }
        return dev.sendCode(phoneE164, code, locale);
      },
    };
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PhoneCodeSender)
      .useValue(sender)
      .overrideProvider(MailSender)
      .useValue(new SilentMail())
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
    const typed = freshNumber();
    const res = await ask(reader.cookie, typed).expect(201);
    const masked = maskPhone(e164(typed));
    expect(res.body).toEqual({ id: expect.stringMatching(/^[0-9a-f-]{36}$/), phoneMasked: masked, expiresAt: expect.any(String), resendAfter: expect.any(String) });
    const sentAt = Date.now();
    expect(Date.parse(res.body.expiresAt) - sentAt).toBeGreaterThan(9 * 60_000);
    expect(Date.parse(res.body.expiresAt) - sentAt).toBeLessThanOrEqual(10 * 60_000);
    expect(Date.parse(res.body.resendAfter) - sentAt).toBeLessThanOrEqual(60_000);

    const code = lastCode(typed);
    // The code line, then the fake message id for the webhook's dev script (story 03-06).
    expect(terminal.at(-2)).toBe(`[code] ${masked} → ${code}\n`);
    expect(terminal.at(-1)).toMatch(/^\[wamid\] wamid\.dev-/);
    // The answer holds neither the code nor the number.
    expect(JSON.stringify(res.body)).not.toContain(code);
    expect(JSON.stringify(res.body)).not.toContain(e164(typed).slice(4));
    // The database holds its hash only, and when the provider took it.
    const row = await latest(reader.id);
    expect(row).toMatchObject({ phoneE164: e164(typed), attempts: 0, consumedAt: null, verifiedAt: null, failure: null });
    expect(row.sentAt).toBeInstanceOf(Date);
    expect(row.codeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(row)).not.toContain(code);
    expect(row.providerMessageId).toMatch(/^wamid\.dev-/);
  });

  it('right code verifies once; the account reads it back after a reload (GET), without a code', async () => {
    const reader = await account('right');
    const typed = freshNumber();
    expect((await http().get('/v1/phone-verifications').set('Cookie', reader.cookie).expect(200)).body).toEqual({ verified: null });
    await ask(reader.cookie, typed).expect(201);
    const code = lastCode(typed);
    const res = await check(reader.cookie, code).expect(200);
    expect(res.body).toEqual({ phoneMasked: maskPhone(e164(typed)), verifiedAt: expect.any(String) });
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

    // Reloaded: its own verified number, nobody else's; 30 days later it is gone.
    const mine = await http().get('/v1/phone-verifications').set('Cookie', reader.cookie).expect(200);
    expect(mine.body).toEqual({ verified: { phone: e164(typed), phoneMasked: maskPhone(e164(typed)), verifiedAt: res.body.verifiedAt } });
    const other = await account('right-other');
    expect((await http().get('/v1/phone-verifications').set('Cookie', other.cookie).expect(200)).body).toEqual({ verified: null });
    await prisma.phoneVerification.update({ where: { id: row.id }, data: { verifiedAt: new Date(Date.now() - 31 * 24 * HOUR), consumedAt: new Date(Date.now() - 31 * 24 * HOUR) } });
    expect((await http().get('/v1/phone-verifications').set('Cookie', reader.cookie).expect(200)).body).toEqual({ verified: null });
  });

  it('three wrong codes kill the code', async () => {
    const reader = await account('wrong');
    const typed = freshNumber();
    await ask(reader.cookie, typed).expect(201);
    const code = lastCode(typed);
    for (const left of [2, 1, 0]) {
      const res = await check(reader.cookie, wrong(code)).expect(422);
      expect(res.body.error).toMatchObject({ code: 'CODE_INVALID', details: { attemptsLeft: left } });
    }
    expect((await check(reader.cookie, wrong(code)).expect(410)).body.error.message).toMatch(/ne marche plus/);
    expect((await check(reader.cookie, code).expect(410)).body.error.code).toBe('CODE_DEAD');
    expect((await latest(reader.id)).attempts).toBe(3);
  });

  it('wrong codes at once: never more than 3 answers before the code dies', async () => {
    const reader = await account('race');
    const typed = freshNumber();
    await ask(reader.cookie, typed).expect(201);
    const code = lastCode(typed);
    const tries = await Promise.all(Array.from({ length: 8 }, (_, i) => check(reader.cookie, wrong(String(Number(code) + i)))));
    expect(tries.filter((r) => r.status === 422)).toHaveLength(3);
    expect(tries.filter((r) => r.status === 410)).toHaveLength(5);
    await check(reader.cookie, code).expect(410);
  });

  it('expiry, hourly limit and resend delay', async () => {
    // Expired: a code created 10 minutes ago.
    const late = await account('late');
    const lateNumber = freshNumber();
    await ask(late.cookie, lateNumber).expect(201);
    const code = lastCode(lateNumber);
    const tenMinutesAgo = new Date(Date.now() - 10 * 60_000);
    const row = await latest(late.id);
    await prisma.phoneVerification.update({ where: { id: row.id }, data: { createdAt: tenMinutesAgo, expiresAt: tenMinutesAgo } });
    expect((await check(late.cookie, code).expect(410)).body.error.code).toBe('CODE_DEAD');

    // « Renvoyer » at once: 429 with the seconds to wait (the number typed another way).
    const eager = await account('eager');
    const eagerNumber = freshNumber();
    await ask(eager.cookie, eagerNumber).expect(201);
    const soon = await ask(eager.cookie, e164(eagerNumber)).expect(429);
    expect(soon.body.error).toMatchObject({ code: 'RESEND_TOO_SOON' });
    expect(soon.body.error.details.retryAfter).toBeGreaterThan(0);
    expect(soon.body.error.details.retryAfter).toBeLessThanOrEqual(60);
    // 61 s later it is allowed.
    const first = await latest(eager.id);
    await prisma.phoneVerification.update({ where: { id: first.id }, data: { createdAt: new Date(Date.now() - 61_000) } });
    await ask(eager.cookie, eagerNumber).expect(201);

    // Three codes in the last hour: the 4th is 429 TOO_MANY_CODES; the provider down is not counted.
    const busy = await account('busy');
    await ask(busy.cookie, freshNumber()).expect(201);
    await ask(busy.cookie, freshNumber()).expect(201);
    const down = await ask(busy.cookie, '699 99 99 99').expect(503);
    expect(down.body.error).toMatchObject({ code: 'PHONE_PROVIDER_UNAVAILABLE', message: expect.stringMatching(/Réessayez dans un instant/) });
    await ask(busy.cookie, freshNumber()).expect(201);
    const fourth = await ask(busy.cookie, freshNumber()).expect(429);
    expect(fourth.body.error.code).toBe('TOO_MANY_CODES');
    expect(fourth.body.error.details.retryAfter).toBeGreaterThan(55 * 60);
    // The failed send is kept (the callback reads it), marked so, never counted.
    const rows = await prisma.phoneVerification.findMany({ where: { userId: busy.id } });
    expect(rows.filter((r) => r.failure === null)).toHaveLength(3);
    expect(rows.filter((r) => r.failure === 'PROVIDER_UNAVAILABLE')).toHaveLength(1);
  });

  it('a timeout counts: the code may have arrived (review 1)', async () => {
    const reader = await account('timeout');
    await ask(reader.cookie, freshNumber()).expect(201);
    await ask(reader.cookie, freshNumber()).expect(201);
    control.failWith = 'PROVIDER_TIMEOUT';
    expect((await ask(reader.cookie, freshNumber()).expect(503)).body.error.code).toBe('PHONE_PROVIDER_UNAVAILABLE');
    expect((await latest(reader.id)).failure).toBe('PROVIDER_TIMEOUT');
    // Three counted: the timed-out one is the third.
    expect((await ask(reader.cookie, freshNumber()).expect(429)).body.error.code).toBe('TOO_MANY_CODES');
  });

  it('5 codes an hour to one number, every account together (review 1)', async () => {
    const shared = freshNumber();
    for (let i = 0; i < 5; i++) {
      const reader = await account(`flood-${i}`);
      await ask(reader.cookie, shared).expect(201);
    }
    const sixth = await account('flood-6');
    const res = await ask(sixth.cookie, shared).expect(429);
    expect(res.body.error).toMatchObject({ code: 'NUMBER_TOO_MANY_CODES', details: { retryAfter: expect.any(Number) } });
    expect(res.body.error.details.retryAfter).toBeGreaterThan(55 * 60);
    expect(await prisma.phoneVerification.count({ where: { userId: sixth.id } })).toBe(0);
    // Another number is still open to that account.
    await ask(sixth.cookie, freshNumber()).expect(201);
  });

  it('an unconfirmed email gets no code and no callback (review 1)', async () => {
    const reader = await account('unconfirmed', { confirmed: false });
    expect((await ask(reader.cookie, freshNumber()).expect(403)).body.error.code).toBe('EMAIL_NOT_CONFIRMED');
    expect((await callback(reader.cookie, noWhatsAppNumber()).expect(403)).body.error.code).toBe('EMAIL_NOT_CONFIRMED');
    expect(await prisma.phoneVerification.count({ where: { userId: reader.id } })).toBe(0);
  });

  it('the newest code replaces the older: the older answers 410', async () => {
    const reader = await account('tabs');
    const one = freshNumber();
    const two = freshNumber();
    await ask(reader.cookie, one).expect(201);
    const older = lastCode(one);
    await ask(reader.cookie, two).expect(201);
    const newer = lastCode(two);
    if (older === newer) return; // one chance in a million: nothing to tell apart
    expect((await check(reader.cookie, older).expect(410)).body.error.code).toBe('CODE_DEAD');
    // The stale code cost no try of the live one.
    expect((await latest(reader.id)).attempts).toBe(0);
    await check(reader.cookie, newer).expect(200);
  });

  it('sends that finish out of order: the newest code stays live (review 1)', async () => {
    const reader = await account('order');
    const one = freshNumber();
    const two = freshNumber();
    // The older send is slow: it finishes after the newer one.
    hold(e164(one));
    const slow = ask(reader.cookie, one).then((res) => res);
    await new Promise((resolve) => setTimeout(resolve, 150));
    await ask(reader.cookie, two).expect(201);
    control.release!();
    expect((await slow).status).toBe(201);
    const older = lastCode(one);
    const newer = lastCode(two);
    if (older === newer) return;
    expect((await check(reader.cookie, older).expect(410)).body.error.code).toBe('CODE_DEAD');
    await check(reader.cookie, newer).expect(200);
  });

  it('the live code keeps working while a new send is in flight, and after it failed (review 1)', async () => {
    const reader = await account('inflight');
    const one = freshNumber();
    await ask(reader.cookie, one).expect(201);
    const code = lastCode(one);
    // A failed send (provider down, then no WhatsApp) replaces nothing.
    await ask(reader.cookie, '699 99 99 99').expect(503);
    await ask(reader.cookie, noWhatsAppNumber()).expect(422);
    // A send still in flight replaces nothing yet.
    const two = freshNumber();
    hold(e164(two));
    const pending = ask(reader.cookie, two).then((res) => res);
    await new Promise((resolve) => setTimeout(resolve, 150));
    await check(reader.cookie, wrong(code)).expect(422);
    await check(reader.cookie, code).expect(200);
    control.release!();
    expect((await pending).status).toBe(201);
  });

  it('a number with no WhatsApp: 422, the code dead but counted; a foreign number: 400', async () => {
    const reader = await account('nowa');
    const res = await ask(reader.cookie, noWhatsAppNumber()).expect(422);
    expect(res.body.error.code).toBe('PHONE_NOT_ON_WHATSAPP');
    const row = await latest(reader.id);
    expect(row.expiresAt.getTime()).toBeLessThanOrEqual(Date.now());
    expect(row).toMatchObject({ failure: 'NOT_ON_WHATSAPP', sentAt: null });
    const foreign = await ask(reader.cookie, '+33 6 12 34 56 78').expect(400);
    expect(foreign.body.error.code).toBe('INVALID_PHONE');
  });

  it('« Être rappelé par l’équipe »: only for a number WhatsApp failed, one a day, a new number replaces it (review 1)', async () => {
    const reader = await account('callback');
    // A number that never failed: nothing to call back about.
    const fine = freshNumber();
    await ask(reader.cookie, fine).expect(201);
    expect((await callback(reader.cookie, fine).expect(409)).body.error.code).toBe('CALLBACK_NOT_NEEDED');
    expect((await callback(reader.cookie, freshNumber()).expect(409)).body.error.code).toBe('CALLBACK_NOT_NEEDED');

    const first = noWhatsAppNumber();
    await ask(reader.cookie, first).expect(422);
    expect((await callback(reader.cookie, first).expect(200)).body).toEqual({ phoneMasked: maskPhone(e164(first)), replaced: false });
    // The same number again: the same request, nothing new.
    expect((await callback(reader.cookie, first).expect(200)).body).toEqual({ phoneMasked: maskPhone(e164(first)), replaced: false });
    // Another failed number the same day replaces the first, and says so.
    await prisma.phoneVerification.updateMany({ where: { userId: reader.id }, data: { createdAt: new Date(Date.now() - 2 * 60_000) } });
    const second = noWhatsAppNumber();
    await ask(reader.cookie, second).expect(422);
    expect((await callback(reader.cookie, second).expect(200)).body).toEqual({ phoneMasked: maskPhone(e164(second)), replaced: true });

    const journal = await prisma.auditEntry.findMany({ where: { subjectId: reader.id }, orderBy: { createdAt: 'asc' } });
    expect(journal).toHaveLength(2);
    expect(journal[0]).toMatchObject({ actorId: reader.id, action: 'PHONE_CALLBACK_REQUESTED', subjectType: 'User', after: { phone: e164(first) } });
    expect(journal[1]).toMatchObject({ action: 'PHONE_CALLBACK_REQUESTED', before: { phone: e164(first) }, after: { phone: e164(second) } });
    expect((await callback(reader.cookie, '12').expect(400)).body.error.code).toBe('INVALID_PHONE');
  });

  it('a callback asked again after « Fait » is a new request, the same day (décidé par l’humain le 02/12)', async () => {
    const reader = await account('callback-after-done');
    const callbacks = app.get(PhoneCallbacks);
    const typed = noWhatsAppNumber();
    await ask(reader.cookie, typed).expect(422);
    await callback(reader.cookie, typed).expect(200);
    const [first] = await prisma.auditEntry.findMany({ where: { subjectId: reader.id, action: 'PHONE_CALLBACK_REQUESTED' } });
    await callbacks.markDone(first!.id, { id: randomUUID() } as never);
    expect((await callbacks.open()).map((r) => r.id)).not.toContain(first!.id);

    // The team called, the seller still could not verify: « Être rappelé » is honoured again.
    expect((await callback(reader.cookie, typed).expect(200)).body).toEqual({ phoneMasked: maskPhone(e164(typed)), replaced: false });
    const requests = await prisma.auditEntry.findMany({ where: { subjectId: reader.id, action: 'PHONE_CALLBACK_REQUESTED' }, orderBy: { createdAt: 'asc' } });
    expect(requests).toHaveLength(2);
    expect((await callbacks.open()).map((r) => r.id)).toContain(requests[1]!.id);
    // Still open: the same number again changes nothing.
    await callback(reader.cookie, typed).expect(200);
    expect(await prisma.auditEntry.count({ where: { subjectId: reader.id, action: 'PHONE_CALLBACK_REQUESTED' } })).toBe(2);
  });

  it('a number verified by its code closes the account’s open callback, as the platform (décidé par l’humain le 02/12)', async () => {
    const reader = await account('callback-verified');
    const failed = noWhatsAppNumber();
    await ask(reader.cookie, failed).expect(422);
    await callback(reader.cookie, failed).expect(200);
    const request = await prisma.auditEntry.findFirstOrThrow({ where: { subjectId: reader.id, action: 'PHONE_CALLBACK_REQUESTED' } });
    expect((await app.get(PhoneCallbacks).open()).map((r) => r.id)).toContain(request.id);

    const typed = freshNumber();
    await ask(reader.cookie, typed).expect(201);
    await check(reader.cookie, lastCode(typed)).expect(200);
    expect((await app.get(PhoneCallbacks).open()).map((r) => r.id)).not.toContain(request.id);
    const done = await prisma.auditEntry.findMany({ where: { subjectId: reader.id, action: 'PHONE_CALLBACK_DONE' } });
    expect(done).toHaveLength(1);
    expect(done[0]).toMatchObject({ actorId: SYSTEM_ACTOR_ID, subjectType: 'User', after: { requestId: request.id } });
  });

  it('verified through the code, the application is accepted', async () => {
    const reader = await account('apply');
    const typed = freshNumber();
    // The draft of story 03-03, complete, then sent with the number.
    const profile = {
      name: `${PREFIX}Boutique ${randomUUID().slice(0, 6)}`,
      city: 'YAOUNDE',
      district: 'Bastos',
      tagline: 'Une librairie de quartier.',
      address: 'Rue 1, en face de la pharmacie',
      specialities: ['NEUF'],
      activityType: 'MARKET_STAND',
    };
    await http().post('/v1/shop-application').set('Cookie', reader.cookie).send(profile).expect(201);
    const send = () => http().post('/v1/shop-application/submit').set('Cookie', reader.cookie).send({ phone: typed });
    const before = await send().expect(409);
    expect(before.body.error.code).toBe('PHONE_NOT_VERIFIED');
    await ask(reader.cookie, typed).expect(201);
    await check(reader.cookie, lastCode(typed)).expect(200);
    await send().expect(200);
  });

  it('deleting the account deletes its codes; no other account loses one (review 1)', async () => {
    const reader = await account('gone');
    const other = await account('stays');
    await ask(reader.cookie, freshNumber()).expect(201);
    await ask(other.cookie, freshNumber()).expect(201);
    deletedIds.push(reader.id);
    await http().delete('/v1/me').set('Cookie', reader.cookie).send({ confirmation: 'SUPPRIMER', current: PASS }).expect(204);
    expect(await prisma.phoneVerification.count({ where: { userId: reader.id } })).toBe(0);
    expect(await prisma.phoneVerification.count({ where: { userId: other.id } })).toBe(1);
  });

  it('the daily cleanup deletes unverified codes after 24 h and verifications after 30 days (review 1)', async () => {
    expect(app.get(SchedulerRegistry).getCronJob(PHONE_VERIFICATION_CLEANUP_JOB)).toBeDefined();
    const reader = await account('purge');
    const now = Date.now();
    const at = (ms: number) => new Date(now - ms);
    const row = (createdAt: Date, verifiedAt: Date | null) => ({
      userId: reader.id,
      phoneE164: e164(freshNumber()),
      codeHash: 'a'.repeat(64),
      createdAt,
      expiresAt: new Date(createdAt.getTime() + 10 * 60_000),
      sentAt: createdAt,
      consumedAt: verifiedAt,
      verifiedAt,
    });
    const kept = [row(at(23 * HOUR), null), row(at(40 * 24 * HOUR), at(29 * 24 * HOUR))];
    const gone = [row(at(25 * HOUR), null), row(at(40 * 24 * HOUR), at(31 * 24 * HOUR))];
    await prisma.phoneVerification.createMany({ data: [...kept, ...gone] });
    // purge() runs over the whole test database: the assertions only read this account's rows.
    await app.get(PhoneVerificationCleanup).purge(new Date(now));
    const left = await prisma.phoneVerification.findMany({ where: { userId: reader.id }, select: { phoneE164: true } });
    expect(left.map((r) => r.phoneE164).sort()).toEqual(kept.map((r) => r.phoneE164).sort());
  });

  it('signed out: 401 on every route, nothing created', async () => {
    const before = await prisma.phoneVerification.count();
    const typed = freshNumber();
    await http().get('/v1/phone-verifications').expect(401);
    await http().post('/v1/phone-verifications').send({ phone: typed }).expect(401);
    await http().post('/v1/phone-verifications/check').send({ code: '123456' }).expect(401);
    await http().post('/v1/phone-verifications/callback').send({ phone: typed }).expect(401);
    expect(await prisma.phoneVerification.count()).toBe(before);
  });

  it('a per-address limit on each route, before any account limit: 10, 30 and 10 a minute', async () => {
    const reader = await account('address');
    const names = ['PHONE_CODE_IP_LIMIT_ISSUE', 'PHONE_CODE_IP_LIMIT_CHECK', 'PHONE_CODE_IP_LIMIT_CALLBACK'];
    const saved = names.map((name) => process.env[name]);
    for (const name of names) delete process.env[name];
    try {
      const from = (path: string, body: object) =>
        http().post(path).set('Cookie', reader.cookie).set('x-binah-client-ip', '192.0.2.203').set('x-binah-edge', PROOF).send(body);
      for (let i = 0; i < 10; i++) await from('/v1/phone-verifications', { phone: 'x' }).expect(400);
      expect((await from('/v1/phone-verifications', { phone: 'x' }).expect(429)).body.error.code).toBe('RATE_LIMITED');
      for (let i = 0; i < 30; i++) await from('/v1/phone-verifications/check', { code: 'x' }).expect(400);
      expect((await from('/v1/phone-verifications/check', { code: 'x' }).expect(429)).body.error.code).toBe('RATE_LIMITED');
      for (let i = 0; i < 10; i++) await from('/v1/phone-verifications/callback', { phone: 'x' }).expect(400);
      expect((await from('/v1/phone-verifications/callback', { phone: 'x' }).expect(429)).body.error.code).toBe('RATE_LIMITED');
    } finally {
      names.forEach((name, i) => (process.env[name] = saved[i]));
    }
  });

  it('logs hold no number or code', () => {
    const log = logs.join('');
    expect(logs.length).toBeGreaterThan(0);
    expect(codes.length).toBeGreaterThan(5);
    for (const secret of [...codes, ...[...used].map((n) => n.slice(4)), '699999999'])
      expect(log).not.toContain(secret);
    expect(log).not.toContain('[code]');
    // The failures are logged, by their constant only.
    const failures = logs.map((l) => JSON.parse(l) as Record<string, unknown>).filter((r) => r.msg === 'Phone code not delivered');
    expect(new Set(failures.map((f) => String(f.errorCode)))).toEqual(new Set(['NOT_ON_WHATSAPP', 'PROVIDER_UNAVAILABLE', 'PROVIDER_TIMEOUT']));
  });
});
