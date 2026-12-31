import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { type MailMessage, MailSender } from '../src/common/mail/mail-sender.js';
import { DevWhatsAppMessageSender } from '../src/common/phone-messages/dev-whatsapp-message-sender.js';
import { PhoneCodeSender, type SentCode } from '../src/common/phone-messages/phone-code-sender.js';
import { type SentMessage, type WhatsAppLanguage, WhatsAppMessageSender, type WhatsAppMessageTemplate } from '../src/common/phone-messages/whatsapp-message-sender.js';
import { NotificationsService } from '../src/notifications/public/index.js';
import { lockNumberFacts, PhoneVerifiedHooks } from '../src/phone-verification/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { eventually, requestWorld } from './fixtures/request-world.js';

const PREFIX = 'notif-prefs-';
const KINDS = ['ORDER_TRACKING', 'SHELF_PRICE_DROP', 'SHELF_BACK_IN_STOCK', 'REQUEST_ANSWERED'];

class SilentMail extends MailSender {
  send(_message: MailMessage): Promise<void> {
    return Promise.resolve();
  }
}

/** The dev sender, the numbers it sent to kept. */
class RecordingSender extends WhatsAppMessageSender {
  sentTo: string[] = [];
  private readonly dev = new DevWhatsAppMessageSender({ NODE_ENV: 'test' }, () => {});

  send(phone: string, template: WhatsAppMessageTemplate, language: WhatsAppLanguage, params: readonly string[]): Promise<SentMessage> {
    this.sentTo.push(phone);
    return this.dev.send(phone, template, language, params);
  }

  sendText(phone: string, text: string, language: WhatsAppLanguage): Promise<SentMessage> {
    return this.dev.sendText(phone, text, language);
  }
}

/** Epic 03's code sender, the last code per number kept: a number verified the real way, hooks and all. */
class CodeKeeper extends PhoneCodeSender {
  readonly codes = new Map<string, string>();

  sendCode(phoneE164: string, code: string): Promise<SentCode> {
    this.codes.set(phoneE164, code);
    return Promise.resolve({ providerMessageId: null });
  }
}

function newPhone(): string {
  for (;;) {
    const digits = `69${String(randomInt(0, 10_000_000)).padStart(7, '0')}`;
    // Never a dev failure ending (epic 03's dev sender fails those on purpose).
    if (!digits.endsWith('0000') && !digits.endsWith('9999')) return `+237${digits}`;
  }
}

