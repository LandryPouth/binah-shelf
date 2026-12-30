import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { DevWhatsAppMessageSender } from '../src/common/phone-messages/dev-whatsapp-message-sender.js';
import { type SentMessage, type WhatsAppLanguage, WhatsAppMessageSender, type WhatsAppMessageTemplate } from '../src/common/phone-messages/whatsapp-message-sender.js';
import { OrderPayments } from '../src/orders/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cartWorld } from './fixtures/cart-world.js';
import { eventually } from './fixtures/request-world.js';

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'order-tracking-e2e-';

type Sent = { phone: string; template: WhatsAppMessageTemplate; language: WhatsAppLanguage; params: readonly string[] };

/** The dev sender, each send recorded; or a provider that throws. */
class RecordingSender extends WhatsAppMessageSender {
  sent: Sent[] = [];
  failing = false;
  private readonly dev = new DevWhatsAppMessageSender({ NODE_ENV: 'test' }, () => {});

  async send(phone: string, template: WhatsAppMessageTemplate, language: WhatsAppLanguage, params: readonly string[]): Promise<SentMessage> {
    if (this.failing) throw new Error('provider down');
    this.sent.push({ phone, template, language, params });
    return this.dev.send(phone, template, language, params);
  }

  sendText(phone: string, text: string, language: WhatsAppLanguage): Promise<SentMessage> {
    return this.dev.sendText(phone, text, language);
  }
}

/**
 * Story 09-02, « Suivi de commande »: both pages read the order's timeline, and each step reaches
 * the reader on WhatsApp through epic 11's outbox, only when « Suivi de commande sur WhatsApp » is
 * on. A message never carries the handover code; a provider failure never stops the order.
 */
