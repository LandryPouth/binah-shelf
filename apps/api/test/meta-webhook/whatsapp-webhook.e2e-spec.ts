import { createHmac, randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { AppLogger } from '../../src/common/logging/app-logger.js';
import { type MailMessage, MailSender } from '../../src/common/mail/mail-sender.js';
import { DevPhoneCodeSender } from '../../src/common/phone-messages/dev-phone-code-sender.js';
import { PhoneCodeSender, type SentCode } from '../../src/common/phone-messages/phone-code-sender.js';
import { fixtureBody } from '../../src/meta-webhook/scripts/whatsapp-event.js';
import { DEV_PHONE_NUMBER_ID } from '../../src/meta-webhook/config.js';
import { META_WEBHOOK_CLEANUP_JOB, MetaWebhookCleanup, WHATSAPP_EVENTS_KEPT_MS } from '../../src/meta-webhook/meta-webhook-cleanup.service.js';
import { signMetaBody } from '../../src/meta-webhook/signature.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { TERMS_VERSION } from '../../src/identity/public/index.js';

const PREFIX = 'e2e-wa-hook-';
const PASS = 'lecture8';
const APP_KEY = 'test-only-whatsapp-app-secret';
const HANDSHAKE_WORD = 'test-only-whatsapp-verify-token';
const HOUR = 3600_000;

/** The dev sender, silenced; `nextWamid` makes the next send answer that message id (a status may come first). */
class ScriptedSender extends PhoneCodeSender {
  nextWamid: string | null = null;
  private readonly dev = new DevPhoneCodeSender(process.env, () => {});

  sendCode(phoneE164: string, code: string): Promise<SentCode> {
    const wamid = this.nextWamid;
    this.nextWamid = null;
    return wamid ? Promise.resolve({ providerMessageId: wamid }) : this.dev.sendCode(phoneE164, code);
  }
}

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

const seconds = (ms = Date.now()) => Math.floor(ms / 1000);

/** A number of its own (the 5-an-hour cap per number counts every account), never a dev failure ending. */
function randomPhone(): string {
  for (;;) {
    const digits = `69${String(randomInt(0, 10_000_000)).padStart(7, '0')}`;
    if (!digits.endsWith('0000') && !digits.endsWith('9999')) return digits;
  }
}

/** Builds a test app with the given webhook variables (read at startup), the dev sender silenced. */
async function startApp(
  env: { WHATSAPP_APP_SECRET: string; WHATSAPP_VERIFY_TOKEN: string; WHATSAPP_WEBHOOK_FAILURE_LIMIT?: string },
  logs: string[],
  sender = new ScriptedSender(),
) {
  const saved = { ...process.env };
  Object.assign(process.env, env);
  try {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PhoneCodeSender)
      .useValue(sender)
      .overrideProvider(MailSender)
      .useValue(new SilentMail())
      .compile();
    const app = configureApp(moduleRef.createNestApplication());
    app.useLogger(new AppLogger((line) => logs.push(line), { format: 'json' }));
    await app.init();
    return app;
  } finally {
    for (const name of ['WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN', 'WHATSAPP_WEBHOOK_FAILURE_LIMIT'])
      if (saved[name] === undefined) delete process.env[name];
      else process.env[name] = saved[name];
  }
}

/**
 * Story 03-06: Meta's signed WhatsApp webhook against the real test database. Every body is a
 * fixture of `test/fixtures/whatsapp/`, signed as Meta signs (HMAC-SHA256 of the raw bytes).
 */