describe('« Ce qu’on vous envoie » (story 11-03): nothing is sent without a yes for the current number, kind by kind', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const sender = new RecordingSender();
  const codes = new CodeKeeper();
  const world = requestWorld(PREFIX, () => app, () => prisma);
  const http = () => world.http();
  const phones: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailSender)
      .useValue(new SilentMail())
      .overrideProvider(WhatsAppMessageSender)
      .useValue(sender)
      .overrideProvider(PhoneCodeSender)
      .useValue(codes)
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.whatsAppOptOut.deleteMany({ where: { phoneE164: { in: phones } } });
    await world.cleanUp();
    await app.close();
  });

  beforeEach(() => {
    sender.sentTo = [];
  });

  async function readerWithNumber(label: string) {
    const reader = await world.reader(label);
    const phone = newPhone();
    phones.push(phone);
    await world.verifiedNumber(reader.id, phone);
    return { ...reader, phone };
  }

  /** `phone` verified by the account through epic 03's code, as the page does it (not a row written by hand). */
  async function verifiedByCode(reader: { id: string; cookie: string }, phone: string) {
    await prisma.user.update({ where: { id: reader.id }, data: { emailVerifiedAt: new Date() } });
    await http().post('/v1/phone-verifications').set('Cookie', reader.cookie).send({ phone }).expect(201);
    await http().post('/v1/phone-verifications/check').set('Cookie', reader.cookie).send({ code: codes.codes.get(phone) }).expect(200);
  }

  /** What the daily purge does to `phone`'s verifications by `userId` once 30 days have passed. */
  async function purged(userId: string, phone: string) {
    await prisma.phoneVerification.deleteMany({ where: { userId, phoneE164: phone } });
  }

  /** The reader asks for a book, a new Yaoundé shop answers: their notification, once settled. */
  async function answeredFor(reader: { id: string; cookie: string }, label: string) {
    const before = await prisma.notification.count({ where: { userId: reader.id } });
    const { body } = await http().post('/v1/requests').set('Cookie', reader.cookie).send({ title: `Le Monde s’effondre ${label}`, city: 'YAOUNDE' }).expect(201);
    const page = await world.sellerShop(`page-${label}`, 'Page 237', 'YAOUNDE');
    // An answer of before 11-09 and its queued REQUEST_ANSWERED (11-09's REQUEST_FOUND counts in the same switch).
    await world.legacyAnswer(page.shop.id, body.id);
    const rows = await eventually(
      () => prisma.notification.findMany({ where: { userId: reader.id }, orderBy: { createdAt: 'asc' } }),
      (found) => found.length > before && found.every((n) => n.status !== 'QUEUED' && n.status !== 'SENDING'),
    );
    return rows.at(-1)!;
  }

  const enabledOf = (body: { kinds: Array<{ kind: string; enabled: boolean }> }) => Object.fromEntries(body.kinds.map(({ kind, enabled }) => [kind, enabled]));

  it('consent turns the four kinds on', async () => {
    const reader = await readerWithNumber('consent');
    const before = (await http().get('/v1/me/notifications').set('Cookie', reader.cookie).expect(200)).body;
    expect(before).toMatchObject({ phone: { phoneMasked: expect.stringContaining('••') }, consent: null, optedOut: false });
    expect(before.kinds.map((k: { kind: string }) => k.kind)).toEqual(KINDS);
    expect(Object.values(enabledOf(before))).toEqual([false, false, false, false]);
    // The number itself never leaves the API whole.
    expect(JSON.stringify(before)).not.toContain(reader.phone.slice(4));

    const after = (await http().post('/v1/me/notifications/consent').set('Cookie', reader.cookie).send({}).expect(200)).body;
    expect(after.consent).toMatchObject({ phoneMasked: before.phone.phoneMasked, current: true });
    expect(Object.values(enabledOf(after))).toEqual([true, true, true, true]);
    expect(await prisma.notificationConsent.findUnique({ where: { userId: reader.id } })).toMatchObject({ phoneE164: reader.phone });
    expect(await answeredFor(reader, 'consent')).toMatchObject({ status: 'SENT' });
    expect(sender.sentTo).toEqual([reader.phone]);
  });

  it('no number verified within 30 days: the yes is refused, PHONE_NOT_VERIFIED', async () => {
    const reader = await world.reader('no-number');
    const body = (await http().get('/v1/me/notifications').set('Cookie', reader.cookie).expect(200)).body;
    expect(body).toMatchObject({ phone: null, consent: null });
    const refused = await http().post('/v1/me/notifications/consent').set('Cookie', reader.cookie).send({}).expect(409);
    expect(refused.body.error.code).toBe('PHONE_NOT_VERIFIED');
    // Verified 31 days ago: too old to say yes for.
    const old = new Date(Date.now() - 31 * 24 * 3_600_000);
    await prisma.phoneVerification.create({ data: { userId: reader.id, phoneE164: newPhone(), codeHash: 'a'.repeat(64), createdAt: old, expiresAt: old, consumedAt: old, verifiedAt: old } });
    await http().post('/v1/me/notifications/consent').set('Cookie', reader.cookie).send({}).expect(409);
    expect(await prisma.notificationConsent.count({ where: { userId: reader.id } })).toBe(0);
  });

  // A kind off: KIND_OFF; turned back on, the next is SENT.
  it('kind off skips', async () => {
    const reader = await readerWithNumber('kind-off');
    await http().post('/v1/me/notifications/consent').set('Cookie', reader.cookie).send({}).expect(200);
    const off = (await http().put('/v1/me/notifications').set('Cookie', reader.cookie).send({ kind: 'REQUEST_ANSWERED', enabled: false }).expect(200)).body;
    expect(enabledOf(off)).toEqual({ ORDER_TRACKING: true, SHELF_PRICE_DROP: true, SHELF_BACK_IN_STOCK: true, REQUEST_ANSWERED: false });
    expect(await answeredFor(reader, 'kind-off-1')).toMatchObject({ status: 'SKIPPED', skipReason: 'KIND_OFF', sentAt: null });
    expect(sender.sentTo).toEqual([]);

    await http().put('/v1/me/notifications').set('Cookie', reader.cookie).send({ kind: 'REQUEST_ANSWERED', enabled: true }).expect(200);
    expect(await answeredFor(reader, 'kind-off-2')).toMatchObject({ status: 'SENT' });
    expect(sender.sentTo).toEqual([reader.phone]);
  });

  it('verified for a shop is not consent', async () => {
    // Epic 03's code, as a shop application asks it: the number is verified, nothing was said yes to.
    const reader = await readerWithNumber('shop-only');
    expect(await answeredFor(reader, 'shop-only')).toMatchObject({ status: 'SKIPPED', skipReason: 'NO_CONSENT' });
    expect(sender.sentTo).toEqual([]);
  });

  // Yes for A, then B verified: nothing sent until a yes for B.
  it('new number needs new consent', async () => {
    const reader = await readerWithNumber('new-number');
    await http().post('/v1/me/notifications/consent').set('Cookie', reader.cookie).send({}).expect(200);
    await new Promise((resolve) => setTimeout(resolve, 5));
    // A mask shows the last two digits: B must not end as A does, or the two read the same.
    let numberB = newPhone();
    while (numberB.slice(-2) === reader.phone.slice(-2)) numberB = newPhone();
    phones.push(numberB);
    await world.verifiedNumber(reader.id, numberB);

    const changed = (await http().get('/v1/me/notifications').set('Cookie', reader.cookie).expect(200)).body;
    expect(changed.consent).toMatchObject({ current: false });
    expect(changed.consent.phoneMasked).not.toBe(changed.phone.phoneMasked);
    expect(await answeredFor(reader, 'new-number-1')).toMatchObject({ status: 'SKIPPED', skipReason: 'NO_CONSENT' });
    expect(sender.sentTo).toEqual([]);

    await http().post('/v1/me/notifications/consent').set('Cookie', reader.cookie).send({}).expect(200);
    expect(await answeredFor(reader, 'new-number-2')).toMatchObject({ status: 'SENT' });
    expect(sender.sentTo).toEqual([numberB]);
  });

  // Review 11-03 round 1: a yes for A must not come back once B's verification is purged (30 days).
  it('new number needs new consent, after the purge too', async () => {
    const reader = await readerWithNumber('purge-changed');
    await http().post('/v1/me/notifications/consent').set('Cookie', reader.cookie).send({}).expect(200);
    const numberB = newPhone();
    phones.push(numberB);
    await verifiedByCode(reader, numberB);
    expect((await http().get('/v1/me/notifications').set('Cookie', reader.cookie).expect(200)).body.consent).toBeNull();

    await purged(reader.id, numberB);
    expect((await http().get('/v1/me/notifications').set('Cookie', reader.cookie).expect(200)).body).toMatchObject({ consent: null });
    expect(await answeredFor(reader, 'purge-changed')).toMatchObject({ status: 'SKIPPED', skipReason: 'NO_CONSENT' });
    expect(sender.sentTo).toEqual([]);
  });

  // Review 11-03 round 1: a number another account verified stays theirs after the purge.
  it('a number another account verified never goes back to the old reader, after the purge too', async () => {
    const reader = await readerWithNumber('purge-taken');
    await http().post('/v1/me/notifications/consent').set('Cookie', reader.cookie).send({}).expect(200);
    const holder = await world.reader('purge-taken-holder');
    await verifiedByCode(holder, reader.phone);
    expect(await prisma.notificationConsent.count({ where: { userId: reader.id } })).toBe(0);

    await purged(holder.id, reader.phone);
    expect(await answeredFor(reader, 'purge-taken')).toMatchObject({ status: 'SKIPPED', skipReason: 'NO_CONSENT' });
    expect(sender.sentTo).toEqual([]);
  });

  // Review 11-03 round 1 (P3): the yes is for the number on screen, never one verified in another tab since.
  it('the yes names the number it was given for: another number verified since is a 409', async () => {
    const reader = await readerWithNumber('stale-screen');
    const shown = (await http().get('/v1/me/notifications').set('Cookie', reader.cookie).expect(200)).body.phone;
    await new Promise((resolve) => setTimeout(resolve, 5));
    const numberB = newPhone();
    phones.push(numberB);
    await world.verifiedNumber(reader.id, numberB);
    const refused = await http().post('/v1/me/notifications/consent').set('Cookie', reader.cookie).send({ verifiedAt: shown.verifiedAt }).expect(409);
    expect(refused.body.error.code).toBe('PHONE_CHANGED');
    expect(await prisma.notificationConsent.count({ where: { userId: reader.id } })).toBe(0);

    const now = (await http().get('/v1/me/notifications').set('Cookie', reader.cookie).expect(200)).body.phone;
    await http().post('/v1/me/notifications/consent').set('Cookie', reader.cookie).send({ verifiedAt: now.verifiedAt }).expect(200);
    await http().post('/v1/me/notifications/consent').set('Cookie', reader.cookie).send({ verifiedAt: 'yesterday' }).expect(400);
  });

  // Review 11-03 round 2 (P2): a yes written while another account verifies the same number waits for
  // the verification, then sees it; it never lands after the hook that would have ended it.
  it('a yes written while another account verifies the number waits for it, then is refused', async () => {
    const reader = await readerWithNumber('race-taken');
    const holder = await world.reader('race-taken-holder');
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let inside!: () => void;
    const verifying = new Promise<void>((resolve) => (inside = resolve));
    // The verification as `check()` runs it: the locks, the row turned verified, the hooks; not committed yet.
    const verification = prisma.$transaction(
      async (tx) => {
        await lockNumberFacts(tx, holder.id, reader.phone);
        const now = new Date();
        await tx.phoneVerification.create({
          data: { userId: holder.id, phoneE164: reader.phone, codeHash: 'b'.repeat(64), createdAt: now, expiresAt: now, consumedAt: now, verifiedAt: now },
        });
        await app.get(PhoneVerifiedHooks).run(tx, holder.id, reader.phone);
        inside();
        await held;
      },
      { timeout: 15_000 },
    );
    await verifying;
    let answered = false;
    const consent = http()
      .post('/v1/me/notifications/consent')
      .set('Cookie', reader.cookie)
      .send({})
      .then((response) => {
        answered = true;
        return response;
      });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(answered).toBe(false);

    release();
    await verification;
    const response = await consent;
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('PHONE_NOT_VERIFIED');
    expect(await prisma.notificationConsent.count({ where: { userId: reader.id } })).toBe(0);
  });

  // Review 11-03 round 2 (P3): the hooks run inside the verification, so one that fails undoes it all.
  it('a hook that fails rolls the verification back: nothing verified, no yes ended', async () => {
    const reader = await readerWithNumber('hook-fails');
    await http().post('/v1/me/notifications/consent').set('Cookie', reader.cookie).send({}).expect(200);
    const holder = await world.reader('hook-fails-holder');
    const failing = reader.phone;
    app.get(PhoneVerifiedHooks).register((_tx, _userId, phone) => (phone === failing ? Promise.reject(new Error('hook failed')) : Promise.resolve()));

    await prisma.user.update({ where: { id: holder.id }, data: { emailVerifiedAt: new Date() } });
    await http().post('/v1/phone-verifications').set('Cookie', holder.cookie).send({ phone: failing }).expect(201);
    await http().post('/v1/phone-verifications/check').set('Cookie', holder.cookie).send({ code: codes.codes.get(failing) }).expect(500);
    expect(await prisma.phoneVerification.count({ where: { userId: holder.id, verifiedAt: { not: null } } })).toBe(0);
    expect(await prisma.notificationConsent.findUnique({ where: { userId: reader.id } })).toMatchObject({ phoneE164: reader.phone });
  });

  // Review 11-03 round 2 (P3): consent and switches are read when the row is sent, not when it was queued.
  it('checked at send time: a row queued before its kind is turned off, or before the yes is withdrawn, is skipped by the sweep', async () => {
    const reader = await readerWithNumber('queued-then-off');
    await http().post('/v1/me/notifications/consent').set('Cookie', reader.cookie).send({}).expect(200);
    const notifications = app.get(NotificationsService);
    const queued = () =>
      prisma.$transaction((tx) => notifications.notify(tx, { userId: reader.id, kind: 'REQUEST_ANSWERED', ref: { type: 'BookRequest', id: randomUUID() } }));
    const sweep = () => notifications.sweep(new Date(Date.now() + 2 * 60_000));

    const first = await queued();
    await http().put('/v1/me/notifications').set('Cookie', reader.cookie).send({ kind: 'REQUEST_ANSWERED', enabled: false }).expect(200);
    await sweep();
    expect(await prisma.notification.findUnique({ where: { id: first.id } })).toMatchObject({ status: 'SKIPPED', skipReason: 'KIND_OFF' });

    await http().put('/v1/me/notifications').set('Cookie', reader.cookie).send({ kind: 'REQUEST_ANSWERED', enabled: true }).expect(200);
    const second = await queued();
    await http().delete('/v1/me/notifications/consent').set('Cookie', reader.cookie).expect(204);
    await sweep();
    expect(await prisma.notification.findUnique({ where: { id: second.id } })).toMatchObject({ status: 'SKIPPED', skipReason: 'NO_CONSENT' });
    expect(sender.sentTo).toEqual([]);
  });

  // Review 11-03 round 2 (P3), decided: one current number per account, a shop's included. Verifying a
  // shop's number through epic 03 ends the reader's yes for their own; a new yes names the new number.
  it('verifying a shop’s number ends the yes for the reader’s own number', async () => {
    const reader = await readerWithNumber('shop-number');
    await http().post('/v1/me/notifications/consent').set('Cookie', reader.cookie).send({}).expect(200);
    const shopNumber = newPhone();
    phones.push(shopNumber);
    await verifiedByCode(reader, shopNumber);
    expect(await prisma.notificationConsent.count({ where: { userId: reader.id } })).toBe(0);
    expect(await answeredFor(reader, 'shop-number')).toMatchObject({ status: 'SKIPPED', skipReason: 'NO_CONSENT' });
    expect(sender.sentTo).toEqual([]);
  });

  // PUT changes the caller's switches only; a user id sent is refused; signed out is 401.
  it('own preferences only', async () => {
    const one = await readerWithNumber('own-1');
    const two = await readerWithNumber('own-2');
    await http().post('/v1/me/notifications/consent').set('Cookie', one.cookie).send({}).expect(200);
    await http().post('/v1/me/notifications/consent').set('Cookie', two.cookie).send({}).expect(200);

    await http().put('/v1/me/notifications').set('Cookie', one.cookie).send({ kind: 'SHELF_PRICE_DROP', enabled: false }).expect(200);
    expect(enabledOf((await http().get('/v1/me/notifications').set('Cookie', two.cookie).expect(200)).body).SHELF_PRICE_DROP).toBe(true);
    expect(enabledOf((await http().get('/v1/me/notifications').set('Cookie', one.cookie).expect(200)).body).SHELF_PRICE_DROP).toBe(false);

    const smuggled = await http().put('/v1/me/notifications').set('Cookie', one.cookie).send({ kind: 'SHELF_BACK_IN_STOCK', enabled: false, userId: two.id }).expect(400);
    expect(smuggled.body.error.code).toBe('VALIDATION_FAILED');
    await http().get('/v1/me/notifications').query({ userId: two.id }).set('Cookie', one.cookie).expect(400);
    expect(enabledOf((await http().get('/v1/me/notifications').set('Cookie', two.cookie).expect(200)).body).SHELF_BACK_IN_STOCK).toBe(true);

    await http().put('/v1/me/notifications').set('Cookie', one.cookie).send({ kind: 'NEWSLETTER', enabled: true }).expect(400);
    await http().put('/v1/me/notifications').set('Cookie', one.cookie).send({ kind: 'SHELF_PRICE_DROP', enabled: 'yes' }).expect(400);

    await http().get('/v1/me/notifications').expect(401);
    await http().put('/v1/me/notifications').send({ kind: 'SHELF_PRICE_DROP', enabled: true }).expect(401);
    await http().post('/v1/me/notifications/consent').send({}).expect(401);
    await http().delete('/v1/me/notifications/consent').expect(401);
  });

  it('stopping everything withdraws the yes: NO_CONSENT; a « STOP » shows on the page', async () => {
    const reader = await readerWithNumber('withdraw');
    await http().post('/v1/me/notifications/consent').set('Cookie', reader.cookie).send({}).expect(200);
    await http().delete('/v1/me/notifications/consent').set('Cookie', reader.cookie).expect(204);
    expect((await http().get('/v1/me/notifications').set('Cookie', reader.cookie).expect(200)).body.consent).toBeNull();
    expect(await answeredFor(reader, 'withdraw')).toMatchObject({ status: 'SKIPPED', skipReason: 'NO_CONSENT' });

    await http().post('/v1/me/notifications/consent').set('Cookie', reader.cookie).send({}).expect(200);
    await prisma.whatsAppOptOut.create({ data: { phoneE164: reader.phone } });
    expect((await http().get('/v1/me/notifications').set('Cookie', reader.cookie).expect(200)).body).toMatchObject({ optedOut: true, consent: { current: true } });
    expect(await answeredFor(reader, 'withdraw-stop')).toMatchObject({ status: 'SKIPPED', skipReason: 'OPTED_OUT' });
    expect(sender.sentTo).toEqual([]);
  });

  it('a deleted account’s consent and switches go with it', async () => {
    const reader = await readerWithNumber('deleted');
    await http().post('/v1/me/notifications/consent').set('Cookie', reader.cookie).send({}).expect(200);
    const notifications = app.get((await import('../src/notifications/public/index.js')).NotificationsService);
    await prisma.$transaction((tx) => notifications.forgetReader(tx, reader.id));
    expect(await prisma.notificationConsent.count({ where: { userId: reader.id } })).toBe(0);
    expect(await prisma.notificationPreference.count({ where: { userId: reader.id } })).toBe(0);
  });
});