describe('order tracking (story 09-02): the timeline and the WhatsApp step messages', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let payments: OrderPayments;
  const sender = new RecordingSender();
  const world = cartWorld(PREFIX, () => app, () => prisma);
  const { http } = world;
  const orderIds: string[] = [];
  const userIds: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(WhatsAppMessageSender).useValue(sender).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    payments = app.get(OrderPayments);
  });

  beforeEach(() => {
    sender.sent = [];
    sender.failing = false;
  });

  afterAll(async () => {
    await prisma.auditEntry.deleteMany({ where: { subjectType: 'Order', subjectId: { in: orderIds } } });
    await prisma.phoneVerification.deleteMany({ where: { userId: { in: userIds } } });
    await world.cleanUp();
    await app.close();
  });

  async function sellerShop(label: string, name: string) {
    const owner = await world.reader(`owner-${label}`);
    await prisma.user.update({ where: { id: owner.id }, data: { role: 'SELLER', emailVerifiedAt: new Date() } });
    const shop = await world.shop(name);
    await prisma.store.update({ where: { id: shop.id }, data: { ownerId: owner.id, reviewedAt: new Date(), reviewedById: owner.id } });
    return { owner, shop };
  }

  /**
   * A reader with a verified number they said yes for (11-03), in `locale`, « Suivi de commande sur
   * WhatsApp » set to `tracking`.
   */
  async function trackedReader(label: string, phone: string, { locale = 'fr', tracking = true }: { locale?: 'fr' | 'en'; tracking?: boolean } = {}) {
    const reader = await world.reader(label);
    userIds.push(reader.id);
    const at = new Date();
    await prisma.user.update({ where: { id: reader.id }, data: { locale } });
    await prisma.phoneVerification.create({ data: { userId: reader.id, phoneE164: phone, codeHash: 'a'.repeat(64), createdAt: at, expiresAt: at, consumedAt: at, verifiedAt: at } });
    await prisma.notificationConsent.create({ data: { userId: reader.id, phoneE164: phone, consentedAt: at } });
    await prisma.notificationPreference.create({ data: { userId: reader.id, kind: 'ORDER_TRACKING', enabled: tracking } });
    return reader;
  }

  /** A paid order of one copy at `storeId`, by `reader`. */
  async function paidOrder(storeId: string, reader: { cookie: string }) {
    const copy = await world.copy(storeId, 2, 4500);
    await http().put(`/v1/cart/items/${copy.id}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    const ref = (await world.orderPickup(reader.cookie).expect(201)).body.ref as string;
    const { id } = await prisma.order.findUniqueOrThrow({ where: { ref }, select: { id: true } });
    orderIds.push(id);
    expect((await payments.markPaid(id)).ok).toBe(true);
    return { ref, id };
  }

  const readerOrder = (cookie: string, ref: string) => http().get(`/v1/orders/${ref}`).set('Cookie', cookie).expect(200);
  const parcel = (cookie: string, ref: string) => http().get(`/v1/seller/orders/${ref}`).set('Cookie', cookie).expect(200);
  const accept = (cookie: string, ref: string) => http().post(`/v1/seller/orders/${ref}/accept`).set('Cookie', cookie).send().expect(200);
  async function markReady(cookie: string, ref: string) {
    const items = (await parcel(cookie, ref)).body.items as Array<{ id: string }>;
    for (const item of items) await http().put(`/v1/seller/orders/${ref}/items/${item.id}/picked`).set('Cookie', cookie).send({ picked: true }).expect(200);
    return http().post(`/v1/seller/orders/${ref}/ready`).set('Cookie', cookie).send().expect(200);
  }
  const rows = (orderId: string) =>
    prisma.notification.findMany({ where: { refType: 'Order', refId: orderId }, orderBy: { createdAt: 'asc' }, select: { kind: true, status: true, skipReason: true, userId: true } });
  const settled = (orderId: string, count: number) =>
    eventually(
      () => rows(orderId),
      (found) => found.length === count && found.every((row) => row.status !== 'QUEUED' && row.status !== 'SENDING'),
    );
  /** The messages about this order only: a send is never awaited by the API, so another order's may still arrive. */
  const sentAbout = (ref: string) => sender.sent.filter((message) => message.params.includes(ref));
  const states = (timeline: { steps: Array<{ key: string; state: string; at: string | null }> }) => timeline.steps.map((step) => [step.key, step.state, step.at !== null]);

  it('an accepted then ready order: both pages read « Payée · Acceptée · Prête » with their moments, « Remise » upcoming', async () => {
    const { owner, shop } = await sellerShop('timeline', 'Page 237');
    const reader = await trackedReader('timeline', '+237677220901');
    const order = await paidOrder(shop.id, reader);

    expect(states((await readerOrder(reader.cookie, order.ref)).body.timeline)).toEqual([
      ['PAID', 'current', true],
      ['ACCEPTED', 'upcoming', false],
      ['READY_FOR_HANDOVER', 'upcoming', false],
      ['HANDED_OVER', 'upcoming', false],
    ]);
    await accept(owner.cookie, order.ref);
    await markReady(owner.cookie, order.ref);
    // Both sends over before the next test: the API never awaits them.
    expect((await settled(order.id, 2)).map((row) => row.status)).toEqual(['SENT', 'SENT']);

    const expected = [
      ['PAID', 'done', true],
      ['ACCEPTED', 'done', true],
      ['READY_FOR_HANDOVER', 'current', true],
      ['HANDED_OVER', 'upcoming', false],
    ];
    const mine = (await readerOrder(reader.cookie, order.ref)).body;
    const theirs = (await parcel(owner.cookie, order.ref)).body;
    expect(states(mine.timeline)).toEqual(expected);
    expect(mine.timeline.end).toBeNull();
    // The same timeline, to the millisecond, on the shop's parcel page.
    expect(theirs.timeline).toEqual(mine.timeline);
    const db = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, select: { paidAt: true, acceptedAt: true, readyAt: true } });
    expect(mine.timeline.steps.slice(0, 3).map((step: { at: string }) => step.at)).toEqual([db.paidAt, db.acceptedAt, db.readyAt].map((at) => at!.toISOString()));
  });

  it('tracking on and a verified number: each step is SENT once, in the reader’s language, never with the code', async () => {
    const { owner, shop } = await sellerShop('sent', 'Page 237');
    const reader = await trackedReader('sent', '+237677220902', { locale: 'en' });
    const order = await paidOrder(shop.id, reader);

    await accept(owner.cookie, order.ref);
    // A repeated « Accepter » sends nothing more.
    await accept(owner.cookie, order.ref);
    await markReady(owner.cookie, order.ref);
    const code = (await readerOrder(reader.cookie, order.ref)).body.handoverCode as string;
    expect(code).toMatch(/^\d{4}$/);
    expect((await settled(order.id, 2)).map(({ kind, status, skipReason, userId }) => ({ kind, status, skipReason, userId }))).toEqual([
      { kind: 'ORDER_ACCEPTED', status: 'SENT', skipReason: null, userId: reader.id },
      { kind: 'ORDER_READY', status: 'SENT', skipReason: null, userId: reader.id },
    ]);

    await http().post(`/v1/seller/orders/${order.ref}/handover`).set('Cookie', owner.cookie).send({ code }).expect(200);
    expect((await settled(order.id, 3)).map((row) => [row.kind, row.status])).toEqual([
      ['ORDER_ACCEPTED', 'SENT'],
      ['ORDER_READY', 'SENT'],
      ['ORDER_HANDED_OVER', 'SENT'],
    ]);

    const link = expect.stringMatching(new RegExp(`/en/orders/${order.ref}$`));
    expect(sentAbout(order.ref)).toEqual([
      { phone: '+237677220902', template: 'order_accepted', language: 'en', params: ['Page 237', order.ref, link] },
      { phone: '+237677220902', template: 'order_ready', language: 'en', params: ['Page 237', order.ref, 'ready for pickup', link] },
      { phone: '+237677220902', template: 'order_handed_over', language: 'en', params: ['Page 237', order.ref, link] },
    ]);
    // Never the code, in any parameter (the ref's own digits and the link's are not it).
    const own = new RegExp(`(^|[^0-9])${code}([^0-9]|$)`);
    for (const message of sentAbout(order.ref)) for (const param of message.params) expect(param.replace(order.ref, '')).not.toMatch(own);
  });

  it('a delivery order is « prête à être livrée » in French', async () => {
    const { owner, shop } = await sellerShop('delivery', 'Page 237');
    const reader = await trackedReader('delivery', '+237677220903');
    const order = await paidOrder(shop.id, reader);
    // The checkout's delivery path is 07-08's; the mode (with the address its snapshot needs) is what the message reads.
    await prisma.order.update({ where: { id: order.id }, data: { mode: 'SELLER_DELIVERY', zoneLabel: 'Bastos', district: 'Bastos', addressLine: 'Rue 1.839' } });
    await accept(owner.cookie, order.ref);
    await markReady(owner.cookie, order.ref);
    await settled(order.id, 2);
    expect(sentAbout(order.ref).find((message) => message.template === 'order_ready')).toMatchObject({ language: 'fr', params: ['Page 237', order.ref, 'prête à être livrée', expect.stringMatching(new RegExp(`/fr/orders/${order.ref}$`))] });
  });

  it('tracking off: the step still moves, its row is SKIPPED with KIND_OFF and nothing is sent', async () => {
    const { owner, shop } = await sellerShop('off', 'Page 237');
    const reader = await trackedReader('off', '+237677220904', { tracking: false });
    const order = await paidOrder(shop.id, reader);
    await accept(owner.cookie, order.ref);
    await markReady(owner.cookie, order.ref);
    expect((await settled(order.id, 2)).map((row) => [row.kind, row.status, row.skipReason])).toEqual([
      ['ORDER_ACCEPTED', 'SKIPPED', 'KIND_OFF'],
      ['ORDER_READY', 'SKIPPED', 'KIND_OFF'],
    ]);
    expect(sentAbout(order.ref)).toEqual([]);
    expect((await readerOrder(reader.cookie, order.ref)).body.status).toBe('READY_FOR_HANDOVER');
  });

  it('a provider failure: the transition still succeeds, the row is FAILED · PROVIDER_ERROR', async () => {
    const { owner, shop } = await sellerShop('fails', 'Page 237');
    const reader = await trackedReader('fails', '+237677220905');
    const order = await paidOrder(shop.id, reader);
    await accept(owner.cookie, order.ref);
    await settled(order.id, 1);
    sender.failing = true;
    const ready = (await markReady(owner.cookie, order.ref)).body;
    expect(ready.status).toBe('READY_FOR_HANDOVER');
    const found = await eventually(
      () => rows(order.id),
      (all) => all.some((row) => row.kind === 'ORDER_READY' && row.status === 'FAILED'),
    );
    expect(found.find((row) => row.kind === 'ORDER_READY')).toMatchObject({ status: 'FAILED', skipReason: 'PROVIDER_ERROR' });
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id }, select: { status: true, readyAt: true } })).readyAt).not.toBeNull();
  });

  it.each(['cancelled', 'expired'] as const)('a %s order shows its end and no step', async (how) => {
    const shop = await world.shop(`Page 237 ${how}`);
    const reader = await world.reader(`ended-${how}`);
    const copy = await world.copy(shop.id, 2, 4500);
    await http().put(`/v1/cart/items/${copy.id}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    const ref = (await world.orderPickup(reader.cookie).expect(201)).body.ref as string;
    if (how === 'cancelled') await http().post(`/v1/orders/${ref}/cancel`).set('Cookie', reader.cookie).send().expect(200);
    // The hold over: the read expires it (07-05).
    else await prisma.order.update({ where: { ref }, data: { holdExpiresAt: new Date(Date.now() - 60_000) } });
    const { timeline, status } = (await readerOrder(reader.cookie, ref)).body;
    const ended = how === 'cancelled' ? 'CANCELLED' : 'PAYMENT_EXPIRED';
    expect(status).toBe(ended);
    expect(timeline).toEqual({ steps: [], end: { status: ended, at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/) } });
  });
});
