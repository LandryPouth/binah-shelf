import { createHmac, randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { AppLogger } from '../../src/common/logging/app-logger.js';
import { type MailMessage, MailSender } from '../../src/common/mail/mail-sender.js';
import { DevPhoneCodeSender } from '../../src/common/phone-messages/dev-phone-code-sender.js';
import { PhoneCodeSender } from '../../src/common/phone-messages/phone-code-sender.js';
import { fixtureBody } from '../../src/phone-verification/scripts/whatsapp-event.js';
import { DEV_PHONE_NUMBER_ID } from '../../src/phone-verification/whatsapp-webhook/config.js';
import { signMetaBody } from '../../src/phone-verification/whatsapp-webhook/signature.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';

const PREFIX = 'e2e-wa-hook-';
const PASS = 'lecture8';
const APP_KEY = 'test-only-whatsapp-app-secret';
const HANDSHAKE_WORD = 'test-only-whatsapp-verify-token';
const HOUR = 3600_000;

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
async function startApp(env: { WHATSAPP_APP_SECRET: string; WHATSAPP_VERIFY_TOKEN: string }, logs: string[]) {
  const saved = { secret: process.env.WHATSAPP_APP_SECRET, token: process.env.WHATSAPP_VERIFY_TOKEN };
  Object.assign(process.env, env);
  try {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PhoneCodeSender)
      .useValue(new DevPhoneCodeSender(process.env, () => {}))
      .overrideProvider(MailSender)
      .useValue(new SilentMail())
      .compile();
    const app = configureApp(moduleRef.createNestApplication());
    app.useLogger(new AppLogger((line) => logs.push(line), { format: 'json' }));
    await app.init();
    return app;
  } finally {
    process.env.WHATSAPP_APP_SECRET = saved.secret;
    process.env.WHATSAPP_VERIFY_TOKEN = saved.token;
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
  const http = () => request(app.getHttpServer());

  async function account(label: string) {
    const address = `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
    const res = await http().post('/v1/auth/register').send({ name: `${PREFIX}${label}`, email: address, password: PASS }).expect(201);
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
  }

  beforeAll(async () => {
    app = await startApp({ WHATSAPP_APP_SECRET: APP_KEY, WHATSAPP_VERIFY_TOKEN: HANDSHAKE_WORD }, logs);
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

  it('failed is final: a late delivered after failed keeps FAILED, with why', async () => {
    const { wamid } = await sentCode('final');
    await post(event('failed-not-on-whatsapp', wamid)).expect(200);
    await post(event('delivered', wamid)).expect(200);
    await post(event('read', wamid)).expect(200);
    expect(await row(wamid)).toMatchObject({ deliveryStatus: 'FAILED', deliveryError: 'NOT_ON_WHATSAPP' });

    const other = await sentCode('other');
    await post(event('read', other.wamid)).expect(200);
    await post(event('delivered', other.wamid)).expect(200); // late: read already implies it
    expect((await row(other.wamid)).deliveryStatus).toBe('READ');
    await post(event('failed-other', other.wamid)).expect(200);
    expect(await row(other.wamid)).toMatchObject({ deliveryStatus: 'FAILED', deliveryError: 'OTHER' });
  });

  it('only our phone number id’s statuses: a foreign number and a user message change nothing', async () => {
    const { wamid } = await sentCode('foreign');
    await post(event('foreign-phone-number', wamid)).expect(200);
    await post(event('user-message', wamid)).expect(200);
    expect((await row(wamid)).deliveryStatus).toBe('SENT');
    expect(await prisma.whatsAppEvent.count({ where: { wamid } })).toBe(0);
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

  it('current is the caller’s: its own latest code and delivery status, never another account’s', async () => {
    const a = await sentCode('current-a');
    const b = await account('current-b');
    expect((await http().get('/v1/phone-verifications/current').set('Cookie', b.cookie).expect(404)).body.error.code).toBe('NO_CURRENT_CODE');
    await http().get('/v1/phone-verifications/current').expect(401);

    const before = await http().get('/v1/phone-verifications/current').set('Cookie', a.owner.cookie).expect(200);
    expect(before.body).toEqual({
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
    await http().post('/v1/phone-verifications').set('Cookie', b.cookie).send({ phone: phoneB }).expect(201);
    const mine = await http().get('/v1/phone-verifications/current').set('Cookie', b.cookie).expect(200);
    expect(mine.body).toMatchObject({ phoneMasked: `+237 6•• •• •• ${phoneB.slice(-2)}`, deliveryStatus: 'SENT' });
  });

  it('after WhatsApp reported the code undelivered: « Renvoyer » at once is not counted, the callback is open', async () => {
    const { owner, phone, wamid } = await sentCode('resend');
    // Within the 60 s wait: refused while the code may still arrive.
    await http().post('/v1/phone-verifications').set('Cookie', owner.cookie).send({ phone }).expect(429);
    await post(event('failed-other', wamid)).expect(200);
    await http().post('/v1/phone-verifications').set('Cookie', owner.cookie).send({ phone }).expect(201);
    // The first code (undelivered) is not counted: two more still fit the 3 an hour.
    await post(event('failed-other', (await prisma.phoneVerification.findFirstOrThrow({ where: { userId: owner.id }, orderBy: { createdAt: 'desc' } })).providerMessageId!)).expect(200);
    await http().post('/v1/phone-verifications').set('Cookie', owner.cookie).send({ phone }).expect(201);
    await post(event('failed-not-on-whatsapp', (await prisma.phoneVerification.findFirstOrThrow({ where: { userId: owner.id }, orderBy: { createdAt: 'desc' } })).providerMessageId!)).expect(200);
    await http().post('/v1/phone-verifications/callback').set('Cookie', owner.cookie).send({ phone }).expect(200);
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
