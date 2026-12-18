import { createHmac, randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { AppLogger } from '../src/common/logging/app-logger.js';
import { type MailMessage, MailSender } from '../src/common/mail/mail-sender.js';
import { DevPhoneCodeSender } from '../src/common/phone-messages/dev-phone-code-sender.js';
import { DevWhatsAppMessageSender } from '../src/common/phone-messages/dev-whatsapp-message-sender.js';
import { PhoneCodeSender } from '../src/common/phone-messages/phone-code-sender.js';
import { WhatsAppMessageSender } from '../src/common/phone-messages/whatsapp-message-sender.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { eventually, requestWorld } from './fixtures/request-world.js';

const PREFIX = 'e2e-nw-';
const APP_KEY = 'test-only-whatsapp-app-secret';
const HANDSHAKE_WORD = 'test-only-whatsapp-verify-token';
/** The dev phone number id the webhook reads under the dev senders. */
const PHONE_NUMBER_ID = '100000000000000';

class SilentMail extends MailSender {
  send(_message: MailMessage): Promise<void> {
    return Promise.resolve();
  }
}

/** A Cameroon number of its own per run: an opt-out outlives the test's accounts. */
function newPhone(): string {
  for (;;) {
    const digits = `69${String(randomInt(0, 10_000_000)).padStart(7, '0')}`;
    // Never a dev failure ending (epic 03's dev sender fails those on purpose).
    if (!digits.endsWith('0000') && !digits.endsWith('9999')) return `+237${digits}`;
  }
}

const seconds = (ms = Date.now()) => Math.floor(ms / 1000);

function envelope(value: Record<string, unknown>): string {
  return JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'WABA',
        changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', metadata: { display_phone_number: '237600000001', phone_number_id: PHONE_NUMBER_ID }, ...value } }],
      },
    ],
  });
}

const statusBody = (wamid: string, status: 'delivered' | 'read' | 'failed', at: number, code?: number) =>
  envelope({ statuses: [{ id: wamid, status, timestamp: String(at), recipient_id: '237600000021', ...(code ? { errors: [{ code, title: 'x' }] } : {}) }] });

const inboundBody = (fromE164: string, text: string, wamid: string, at = seconds()) =>
  envelope({
    contacts: [{ profile: { name: 'Aïcha' }, wa_id: fromE164.slice(1) }],
    messages: [{ from: fromE164.slice(1), id: wamid, timestamp: String(at), type: 'text', text: { body: text } }],
  });

/**
 * Story 11-02: the shared webhook reaches the outbox. Every body is signed as Meta signs
 * (HMAC-SHA256 of the raw bytes, `X-Hub-Signature-256`); nothing calls Meta (dev senders).
 */