describe('WhatsApp webhook (story 03-06)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const logs: string[] = [];
  const sender = new ScriptedSender();
  const http = () => request(app.getHttpServer());

  async function account(label: string) {
    const address = `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
    const res = await http().post('/v1/auth/register').send({ name: `${PREFIX}${label}`, email: address, password: PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
    const user = await prisma.user.update({ where: { email: address }, data: { emailVerifiedAt: new Date() } });
    return { id: user.id, cookie: cookieHeader(res) };
  }

  /** A code sent through the API (dev sender): its row, with its fake message id. */
  async function sentCode(label: string, phone = randomPhone()) {
    const owner = await account(label);
    await http().post('/v1/phone-verifications').set('Cookie', owner.cookie).send({ phone }).expect(201);
    const row = await prisma.phoneVerification.findFirstOrThrow({ where: { userId: owner.id }, orderBy: { createdAt: 'desc' } });
    return { owner, phone, row, wamid: row.providerMessageId! };
  }

  /** `signature: null` sends no header at all. */
  const post = (body: string, signature: string | null = signMetaBody(body, APP_KEY)) => {
    const req = http().post('/webhooks/whatsapp').set('content-type', 'application/json');
    return (signature === null ? req : req.set('x-hub-signature-256', signature)).send(body);
  };
  const event = (fixture: string, wamid: string, at = seconds()) => fixtureBody(fixture, wamid, at);
  const row = (wamid: string) => prisma.phoneVerification.findUniqueOrThrow({ where: { providerMessageId: wamid } });

  async function cleanUp(): Promise<void> {
    const users = await prisma.user.findMany({ where: { email: { startsWith: PREFIX } }, select: { id: true } });
    const ids = users.map((u) => u.id);
    await prisma.auditEntry.deleteMany({ where: { OR: [{ subjectId: { in: ids } }, { actorId: { in: ids } }] } });
    await prisma.session.deleteMany({ where: { userId: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
    await prisma.whatsAppEvent.deleteMany({ where: { wamid: { startsWith: 'wamid.dev-' } } });
    await prisma.whatsAppEvent.deleteMany({ where: { wamid: { startsWith: 'wamid.e2e-' } } });
  }

  beforeAll(async () => {
    app = await startApp({ WHATSAPP_APP_SECRET: APP_KEY, WHATSAPP_VERIFY_TOKEN: HANDSHAKE_WORD }, logs, sender);
    prisma = app.get(PrismaService);
    await cleanUp();
  });

  afterAll(async () => {
    await cleanUp();
    await app.close();
  });

  it('verify token handshake: the challenge as text with our token, 403 otherwise', async () => {
    const handshake = (query: Record<string, string>) => http().get('/webhooks/whatsapp').query(query);
    const ok = await handshake({ 'hub.mode': 'subscribe', 'hub.verify_token': HANDSHAKE_WORD, 'hub.challenge': '1158201444' }).expect(200);
    expect(ok.text).toBe('1158201444');
    expect(ok.headers['content-type']).toMatch(/^text\/plain/);

    for (const query of <Record<string, string>[]>[
      { 'hub.mode': 'subscribe', 'hub.verify_token': 'wrong-token', 'hub.challenge': '1158201444' },
      { 'hub.mode': 'subscribe', 'hub.verify_token': `${HANDSHAKE_WORD}x`, 'hub.challenge': '1158201444' },
      { 'hub.mode': 'unsubscribe', 'hub.verify_token': HANDSHAKE_WORD, 'hub.challenge': '1158201444' },
      { 'hub.mode': 'subscribe', 'hub.challenge': '1158201444' },
      // Never a reflected page: only Meta's integer-like challenge is echoed.
      { 'hub.mode': 'subscribe', 'hub.verify_token': HANDSHAKE_WORD, 'hub.challenge': '<script>alert(1)</script>' },
    ]) {
      const res = await handshake(query).expect(403);
      expect(res.text).not.toContain('1158201444');
    }
  });

  it('signed event applied, unsigned refused: wrong, missing or sha1 signature → 401 and nothing changes', async () => {
    const { wamid } = await sentCode('signed');
    expect((await row(wamid)).deliveryStatus).toBe('SENT');

    const read = event('read', wamid);
    const sha1 = `sha1=${createHmac('sha1', APP_KEY).update(read).digest('hex')}`;
    for (const signature of [null, signMetaBody(read, 'another-secret'), sha1, signMetaBody(`${read} `, APP_KEY), 'sha256='])
      expect((await post(read, signature).expect(401)).body.error.code).toBe('WEBHOOK_SIGNATURE_INVALID');
    expect((await row(wamid)).deliveryStatus).toBe('SENT');
    expect(await prisma.whatsAppEvent.count({ where: { wamid } })).toBe(0);

    await post(event('delivered', wamid)).expect(200);
    const delivered = await row(wamid);
    expect(delivered).toMatchObject({ deliveryStatus: 'DELIVERED', deliveryError: null });
    expect(delivered.deliveryUpdatedAt).toBeInstanceOf(Date);

    // A body signed over other bytes than those sent (Meta signs the raw bytes, not the JSON).
    const reformatted = JSON.stringify(JSON.parse(read), null, 4);
    await post(reformatted, signMetaBody(read, APP_KEY)).expect(401);
    expect((await row(wamid)).deliveryStatus).toBe('DELIVERED');
  });

  it('same event twice, old or unknown event: one row and one change; 200 and no change', async () => {
    const { wamid } = await sentCode('replay');
    const body = event('delivered', wamid);
    await post(body).expect(200);
    const first = await row(wamid);
    await post(body).expect(200);
    expect(await prisma.whatsAppEvent.count({ where: { wamid } })).toBe(1);
    expect((await row(wamid)).deliveryUpdatedAt).toEqual(first.deliveryUpdatedAt);

    // Older than 24 h (Meta retries for 36 h): recorded, nothing changes.
    const stale = await sentCode('stale');
    await post(event('read', stale.wamid, seconds(Date.now() - 25 * HOUR))).expect(200);
    expect((await row(stale.wamid)).deliveryStatus).toBe('SENT');
    expect(await prisma.whatsAppEvent.findFirstOrThrow({ where: { wamid: stale.wamid } })).toMatchObject({ outcome: 'STALE' });

    // Clock skew: a few minutes ahead is accepted; more is not.
    await post(event('delivered', stale.wamid, seconds(Date.now() + 10 * 60_000))).expect(200);
    expect((await row(stale.wamid)).deliveryStatus).toBe('SENT');
    await post(event('delivered', stale.wamid, seconds(Date.now() + 2 * 60_000))).expect(200);
    expect((await row(stale.wamid)).deliveryStatus).toBe('DELIVERED');

    // A message id no code knows: recorded, nothing else.
    const unknown = `wamid.dev-${randomUUID()}`;
    await post(event('delivered', unknown)).expect(200);
    expect(await prisma.whatsAppEvent.findFirstOrThrow({ where: { wamid: unknown } })).toMatchObject({ outcome: 'UNKNOWN' });
  });

  it('failed is final, delivered is final: a late delivered after failed keeps FAILED; a failed after delivered or read changes nothing', async () => {
    const { wamid } = await sentCode('final');
    await post(event('failed-not-on-whatsapp', wamid)).expect(200);
    await post(event('delivered', wamid)).expect(200);
    await post(event('read', wamid)).expect(200);
    expect(await row(wamid)).toMatchObject({ deliveryStatus: 'FAILED', deliveryError: 'NOT_ON_WHATSAPP' });

    const other = await sentCode('other');
    await post(event('read', other.wamid)).expect(200);
    await post(event('delivered', other.wamid)).expect(200); // late: read already implies it
    expect((await row(other.wamid)).deliveryStatus).toBe('READ');
    // Décidé par l’humain le 02/12: a code WhatsApp delivered is not « undelivered » later.
    await post(event('failed-other', other.wamid)).expect(200);
    expect(await row(other.wamid)).toMatchObject({ deliveryStatus: 'READ', deliveryError: null });
    expect(await prisma.whatsAppEvent.findFirstOrThrow({ where: { wamid: other.wamid, status: 'failed' } })).toMatchObject({ outcome: 'NOT_FORWARD' });

    const delivered = await sentCode('delivered-final');
    await post(event('delivered', delivered.wamid)).expect(200);
    await post(event('failed-not-on-whatsapp', delivered.wamid)).expect(200);
    expect(await row(delivered.wamid)).toMatchObject({ deliveryStatus: 'DELIVERED', deliveryError: null });
  });

  it('statuses received before the send stored the message id are applied once it is, forward only', async () => {
    const owner = await account('early');
    const wamid = `wamid.e2e-${randomUUID()}`;
    // One clock read: two calls could straddle a second and give both events the same timestamp.
    const now = seconds();
    await post(event('read', wamid, now - 1)).expect(200);
    await post(event('delivered', wamid, now - 2)).expect(200);
    expect(await prisma.whatsAppEvent.findMany({ where: { wamid }, select: { outcome: true } })).toEqual([{ outcome: 'UNKNOWN' }, { outcome: 'UNKNOWN' }]);

    sender.nextWamid = wamid;
    await http().post('/v1/phone-verifications').set('Cookie', owner.cookie).send({ phone: randomPhone() }).expect(201);
    expect(await row(wamid)).toMatchObject({ deliveryStatus: 'READ', deliveryError: null });
    const outcomes = await prisma.whatsAppEvent.findMany({ where: { wamid }, orderBy: { metaTimestamp: 'asc' }, select: { status: true, outcome: true } });
    expect(outcomes).toEqual([
      { status: 'delivered', outcome: 'APPLIED' },
      { status: 'read', outcome: 'APPLIED' },
    ]);

    // A failure that came first: the account may send again at once, as for a failure heard later.
    const failedFirst = await account('early-failed');
    const failedWamid = `wamid.e2e-${randomUUID()}`;
    await post(event('failed-other', failedWamid)).expect(200);
    sender.nextWamid = failedWamid;
    await http().post('/v1/phone-verifications').set('Cookie', failedFirst.cookie).send({ phone: randomPhone() }).expect(201);
    expect(await row(failedWamid)).toMatchObject({ deliveryStatus: 'FAILED', deliveryError: 'OTHER' });
  });

  it('only our phone number id’s statuses: a foreign number and a user message change nothing', async () => {
    const { wamid } = await sentCode('foreign');
    const optOuts = await prisma.whatsAppOptOut.count();
    const notifications = await prisma.notification.count();
    await post(event('foreign-phone-number', wamid)).expect(200);
    await post(event('user-message', wamid)).expect(200);
    expect((await row(wamid)).deliveryStatus).toBe('SENT');
    // Since story 11-02 an inbound message is read (its own replay row, status `inbound`): no status was recorded.
    expect(await prisma.whatsAppEvent.count({ where: { wamid, status: { not: 'inbound' } } })).toBe(0);
    // The user message is recorded once, as inbound, and changes no opt-out and no notification.
    expect(await prisma.whatsAppEvent.count({ where: { wamid, status: 'inbound' } })).toBe(1);
    expect(await prisma.whatsAppOptOut.count()).toBe(optOuts);
    expect(await prisma.notification.count()).toBe(notifications);
  });

  // The webhook owns its replay rows (review 11-02 round 1, P3): its own daily job purges them.
  it('the daily cleanup deletes replay rows older than 3 days, keeps the others', async () => {
    expect(app.get(SchedulerRegistry).getCronJob(META_WEBHOOK_CLEANUP_JOB)).toBeDefined();
    const now = Date.now();
    const old = `wamid.e2e-${randomUUID()}`;
    const recent = `wamid.e2e-${randomUUID()}`;
    const row = (wamid: string, ago: number) => ({
      wamid,
      status: 'delivered',
      metaTimestamp: new Date(now - ago),
      outcome: 'UNKNOWN',
      receivedAt: new Date(now - ago),
    });
    await prisma.whatsAppEvent.createMany({ data: [row(old, WHATSAPP_EVENTS_KEPT_MS + 60_000), row(recent, WHATSAPP_EVENTS_KEPT_MS - 60_000)] });
    try {
      // purge() runs over the whole test database: the assertions only read these two rows.
      await app.get(MetaWebhookCleanup).purge(new Date(now));
      const left = await prisma.whatsAppEvent.findMany({ where: { wamid: { in: [old, recent] } }, select: { wamid: true } });
      expect(left.map((r) => r.wamid)).toEqual([recent]);
    } finally {
      await prisma.whatsAppEvent.deleteMany({ where: { wamid: { in: [old, recent] } } });
    }
  });

  it('a batch: each status on its own, one malformed entry drops only itself', async () => {
    const a = await sentCode('batch-a');
    const b = await sentCode('batch-b');
    const body = JSON.stringify({
      object: 'whatsapp_business_account',
      entry: [
        {
          id: 'WABA',
          changes: [
            {
              field: 'messages',
              value: {
                messaging_product: 'whatsapp',
                metadata: { display_phone_number: '237600000001', phone_number_id: DEV_PHONE_NUMBER_ID },
                statuses: [
                  { id: a.wamid, status: 'delivered', timestamp: String(seconds()), recipient_id: '237600000021' },
                  { id: 'not-a-wamid', status: 'delivered', timestamp: 'yesterday' },
                  { id: b.wamid, status: 'read', timestamp: String(seconds()), recipient_id: '237600000021' },
                ],
              },
            },
          ],
        },
      ],
    });
    await post(body).expect(200);
    expect((await row(a.wamid)).deliveryStatus).toBe('DELIVERED');
    expect((await row(b.wamid)).deliveryStatus).toBe('READ');
  });

  it('oversize and invalid bodies: refused without a crash, nothing of the payload in the logs', async () => {
    const marker = `payload-marker-${randomUUID()}`;
    const huge = JSON.stringify({ object: 'whatsapp_business_account', entry: [], pad: marker.repeat(Math.ceil(300_000 / marker.length)) });
    const big = await post(huge).expect(413);
    expect(big.body.error.code).toBe('PAYLOAD_TOO_LARGE');

    const notJson = `{"object": "whatsapp_business_account", ${marker}`;
    expect((await post(notJson).expect(400)).body.error.code).toBe('WEBHOOK_BODY_INVALID');

    // Signed JSON of another shape: acknowledged (Meta would retry anything else), dropped.
    await post(JSON.stringify({ object: 'page', entry: [{ marker }] })).expect(200);
    await post(JSON.stringify({ object: 'whatsapp_business_account', entry: [{ changes: [{ field: 'messages', value: { marker } }] }] })).expect(200);

    // Compressed bodies are not inflated past the cap.
    await http().post('/webhooks/whatsapp').set('content-encoding', 'gzip').set('content-type', 'application/json').send('x').expect(415);

    // Still serving.
    await http().get('/v1/health').expect((res) => expect(res.status).toBeLessThan(500));
    expect(logs.join('\n')).not.toContain(marker);
    expect(logs.join('\n')).not.toContain('237600000021');
  });

  it('the throttler does not apply: a burst of signed events is served', async () => {
    const { wamid } = await sentCode('burst');
    const results = await Promise.all(
      Array.from({ length: 150 }, (_, i) => post(event('delivered', wamid, seconds() - i))),
    );
    expect(results.every((res) => res.status === 200)).toBe(true);
  });

  it('current is the caller’s: the send it names (or its latest) and its delivery status, never another account’s', async () => {
    const a = await sentCode('current-a');
    const b = await account('current-b');
    expect((await http().get('/v1/phone-verifications/current').set('Cookie', b.cookie).expect(404)).body.error.code).toBe('NO_CURRENT_CODE');
    // A's send named by B: not found, nothing of it shown.
    const foreign = await http().get('/v1/phone-verifications/current').query({ id: a.row.id }).set('Cookie', b.cookie).expect(404);
    expect(foreign.body.error.code).toBe('NO_CURRENT_CODE');
    await http().get('/v1/phone-verifications/current').query({ id: 'not-a-uuid' }).set('Cookie', a.owner.cookie).expect(400);
    await http().get('/v1/phone-verifications/current').expect(401);

    const before = await http().get('/v1/phone-verifications/current').query({ id: a.row.id }).set('Cookie', a.owner.cookie).expect(200);
    expect(before.body).toEqual({
      id: a.row.id,
      phoneMasked: expect.stringMatching(/^\+237 6•• •• •• \d\d$/),
      expiresAt: expect.any(String),
      resendAfter: expect.any(String),
      deliveryStatus: 'SENT',
      deliveryError: null,
    });

    await post(event('failed-not-on-whatsapp', a.wamid)).expect(200);
    const after = await http().get('/v1/phone-verifications/current').set('Cookie', a.owner.cookie).expect(200);
    expect(after.body).toMatchObject({ deliveryStatus: 'FAILED', deliveryError: 'NOT_ON_WHATSAPP' });

    // B sends a code of its own: still only its own.
    const phoneB = randomPhone();
    const sent = await http().post('/v1/phone-verifications').set('Cookie', b.cookie).send({ phone: phoneB }).expect(201);
    expect(sent.body.id).toEqual(expect.any(String));
    const mine = await http().get('/v1/phone-verifications/current').query({ id: sent.body.id }).set('Cookie', b.cookie).expect(200);
    expect(mine.body).toMatchObject({ id: sent.body.id, phoneMasked: `+237 6•• •• •• ${phoneB.slice(-2)}`, deliveryStatus: 'SENT' });
  });

  /** The account's latest code, its send pushed 2 min back (out of the 60 s wait, still in the hour). */
  async function latestAged(userId: string) {
    const latest = await prisma.phoneVerification.findFirstOrThrow({ where: { userId }, orderBy: { createdAt: 'desc' } });
    await prisma.phoneVerification.update({ where: { id: latest.id }, data: { createdAt: new Date(Date.now() - 2 * 60_000) } });
    return latest.providerMessageId!;
  }

  it('after WhatsApp reported the code undelivered: « Renvoyer » at once, not counted for the account, the callback open', async () => {
    const { owner, phone, wamid } = await sentCode('resend');
    // Within the 60 s wait: refused while the code may still arrive.
    await http().post('/v1/phone-verifications').set('Cookie', owner.cookie).send({ phone }).expect(429);
    await post(event('failed-other', wamid)).expect(200);
    const current = await http().get('/v1/phone-verifications/current').set('Cookie', owner.cookie).expect(200);
    expect(Date.parse(current.body.resendAfter)).toBeLessThanOrEqual(Date.now());
    await http().post('/v1/phone-verifications').set('Cookie', owner.cookie).send({ phone }).expect(201);
    // Undelivered codes are not counted for the account: 3 more than its 3 an hour fit...
    for (let i = 0; i < 3; i++) {
      await post(event('failed-other', await latestAged(owner.id))).expect(200);
      await http().post('/v1/phone-verifications').set('Cookie', owner.cookie).send({ phone }).expect(201);
    }
    // ...but the number's cap counts every code: a 6th to the same number is refused.
    await post(event('failed-other', await latestAged(owner.id))).expect(200);
    const capped = await http().post('/v1/phone-verifications').set('Cookie', owner.cookie).send({ phone }).expect(429);
    expect(capped.body.error.code).toBe('NUMBER_TOO_MANY_CODES');
    await http().post('/v1/phone-verifications/callback').set('Cookie', owner.cookie).send({ phone }).expect(200);
  });

  it('« pas de WhatsApp » heard from the webhook stays counted: no immediate resend, the hourly limit is hit', async () => {
    const { owner, phone, wamid } = await sentCode('abuse');
    await post(event('failed-not-on-whatsapp', wamid)).expect(200);
    const current = await http().get('/v1/phone-verifications/current').set('Cookie', owner.cookie).expect(200);
    expect(Date.parse(current.body.resendAfter)).toBeGreaterThan(Date.now());
    const soon = await http().post('/v1/phone-verifications').set('Cookie', owner.cookie).send({ phone }).expect(429);
    expect(soon.body.error.code).toBe('RESEND_TOO_SOON');
    for (let i = 0; i < 2; i++) {
      await latestAged(owner.id);
      await http().post('/v1/phone-verifications').set('Cookie', owner.cookie).send({ phone }).expect(201);
      await post(event('failed-not-on-whatsapp', (await prisma.phoneVerification.findFirstOrThrow({ where: { userId: owner.id }, orderBy: { createdAt: 'desc' } })).providerMessageId!)).expect(200);
    }
    await latestAged(owner.id);
    const limited = await http().post('/v1/phone-verifications').set('Cookie', owner.cookie).send({ phone }).expect(429);
    expect(limited.body.error.code).toBe('TOO_MANY_CODES');
  });
});

describe('WhatsApp webhook: refused requests are throttled per address, signed ones never', () => {
  it('past the failure limit: 429; a signed event still 200; the warning is logged once per window and at the limit', async () => {
    const logs: string[] = [];
    const app = await startApp({ WHATSAPP_APP_SECRET: APP_KEY, WHATSAPP_VERIFY_TOKEN: HANDSHAKE_WORD, WHATSAPP_WEBHOOK_FAILURE_LIMIT: '3' }, logs);
    try {
      const http = () => request(app.getHttpServer());
      const body = fixtureBody('delivered', `wamid.e2e-${randomUUID()}`, seconds());
      const forged = () => http().post('/webhooks/whatsapp').set('content-type', 'application/json').set('x-hub-signature-256', signMetaBody(body, 'forged')).send(body);
      for (let i = 0; i < 3; i++) await forged().expect(401);
      expect((await forged().expect(429)).body.error.code).toBe('RATE_LIMITED');
      await http().get('/webhooks/whatsapp').query({ 'hub.mode': 'subscribe', 'hub.verify_token': 'wrong', 'hub.challenge': '1' }).expect(429);
      await http().post('/webhooks/whatsapp').set('content-type', 'application/json').set('x-hub-signature-256', signMetaBody(body, APP_KEY)).send(body).expect(200);
      expect(logs.filter((line) => line.includes('WhatsApp webhook request refused'))).toHaveLength(2);
    } finally {
      await app.get(PrismaService).whatsAppEvent.deleteMany({ where: { wamid: { startsWith: 'wamid.e2e-' } } });
      await app.close();
    }
  });
});

describe('WhatsApp webhook off (no Cloud API sender, no app secret)', () => {
  it('POST and GET /webhooks/whatsapp answer 404', async () => {
    const app = await startApp({ WHATSAPP_APP_SECRET: '', WHATSAPP_VERIFY_TOKEN: '' }, []);
    try {
      const body = fixtureBody('delivered', `wamid.dev-${randomUUID()}`, seconds());
      await request(app.getHttpServer())
        .post('/webhooks/whatsapp')
        .set('content-type', 'application/json')
        .set('x-hub-signature-256', signMetaBody(body, APP_KEY))
        .send(body)
        .expect(404);
      await request(app.getHttpServer()).get('/webhooks/whatsapp').query({ 'hub.mode': 'subscribe' }).expect(404);
    } finally {
      await app.close();
    }
  });
});
