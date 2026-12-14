import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { OrderPayments } from '../src/orders/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cartWorld, READER_PASS } from './fixtures/cart-world.js';

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'order-handover-e2e-';

/**
 * Story 09-01, « Remise par code »: the reader sees a 4-digit code once the parcel is ready, the
 * shop types it to hand the books over. The seller never sees the code: no seller route carries it.
 */
describe('/v1/seller/orders/{ref}/handover (story 09-01): the handover code', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let payments: OrderPayments;
  const world = cartWorld(PREFIX, () => app, () => prisma);
  const { http } = world;
  const deletedIds: string[] = [];
  const orderIds: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    payments = app.get(OrderPayments);
  });

  afterAll(async () => {
    await prisma.auditEntry.deleteMany({ where: { subjectType: 'Order', subjectId: { in: orderIds } } });
    await world.cleanUp(deletedIds);
    await app.close();
  });

  /** An approved shop owned by a new seller, signed in. */
  async function sellerShop(label: string, name: string) {
    const owner = await world.reader(`owner-${label}`);
    await prisma.user.update({ where: { id: owner.id }, data: { role: 'SELLER', emailVerifiedAt: new Date() } });
    const shop = await world.shop(name);
    await prisma.store.update({ where: { id: shop.id }, data: { ownerId: owner.id, reviewedAt: new Date(), reviewedById: owner.id } });
    return { owner, shop };
  }

  /** A paid order at `storeId` of one copy, by a new reader. */
  async function paidOrderAt(storeId: string, label: string) {
    const reader = await world.reader(label);
    const copy = await world.copy(storeId, 2, 4500);
    await http().put(`/v1/cart/items/${copy.id}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    const ref = (await world.orderPickup(reader.cookie).expect(201)).body.ref as string;
    const { id } = await prisma.order.findUniqueOrThrow({ where: { ref }, select: { id: true } });
    orderIds.push(id);
    expect((await payments.markPaid(id)).ok).toBe(true);
    return { ref, id, reader };
  }

  const readerOrder = (cookie: string, ref: string) => http().get(`/v1/orders/${ref}`).set('Cookie', cookie);
  const parcel = (cookie: string, ref: string) => http().get(`/v1/seller/orders/${ref}`).set('Cookie', cookie);
  const accept = (cookie: string, ref: string) => http().post(`/v1/seller/orders/${ref}/accept`).set('Cookie', cookie).send().expect(200);
  const handOver = (cookie: string, ref: string, code: unknown) => http().post(`/v1/seller/orders/${ref}/handover`).set('Cookie', cookie).send({ code });

  /** Accepted, every book ticked, « Colis prêt »: READY_FOR_HANDOVER. */
  async function makeReady(cookie: string, ref: string) {
    await accept(cookie, ref);
    const items = (await parcel(cookie, ref).expect(200)).body.items as Array<{ id: string }>;
    for (const item of items) await http().put(`/v1/seller/orders/${ref}/items/${item.id}/picked`).set('Cookie', cookie).send({ picked: true }).expect(200);
    await http().post(`/v1/seller/orders/${ref}/ready`).set('Cookie', cookie).send().expect(200);
  }

  /** A ready order at a new shop, and the code its reader reads. */
  async function readyOrder(label: string) {
    const { owner, shop } = await sellerShop(label, `Page 237 ${label}`);
    const order = await paidOrderAt(shop.id, `${label}-reader`);
    await makeReady(owner.cookie, order.ref);
    const code = (await readerOrder(order.reader.cookie, order.ref).expect(200)).body.handoverCode as string;
    expect(code).toMatch(/^\d{4}$/);
    return { owner, shop, order, code };
  }

  const wrongOf = (code: string, step = 1) => String((Number(code) + step) % 10_000).padStart(4, '0');
  const statusOf = async (id: string) => (await prisma.order.findUniqueOrThrow({ where: { id }, select: { status: true } })).status;
  const attempts = (orderId: string) => prisma.handoverCodeAttempt.findMany({ where: { orderId }, select: { ok: true, actorId: true }, orderBy: { createdAt: 'asc' } });
  const journal = (orderId: string) => prisma.auditEntry.findMany({ where: { subjectType: 'Order', subjectId: orderId, action: 'ORDER_HANDED_OVER' }, select: { actorId: true, before: true, after: true } });
  /**
   * True when `body` carries the code: a `handoverCode` key with a value, or a text holding the code as
   * its own digits. An order's ref (`BNH-…`) and ISO times are left out: their digits are not the code,
   * and matching them made the check fail about once in a thousand runs (review round 2). Numbers
   * (prices, counts) are left out for the same reason; the code is only ever a 4-character text.
   */
  function holdsCode(body: unknown, code: string): boolean {
    const own = new RegExp(`(^|[^0-9])${code}([^0-9]|$)`);
    const walk = (value: unknown, key?: string): boolean => {
      if (key === 'handoverCode' && value !== null && value !== undefined) return true;
      if (typeof value === 'string') return !/^BNH-/.test(value) && !/^\d{4}-\d{2}-\d{2}T/.test(value) && own.test(value);
      if (Array.isArray(value)) return value.some((item) => walk(item));
      if (value && typeof value === 'object') return Object.entries(value).some(([k, v]) => walk(v, k));
      return false;
    };
    return walk(body);
  }

  it('only the order’s reader sees the code, and only while it is ready: never before, never after, never on a seller route', async () => {
    const { owner, shop } = await sellerShop('sees', 'Page 237');
    const order = await paidOrderAt(shop.id, 'sees-reader');

    // Paid, then accepted: no code yet.
    expect((await readerOrder(order.reader.cookie, order.ref).expect(200)).body.handoverCode).toBeNull();
    await accept(owner.cookie, order.ref);
    expect((await readerOrder(order.reader.cookie, order.ref).expect(200)).body.handoverCode).toBeNull();

    await makeReady(owner.cookie, order.ref);
    const mine = (await readerOrder(order.reader.cookie, order.ref).expect(200)).body;
    expect(mine).toMatchObject({ status: 'READY_FOR_HANDOVER', handoverCode: expect.stringMatching(/^\d{4}$/), handedOverAt: null });
    const code = mine.handoverCode as string;
    // The same code on every read: derived, not drawn again.
    expect((await readerOrder(order.reader.cookie, order.ref).expect(200)).body.handoverCode).toBe(code);
    // Never stored: no column of the order holds it.
    expect(JSON.stringify(await prisma.order.findUniqueOrThrow({ where: { id: order.id } }))).not.toContain(`"${code}"`);

    // The shop's routes never carry it: the parcel, the list, the count.
    for (const res of [
      await parcel(owner.cookie, order.ref).expect(200),
      await http().get('/v1/seller/orders').set('Cookie', owner.cookie).expect(200),
      await http().get('/v1/seller/orders/count').set('Cookie', owner.cookie).expect(200),
    ]) {
      expect(JSON.stringify(res.body)).not.toContain('handoverCode');
      expect(holdsCode(res.body, code)).toBe(false);
    }
    // Another reader: « introuvable », no code.
    const stranger = await world.reader('sees-stranger');
    expect(JSON.stringify((await readerOrder(stranger.cookie, order.ref).expect(404)).body)).not.toContain('handoverCode');
    // The shop's owner reading it as a reader: not their order.
    await readerOrder(owner.cookie, order.ref).expect(404);

    // After the handover: no code any more, the time instead.
    await handOver(owner.cookie, order.ref, code).expect(200);
    const after = (await readerOrder(order.reader.cookie, order.ref).expect(200)).body;
    expect(after).toMatchObject({ status: 'HANDED_OVER', handoverCode: null, handedOverAt: expect.any(String) });
  });

  it('the right code: HANDED_OVER with its time and author, one ok attempt, one journal line, the history; both pages read it', async () => {
    const { owner, order, code } = await readyOrder('right');
    const res = await handOver(owner.cookie, order.ref, code).expect(200);
    expect(res.body).toMatchObject({ ref: order.ref, status: 'HANDED_OVER', handedOverAt: expect.any(String) });
    expect(JSON.stringify(res.body)).not.toContain('handoverCode');

    const row = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, select: { status: true, handedOverAt: true, handedOverBy: true } });
    expect(row).toMatchObject({ status: 'HANDED_OVER', handedOverBy: owner.id });
    expect(row.handedOverAt?.toISOString()).toBe(res.body.handedOverAt);
    expect(await attempts(order.id)).toEqual([{ ok: true, actorId: owner.id }]);
    const lines = await journal(order.id);
    expect(lines).toEqual([{ actorId: owner.id, before: { status: 'READY_FOR_HANDOVER' }, after: { status: 'HANDED_OVER', handedOverAt: res.body.handedOverAt, orderRef: order.ref } }]);
    // The journal never holds the code.
    expect(holdsCode(lines, code)).toBe(false);
    expect(await prisma.orderStatusHistory.findMany({ where: { orderId: order.id, to: 'HANDED_OVER' }, select: { from: true, actorId: true } })).toEqual([{ from: 'READY_FOR_HANDOVER', actorId: owner.id }]);

    // The reader's page and the shop's parcel read « Remise » with the same time; « Remis » lists it.
    expect((await readerOrder(order.reader.cookie, order.ref).expect(200)).body).toMatchObject({ status: 'HANDED_OVER', handedOverAt: res.body.handedOverAt });
    expect((await parcel(owner.cookie, order.ref).expect(200)).body).toMatchObject({ status: 'HANDED_OVER', handedOverAt: res.body.handedOverAt });
    const list = (await http().get('/v1/seller/orders').set('Cookie', owner.cookie).expect(200)).body;
    expect(list.handedOver.map((r: { ref: string }) => r.ref)).toEqual([order.ref]);
    expect(list.handedOver[0]).toMatchObject({ status: 'HANDED_OVER', handedOverAt: res.body.handedOverAt });
    expect(list.toHandOver).toEqual([]);
    expect(list.counts).toMatchObject({ toHandOver: 0, handedOver: 1 });
    // « Mes commandes »: « Reçues » holds it.
    const received = (await http().get('/v1/orders?status=received').set('Cookie', order.reader.cookie).expect(200)).body;
    expect(received.items.map((r: { ref: string }) => r.ref)).toEqual([order.ref]);
  });

  it('a wrong code: 422 with the tries left, the order unchanged; the 5th wrong locks, the 6th (even right) is 429 until the oldest is 15 min old', async () => {
    const { owner, order, code } = await readyOrder('wrong');
    // A ready order sits in « À remettre » until then.
    expect((await http().get('/v1/seller/orders').set('Cookie', owner.cookie).expect(200)).body.toHandOver.map((r: { ref: string }) => r.ref)).toEqual([order.ref]);

    for (const left of [4, 3, 2, 1]) {
      const res = await handOver(owner.cookie, order.ref, wrongOf(code, 5 - left)).expect(422);
      expect(res.body.error).toMatchObject({ code: 'HANDOVER_CODE_WRONG', details: { triesLeft: left } });
      expect(holdsCode(res.body, code)).toBe(false);
    }
    expect(await statusOf(order.id)).toBe('READY_FOR_HANDOVER');
    const fifth = await handOver(owner.cookie, order.ref, wrongOf(code, 5)).expect(429);
    expect(fifth.body.error).toMatchObject({ code: 'HANDOVER_CODE_LOCKED', details: { until: expect.any(String) } });
    const first = await prisma.handoverCodeAttempt.findFirstOrThrow({ where: { orderId: order.id }, orderBy: { createdAt: 'asc' }, select: { createdAt: true } });
    expect(fifth.body.error.details.until).toBe(new Date(first.createdAt.getTime() + 15 * 60_000).toISOString());

    // Locked: even the right code is refused, and not counted.
    const sixth = await handOver(owner.cookie, order.ref, code).expect(429);
    expect(sixth.body.error.code).toBe('HANDOVER_CODE_LOCKED');
    expect(await statusOf(order.id)).toBe('READY_FOR_HANDOVER');
    expect((await attempts(order.id)).map((a) => a.ok)).toEqual([false, false, false, false, false]);
    expect(await journal(order.id)).toEqual([]);

    // 15 minutes after the OLDEST wrong code (the four others still inside the window): one try is free
    // again, so the right code hands over. A lock held until the newest wrong code is 15 min old would
    // still answer 429 here (review round 2).
    await prisma.handoverCodeAttempt.updateMany({ where: { orderId: order.id, createdAt: first.createdAt }, data: { createdAt: new Date(Date.now() - 15 * 60_000 - 1000) } });
    await handOver(owner.cookie, order.ref, code).expect(200);
    expect(await statusOf(order.id)).toBe('HANDED_OVER');
    expect((await attempts(order.id)).map((a) => a.ok)).toEqual([false, false, false, false, false, true]);
  });

  it('a wrong code after the oldest left the window: locked again until the next oldest is 15 min old', async () => {
    const { owner, order, code } = await readyOrder('window');
    for (let step = 1; step <= 5; step += 1) await handOver(owner.cookie, order.ref, wrongOf(code, step));
    const rows = await prisma.handoverCodeAttempt.findMany({ where: { orderId: order.id }, orderBy: { createdAt: 'asc' }, select: { id: true, createdAt: true } });
    expect(rows).toHaveLength(5);
    await prisma.handoverCodeAttempt.update({ where: { id: rows[0]!.id }, data: { createdAt: new Date(Date.now() - 15 * 60_000 - 1000) } });
    // One free try, spent on a wrong code: locked again, until the second-oldest is 15 min old.
    const again = await handOver(owner.cookie, order.ref, wrongOf(code, 6)).expect(429);
    expect(again.body.error).toMatchObject({ code: 'HANDOVER_CODE_LOCKED', details: { until: new Date(rows[1]!.createdAt.getTime() + 15 * 60_000).toISOString() } });
    expect(await statusOf(order.id)).toBe('READY_FOR_HANDOVER');
  });

  it('wrong codes sent all at once never get past five tries: the rest are 429 and not counted', async () => {
    const { owner, order, code } = await readyOrder('burst');
    const answers = await Promise.all(Array.from({ length: 8 }, (_, i) => handOver(owner.cookie, order.ref, wrongOf(code, i + 1))));
    const statuses = answers.map((res) => res.status).sort();
    expect(statuses.filter((status) => status === 422)).toHaveLength(4);
    expect(statuses.filter((status) => status === 429)).toHaveLength(4);
    expect(await attempts(order.id)).toHaveLength(5);
    expect(await statusOf(order.id)).toBe('READY_FOR_HANDOVER');
  });

  it('another shop, a reader, signed out, an order not ready, a malformed code, a shop no longer approved: refused, nothing changes', async () => {
    const a = await sellerShop('access', 'Page 237 bis');
    const b = await sellerShop('access-other', 'Terre des Livres');
    const order = await paidOrderAt(a.shop.id, 'access-reader');

    // Paid, then accepted: not ready.
    expect((await handOver(a.owner.cookie, order.ref, '1234').expect(409)).body.error.code).toBe('ORDER_NOT_READY');
    await accept(a.owner.cookie, order.ref);
    expect((await handOver(a.owner.cookie, order.ref, '1234').expect(409)).body.error.code).toBe('ORDER_NOT_READY');
    await makeReady(a.owner.cookie, order.ref);
    const code = (await readerOrder(order.reader.cookie, order.ref).expect(200)).body.handoverCode as string;

    // Another shop, even with the right code: « introuvable ».
    expect((await handOver(b.owner.cookie, order.ref, code).expect(404)).body.error.code).toBe('ORDER_NOT_FOUND');
    // The buyer is a reader, not a seller; signed out is 401.
    expect((await handOver(order.reader.cookie, order.ref, code).expect(403)).body.error.code).toBe('FORBIDDEN');
    await http().post(`/v1/seller/orders/${order.ref}/handover`).send({ code }).expect(401);
    // Not four digits: refused at the door, never counted as a try.
    for (const bad of ['123', '12345', '12a4', 1234, null, ' 1234']) {
      expect((await handOver(a.owner.cookie, order.ref, bad).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    }
    await http().post(`/v1/seller/orders/${order.ref}/handover`).set('Cookie', a.owner.cookie).send({}).expect(400);
    // Unknown and malformed refs: « introuvable ».
    expect((await handOver(a.owner.cookie, 'BNH-0101-9999', code).expect(404)).body.error.code).toBe('ORDER_NOT_FOUND');
    await handOver(a.owner.cookie, 'nope', code).expect(404);

    // The shop no longer approved (suspended by the platform): SHOP_NOT_APPROVED, even with the right code.
    await prisma.store.update({ where: { id: a.shop.id }, data: { status: 'CHANGES_REQUESTED' } });
    expect((await handOver(a.owner.cookie, order.ref, code).expect(403)).body.error.code).toBe('SHOP_NOT_APPROVED');
    await prisma.store.update({ where: { id: a.shop.id }, data: { status: 'APPROVED' } });

    expect(await statusOf(order.id)).toBe('READY_FOR_HANDOVER');
    expect(await attempts(order.id)).toEqual([]);
    expect(await journal(order.id)).toEqual([]);
  });

  it('the right code twice at once (double tap): one transition, one journal line, both answers handed over; then a wrong code is ORDER_ALREADY_HANDED_OVER', async () => {
    const { owner, order, code } = await readyOrder('twice');
    const [first, second] = await Promise.all([handOver(owner.cookie, order.ref, code), handOver(owner.cookie, order.ref, code)]);
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(first.body.status).toBe('HANDED_OVER');
    expect(second.body.status).toBe('HANDED_OVER');
    expect(second.body.handedOverAt).toBe(first.body.handedOverAt);
    expect(await prisma.orderStatusHistory.count({ where: { orderId: order.id, to: 'HANDED_OVER' } })).toBe(1);
    expect(await journal(order.id)).toHaveLength(1);
    expect((await attempts(order.id)).filter((a) => a.ok)).toHaveLength(1);

    // Once handed over: the same code again is 200, another is a conflict; neither counts.
    expect((await handOver(owner.cookie, order.ref, code).expect(200)).body.handedOverAt).toBe(first.body.handedOverAt);
    expect((await handOver(owner.cookie, order.ref, wrongOf(code)).expect(409)).body.error.code).toBe('ORDER_ALREADY_HANDED_OVER');
    expect(await attempts(order.id)).toHaveLength(1);
    expect(await journal(order.id)).toHaveLength(1);
  });

  it('a delivery order is handed over the same way', async () => {
    const { owner, shop } = await sellerShop('delivery', 'Librairie du Carrefour');
    const order = await paidOrderAt(shop.id, 'delivery-reader');
    await prisma.order.update({
      where: { id: order.id },
      data: { mode: 'SELLER_DELIVERY', zoneLabel: 'Bastos', delayLabel: 'Demain', district: 'Bastos', addressLine: 'Rue 1.234', pickupAddress: null, pickupSlot: null },
    });
    await makeReady(owner.cookie, order.ref);
    const mine = (await readerOrder(order.reader.cookie, order.ref).expect(200)).body;
    expect(mine).toMatchObject({ mode: 'SELLER_DELIVERY', status: 'READY_FOR_HANDOVER', handoverCode: expect.stringMatching(/^\d{4}$/) });
    await handOver(owner.cookie, order.ref, mine.handoverCode).expect(200);
    expect((await readerOrder(order.reader.cookie, order.ref).expect(200)).body).toMatchObject({ mode: 'SELLER_DELIVERY', status: 'HANDED_OVER' });
  });

  it('a code with a leading zero is shown and accepted with its zero', async () => {
    const { owner, order } = await readyOrder('zero');
    // Raise the generation until this order's code starts with 0 (the reader reads the same code the route checks).
    let code = '';
    for (let generation = 2; generation < 400 && !code.startsWith('0'); generation++) {
      await prisma.order.update({ where: { id: order.id }, data: { handoverCodeGeneration: generation } });
      code = (await readerOrder(order.reader.cookie, order.ref).expect(200)).body.handoverCode as string;
    }
    expect(code).toMatch(/^0\d{3}$/);
    // Without its zero it is not four digits; with it, it hands over.
    await handOver(owner.cookie, order.ref, code.slice(1)).expect(400);
    await handOver(owner.cookie, order.ref, code).expect(200);
  });

  it('the reader’s account deleted before the handover: the code still hands the books over', async () => {
    const { owner, order, code } = await readyOrder('anonymised');
    await http().delete('/v1/me').set('Cookie', order.reader.cookie).send({ confirmation: 'SUPPRIMER', current: READER_PASS }).expect(204);
    deletedIds.push(order.reader.id);
    await handOver(owner.cookie, order.ref, code).expect(200);
    expect(await statusOf(order.id)).toBe('HANDED_OVER');
  });
});