describe('notifications and the shared Meta webhook (story 11-02)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const logs: string[] = [];
  const messages: string[] = [];
  const codes: string[] = [];
  const phones: string[] = [];
  const inboundIds: string[] = [];
  const world = requestWorld(PREFIX, () => app, () => prisma);
  const http = () => world.http();

  const post = (body: string) =>
    http()
      .post('/webhooks/whatsapp')
      .set('content-type', 'application/json')
      .set('x-hub-signature-256', `sha256=${createHmac('sha256', APP_KEY).update(body, 'utf8').digest('hex')}`)
      .send(body);

  const inbound = (fromE164: string, text: string) => {
    const wamid = `wamid.e2e-nw-${randomUUID()}`;
    inboundIds.push(wamid);
    return { wamid, response: post(inboundBody(fromE164, text, wamid)) };
  };

  /** A reader with a verified number of their own, which they said yes for (story 11-03). */
  async function readerWithNumber(label: string, locale?: 'en') {
    const reader = await world.reader(label);
    const phone = newPhone();
    phones.push(phone);
    await world.consentedNumber(reader.id, phone);
    if (locale) await prisma.user.update({ where: { id: reader.id }, data: { locale } });
    return { ...reader, phone };
  }

  /** The reader asks for a book, a new Yaoundé shop « Page 237 » answers: the notification, once settled. */
  async function answeredRequest(reader: { id: string; cookie: string }, label: string) {
    const before = await prisma.notification.count({ where: { userId: reader.id } });
    const { body } = await http().post('/v1/requests').set('Cookie', reader.cookie).send({ title: `Le Monde s’effondre ${label}`, city: 'YAOUNDE' }).expect(201);
    const page = await world.sellerShop(`page-${label}`, 'Page 237', 'YAOUNDE');
    // An answer of before 11-09 and its queued REQUEST_ANSWERED.
    await world.legacyAnswer(page.shop.id, body.id);
    const rows = await eventually(
      () => prisma.notification.findMany({ where: { userId: reader.id }, orderBy: { createdAt: 'desc' } }),
      (found) => found.length > before && found.every((n) => n.status !== 'QUEUED' && n.status !== 'SENDING'),
    );
    return rows[0]!;
  }

  async function cleanUp(): Promise<void> {
    await world.cleanUp();
    await prisma.whatsAppOptOut.deleteMany({ where: { phoneE164: { in: phones } } });
    await prisma.whatsAppEvent.deleteMany({ where: { wamid: { startsWith: 'wamid.e2e-nw-' } } });
  }

  beforeAll(async () => {
    const saved = { ...process.env };
    Object.assign(process.env, { WHATSAPP_APP_SECRET: APP_KEY, WHATSAPP_VERIFY_TOKEN: HANDSHAKE_WORD });
    try {
      const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(MailSender)
        .useValue(new SilentMail())
        .overrideProvider(WhatsAppMessageSender)
        .useValue(new DevWhatsAppMessageSender({ NODE_ENV: 'test' }, (line) => messages.push(line)))
        .overrideProvider(PhoneCodeSender)
        .useValue(new DevPhoneCodeSender({ NODE_ENV: 'test' }, (line) => codes.push(line)))
        .compile();
      app = configureApp(moduleRef.createNestApplication());
      app.useLogger(new AppLogger((line) => logs.push(line), { format: 'json' }));
      await app.init();
    } finally {
      for (const name of ['WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN'])
        if (saved[name] === undefined) delete process.env[name];
        else process.env[name] = saved[name];
    }
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await cleanUp();
    const sent = await prisma.notification.findMany({ where: { providerMessageId: { startsWith: 'wamid.dev-msg-' } }, select: { providerMessageId: true } });
    await prisma.whatsAppEvent.deleteMany({ where: { wamid: { in: sent.map((n) => n.providerMessageId!) } } });
    await app.close();
  });

  beforeEach(() => {
    messages.length = 0;
    codes.length = 0;
    logs.length = 0;
  });

  // Delivered then read reads READ, a late delivered leaves it, a failed 131026 keeps its code.
  it('statuses move forward only', async () => {
    const reader = await readerWithNumber('statuses');
    const sent = await answeredRequest(reader, 'statuses');
    expect(sent).toMatchObject({ status: 'SENT', providerMessageId: expect.stringMatching(/^wamid\.dev-msg-/) });
    const wamid = sent.providerMessageId!;
    const t = seconds();

    await post(statusBody(wamid, 'delivered', t - 3)).expect(200);
    expect((await prisma.notification.findUniqueOrThrow({ where: { id: sent.id } })).status).toBe('DELIVERED');
    await post(statusBody(wamid, 'read', t - 2)).expect(200);
    expect((await prisma.notification.findUniqueOrThrow({ where: { id: sent.id } })).status).toBe('READ');
    // A delivered Meta sends again (a later time) never takes a read message back.
    await post(statusBody(wamid, 'delivered', t - 1)).expect(200);
    const read = await prisma.notification.findUniqueOrThrow({ where: { id: sent.id } });
    expect(read).toMatchObject({ status: 'READ', failedCode: null });
    expect(read.sentAt).toBeInstanceOf(Date);
    expect(await prisma.whatsAppEvent.findMany({ where: { wamid }, orderBy: { metaTimestamp: 'asc' }, select: { status: true, outcome: true } })).toEqual([
      { status: 'delivered', outcome: 'APPLIED' },
      { status: 'read', outcome: 'APPLIED' },
      { status: 'delivered', outcome: 'NOT_FORWARD' },
    ]);
    // Never failed once read.
    await post(statusBody(wamid, 'failed', t, 131026)).expect(200);
    expect((await prisma.notification.findUniqueOrThrow({ where: { id: sent.id } })).status).toBe('READ');

    const other = await answeredRequest(await readerWithNumber('failed'), 'failed');
    await post(statusBody(other.providerMessageId!, 'failed', seconds(), 131026)).expect(200);
    const failed = await prisma.notification.findUniqueOrThrow({ where: { id: other.id } });
    expect(failed).toMatchObject({ status: 'FAILED', skipReason: 'PROVIDER_ERROR', failedCode: 131026 });
    expect(failed.sentAt).toBeInstanceOf(Date);
  });

  it('a status Meta sends before the send stored its id is applied once the id is stored', async () => {
    const reader = await readerWithNumber('early');
    const sent = await answeredRequest(reader, 'early');
    const wamid = sent.providerMessageId!;
    // As if Meta's « delivered » had come first: the id unknown to every owner, kept UNKNOWN.
    await prisma.notification.update({ where: { id: sent.id }, data: { providerMessageId: null } });
    await post(statusBody(wamid, 'delivered', seconds())).expect(200);
    expect(await prisma.whatsAppEvent.findFirstOrThrow({ where: { wamid } })).toMatchObject({ outcome: 'UNKNOWN' });
    await prisma.notification.update({ where: { id: sent.id }, data: { providerMessageId: wamid } });
    const { MetaWebhookPending } = await import('../src/meta-webhook/public/index.js');
    await app.get(MetaWebhookPending).applyPending(wamid);
    expect((await prisma.notification.findUniqueOrThrow({ where: { id: sent.id } })).status).toBe('DELIVERED');
  });

  // Each is confirmed once, in the language of the account holding the number.
  it('stop skips, start resumes', async () => {
    const reader = await readerWithNumber('stop', 'en');
    const stop = inbound(reader.phone, 'STOP');
    expect((await stop.response.expect(200)).body).toMatchObject({ applied: 1 });
    expect(await prisma.whatsAppOptOut.count({ where: { phoneE164: reader.phone } })).toBe(1);
    expect(messages).toEqual([expect.stringMatching(/ · text · en · Binah Shelf will send you no more WhatsApp messages\. Reply START/)]);
    // Meta retries the same message: recorded once, confirmed once.
    expect((await post(inboundBody(reader.phone, 'STOP', stop.wamid)).expect(200)).body).toMatchObject({ applied: 0, duplicates: 1 });
    expect(messages).toHaveLength(1);

    messages.length = 0;
    const skipped = await answeredRequest(reader, 'stop-1');
    expect(skipped).toMatchObject({ status: 'SKIPPED', skipReason: 'OPTED_OUT', providerMessageId: null, sentAt: null });
    expect(messages).toEqual([]);

    await inbound(reader.phone, 'start').response.expect(200);
    // The number's row stays (its last word, START), so a late older « STOP » cannot win.
    expect(await prisma.whatsAppOptOut.count({ where: { phoneE164: reader.phone, optedOut: true } })).toBe(0);
    expect(messages).toEqual([expect.stringMatching(/ · text · en · WhatsApp messages from Binah Shelf are back on\./)]);

    messages.length = 0;
    const resumed = await answeredRequest(reader, 'stop-2');
    expect(resumed).toMatchObject({ status: 'SENT' });
    expect(messages).toEqual([expect.stringMatching(/ · request_answered · en · /)]);
  });

  // The reply in French by default.
  it('ARRÊT works like STOP', async () => {
    const reader = await readerWithNumber('arret');
    await inbound(reader.phone, ' Arrêt ').response.expect(200);
    expect(await prisma.whatsAppOptOut.count({ where: { phoneE164: reader.phone } })).toBe(1);
    expect(messages).toEqual([expect.stringMatching(/ · text · fr · Binah Shelf ne vous enverra plus de messages WhatsApp\. Répondez START/)]);
    const skipped = await answeredRequest(reader, 'arret');
    expect(skipped).toMatchObject({ status: 'SKIPPED', skipReason: 'OPTED_OUT' });
  });

  it('any other text changes nothing and gets no reply', async () => {
    const reader = await readerWithNumber('chatter');
    const { wamid, response } = inbound(reader.phone, 'STOP please');
    expect((await response.expect(200)).body).toMatchObject({ applied: 0, skipped: 1 });
    expect(await prisma.whatsAppOptOut.count({ where: { phoneE164: reader.phone } })).toBe(0);
    expect(messages).toEqual([]);
    // Only the text's length is kept, never the text.
    expect(await prisma.whatsAppEvent.findFirstOrThrow({ where: { wamid } })).toMatchObject({ status: 'inbound', outcome: 'IGNORED', errorCode: null, textLength: 'STOP please'.length });
  });

  // Review 11-02 round 1, P1: a transient error used to answer 200, so Meta never sent the STOP again.
  it('a STOP whose processing fails is answered 503, and applied when Meta sends it again', async () => {
    const reader = await readerWithNumber('retry');
    const wamid = `wamid.e2e-nw-${randomUUID()}`;
    inboundIds.push(wamid);
    let failures = 1;
    const { MetaWebhookHandlers } = await import('../src/meta-webhook/public/index.js');
    // A handler after the outbox's one throws once, as a pool timeout or a deadlock would.
    app.get(MetaWebhookHandlers).onInbound(async (_tx, message) => {
      if (message.wamid === wamid && failures-- > 0) throw new Error('transient');
      return { handled: false };
    });
    const body = inboundBody(reader.phone, 'STOP', wamid);
    await post(body).expect(503);
    expect(await prisma.whatsAppOptOut.count({ where: { phoneE164: reader.phone } })).toBe(0);
    expect(await prisma.whatsAppEvent.count({ where: { wamid } })).toBe(0);
    expect(messages).toEqual([]);

    expect((await post(body).expect(200)).body).toMatchObject({ applied: 1, retry: 0 });
    expect(await prisma.whatsAppOptOut.count({ where: { phoneE164: reader.phone, optedOut: true } })).toBe(1);
    expect(messages).toHaveLength(1);
  });

  // Review 11-02 round 1, P1: Meta retries for 36 h; a STOP older than the statuses' 24 h window still counts.
  it('a STOP Meta sends again more than 24 h later still turns messages off', async () => {
    const reader = await readerWithNumber('late');
    const wamid = `wamid.e2e-nw-${randomUUID()}`;
    inboundIds.push(wamid);
    expect((await post(inboundBody(reader.phone, 'STOP', wamid, seconds() - 30 * 3600)).expect(200)).body).toMatchObject({ applied: 1 });
    expect(await prisma.whatsAppOptOut.count({ where: { phoneE164: reader.phone, optedOut: true } })).toBe(1);
    expect(await answeredRequest(reader, 'late')).toMatchObject({ status: 'SKIPPED', skipReason: 'OPTED_OUT' });
  });

  // Review 11-02 round 2, P2: a STOP stamped ahead of our clock used to be kept as FUTURE, answered 200, and lost.
  it('a STOP from the future is answered 503 with nothing written, and applied when Meta sends it again', async () => {
    const reader = await readerWithNumber('future');
    const wamid = `wamid.e2e-nw-${randomUUID()}`;
    inboundIds.push(wamid);
    await post(inboundBody(reader.phone, 'STOP', wamid, seconds() + 10 * 60)).expect(503);
    expect(await prisma.whatsAppEvent.count({ where: { wamid } })).toBe(0);
    expect(await prisma.whatsAppOptOut.count({ where: { phoneE164: reader.phone } })).toBe(0);
    expect(messages).toEqual([]);
    // Meta's retry, once the clocks agree: the same message id is processed afresh.
    expect((await post(inboundBody(reader.phone, 'STOP', wamid)).expect(200)).body).toMatchObject({ applied: 1, retry: 0 });
    expect(await prisma.whatsAppOptOut.count({ where: { phoneE164: reader.phone, optedOut: true } })).toBe(1);
  });

  // Review 11-02 round 2, P3: a sender with a leading 0 is not E.164; it is dropped (200), never retried for 36 h.
  it('a sender number starting with 0 is invalid and answered 200', async () => {
    const wamid = `wamid.e2e-nw-${randomUUID()}`;
    inboundIds.push(wamid);
    expect((await post(inboundBody('+0699000000', 'STOP', wamid)).expect(200)).body).toMatchObject({ invalid: 1, retry: 0 });
    expect(await prisma.whatsAppEvent.count({ where: { wamid } })).toBe(0);
  });

  // Review 11-02 round 1, P2: Meta does not keep the order; the word sent last wins.
  it('the last word sent wins, whatever order Meta delivers them in', async () => {
    const reader = await readerWithNumber('order');
    const t = seconds();
    const stop = `wamid.e2e-nw-${randomUUID()}`;
    const start = `wamid.e2e-nw-${randomUUID()}`;
    inboundIds.push(stop, start);
    // START sent at t-60, STOP at t-30; Meta delivers the STOP first.
    await post(inboundBody(reader.phone, 'STOP', stop, t - 30)).expect(200);
    expect((await post(inboundBody(reader.phone, 'START', start, t - 60)).expect(200)).body).toMatchObject({ applied: 0, skipped: 1 });
    expect(await prisma.whatsAppOptOut.findUniqueOrThrow({ where: { phoneE164: reader.phone } })).toMatchObject({ optedOut: true });
    // Only the STOP is confirmed: the stale START gets no reply.
    expect(messages).toHaveLength(1);
    expect(await answeredRequest(reader, 'order')).toMatchObject({ status: 'SKIPPED', skipReason: 'OPTED_OUT' });
  });

  // Epic 03 still sends the code the person asks for.
  it('opt-out never blocks a code', async () => {
    const reader = await world.reader('code');
    await prisma.user.update({ where: { id: reader.id }, data: { emailVerifiedAt: new Date() } });
    const phone = newPhone();
    phones.push(phone);
    await inbound(phone, 'STOP').response.expect(200);
    expect(await prisma.whatsAppOptOut.count({ where: { phoneE164: phone } })).toBe(1);

    await http().post('/v1/phone-verifications').set('Cookie', reader.cookie).send({ phone: phone.slice(4) }).expect(201);
    const row = await prisma.phoneVerification.findFirstOrThrow({ where: { userId: reader.id }, orderBy: { createdAt: 'desc' } });
    expect(row.providerMessageId).toMatch(/^wamid\.dev-code-/);
    expect(codes).toHaveLength(2);
    expect(codes[0]).toMatch(/^\[code\] \+237 6•• •• •• \d\d → \d{6}\n$/);
    // And its statuses still reach the code, not the outbox.
    await post(statusBody(row.providerMessageId!, 'delivered', seconds())).expect(200);
    expect((await prisma.phoneVerification.findUniqueOrThrow({ where: { id: row.id } })).deliveryStatus).toBe('DELIVERED');
  });

  // Neither the number nor the text reach the API logs.
  it('inbound not logged', async () => {
    const reader = await readerWithNumber('quiet');
    const text = `Bonjour ${randomUUID()}`;
    await inbound(reader.phone, text).response.expect(200);
    await inbound(reader.phone, 'STOP').response.expect(200);
    // A body the schema refuses is logged by its code only.
    await post(envelope({ messages: [{ from: reader.phone.slice(1), id: 'not a wamid', timestamp: '1', type: 'text', text: { body: text } }] })).expect(200);
    const all = logs.join('\n');
    expect(all).toContain('WHATSAPP_WEBHOOK_ENTRY');
    for (const secret of [reader.phone, reader.phone.slice(1), reader.phone.slice(4), text, 'Aïcha']) expect(all).not.toContain(secret);
  });

  it('the dev outbox lists the simulated messages and plays « read » through the webhook', async () => {
    const reader = await readerWithNumber('outbox');
    const sent = await answeredRequest(reader, 'outbox');
    const listed = await http().get('/v1/dev/whatsapp').expect(200);
    const message = (listed.body.messages as Array<Record<string, unknown>>).find((m) => m.wamid === sent.providerMessageId);
    expect(message).toMatchObject({ template: 'request_answered', language: 'fr', status: 'SENT', phoneMasked: expect.stringMatching(/^\+237 6•• •• •• \d\d$/) });
    expect(JSON.stringify(listed.body)).not.toContain(reader.phone.slice(4));

    await http().post('/v1/dev/whatsapp/events').send({ kind: 'read', wamid: sent.providerMessageId }).expect(200, { applied: 1, skipped: 0, duplicates: 0 });
    const after = await http().get('/v1/dev/whatsapp').expect(200);
    expect((after.body.messages as Array<Record<string, unknown>>).find((m) => m.wamid === sent.providerMessageId)).toMatchObject({ status: 'READ' });

    // A reply from the message's number: the page never sends a number of its own.
    await http().post('/v1/dev/whatsapp/events').send({ kind: 'inbound', wamid: sent.providerMessageId, text: 'STOP' }).expect(200);
    expect(await prisma.whatsAppOptOut.count({ where: { phoneE164: reader.phone } })).toBe(1);
    await http().post('/v1/dev/whatsapp/events').send({ kind: 'inbound', wamid: 'wamid.unknown', text: 'STOP' }).expect(404);
    await http().post('/v1/dev/whatsapp/events').send({ kind: 'inbound', phone: reader.phone, text: 'STOP' }).expect(400);
    const replies = await prisma.whatsAppEvent.findMany({ where: { wamid: { startsWith: 'wamid.dev-in-' } }, select: { wamid: true } });
    await prisma.whatsAppEvent.deleteMany({ where: { wamid: { in: replies.map((r) => r.wamid) } } });
  });

  // The list and the events are 404: in production, and anywhere not development or test (review 11-02 round 1, P2).
  it('dev outbox refused in production', async () => {
    const reader = await readerWithNumber('prod');
    const sent = await answeredRequest(reader, 'prod');
    const saved = process.env.NODE_ENV;
    try {
      for (const env of ['production', 'staging', undefined]) {
        if (env === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = env;
        await http().get('/v1/dev/whatsapp').expect(404);
        await http().post('/v1/dev/whatsapp/events').send({ kind: 'read', wamid: sent.providerMessageId }).expect(404);
      }
    } finally {
      process.env.NODE_ENV = saved;
    }
    expect((await prisma.notification.findUniqueOrThrow({ where: { id: sent.id } })).status).toBe('SENT');
  });

  // Story 13-01 review round 1, P1: the preview runs in development mode on a public address, so
  // development alone never opens the dev routes: only BINAH_DEV_ROUTES=1 on a developer's machine.
  it('dev outbox refused in development unless BINAH_DEV_ROUTES=1', async () => {
    const reader = await readerWithNumber('devflag');
    const sent = await answeredRequest(reader, 'devflag');
    const saved = { mode: process.env.NODE_ENV, flag: process.env.BINAH_DEV_ROUTES };
    try {
      process.env.NODE_ENV = 'development';
      for (const flag of [undefined, '', '0', 'true', 'yes']) {
        if (flag === undefined) delete process.env.BINAH_DEV_ROUTES;
        else process.env.BINAH_DEV_ROUTES = flag;
        await http().get('/v1/dev/whatsapp').expect(404);
        await http().post('/v1/dev/whatsapp/events').send({ kind: 'inbound', wamid: sent.providerMessageId, text: 'STOP' }).expect(404);
      }
      expect(await prisma.whatsAppOptOut.count({ where: { phoneE164: reader.phone } })).toBe(0);
      process.env.BINAH_DEV_ROUTES = '1';
      await http().get('/v1/dev/whatsapp').expect(200);
    } finally {
      process.env.NODE_ENV = saved.mode;
      if (saved.flag === undefined) delete process.env.BINAH_DEV_ROUTES;
      else process.env.BINAH_DEV_ROUTES = saved.flag;
    }
  });

  // Review 11-02 round 1, P2: in development with a real sender (the Cloud API), a played STOP would reach Meta.
  it('dev outbox refused when the message sender in use is not the simulated one', async () => {
    const reader = await readerWithNumber('cloud');
    const sent = await answeredRequest(reader, 'cloud');
    const sender = app.get(WhatsAppMessageSender);
    Object.defineProperty(sender, 'simulated', { value: false, configurable: true });
    try {
      await http().get('/v1/dev/whatsapp').expect(404);
      await http().post('/v1/dev/whatsapp/events').send({ kind: 'inbound', wamid: sent.providerMessageId, text: 'STOP' }).expect(404);
    } finally {
      Object.defineProperty(sender, 'simulated', { value: true, configurable: true });
    }
    expect(await prisma.whatsAppOptOut.count({ where: { phoneE164: reader.phone } })).toBe(0);
  });

  // A verification code is never shown on the page (review 11-02 round 1, P3).
  it('the dev outbox masks verification codes', async () => {
    const reader = await world.reader('masked');
    await prisma.user.update({ where: { id: reader.id }, data: { emailVerifiedAt: new Date() } });
    const phone = newPhone();
    phones.push(phone);
    await http().post('/v1/phone-verifications').set('Cookie', reader.cookie).send({ phone: phone.slice(4) }).expect(201);
    const code = /→ (\d{6})/.exec(codes.join(''))![1]!;
    const listed = await http().get('/v1/dev/whatsapp').expect(200);
    expect((listed.body.messages as Array<Record<string, unknown>>).some((m) => m.template === 'code')).toBe(true);
    expect(JSON.stringify(listed.body)).not.toContain(code);
  });
});
