import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { OrderPayments } from '../src/orders/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cartWorld } from './fixtures/cart-world.js';
import { proveSecondFactor } from './fixtures/second-factor.js';

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'order-handover-recovery-e2e-';

/**
 * Story 09-03, « Code perdu, refusé ou bloqué »: the reader asks a new code (the old one dies at
 * once, at most 3 times), the lock escalates (3 locks on one code block it until a new code), and
 * the owner confirms a handover by hand with a reason. No route ever gives the code to the shop or
 * the owner.
 */
describe('story 09-03: a code that does not work never blocks a handover forever', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let payments: OrderPayments;
  const world = cartWorld(PREFIX, () => app, () => prisma);
  const { http } = world;
  const orderIds: string[] = [];
  let phones = 0;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    payments = app.get(OrderPayments);
  });

  afterAll(async () => {
    await prisma.auditEntry.deleteMany({ where: { subjectType: 'Order', subjectId: { in: orderIds } } });
    await prisma.phoneVerification.deleteMany({ where: { user: { email: { startsWith: PREFIX } } } });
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
   * The platform's owner: an ADMIN with a verified email and number, as the desk wants, and the
   * second factor proven on its session (story 10-07) unless `secondFactor: false`.
   */
  async function platformOwner(label: string, { secondFactor = true } = {}) {
    return asAdmin(await world.reader(`admin-${label}`), { secondFactor });
  }

  /** Makes `admin` (any account, a reader or a shop's owner too) an ADMIN the desk lets in. */
  async function asAdmin<T extends { id: string }>(admin: T, { secondFactor = true } = {}): Promise<T> {
    await prisma.user.update({ where: { id: admin.id }, data: { role: 'ADMIN', emailVerifiedAt: new Date() } });
    const at = new Date();
    phones += 1;
    if (!(await prisma.phoneVerification.findFirst({ where: { userId: admin.id, verifiedAt: { not: null } } }))) {
      await prisma.phoneVerification.create({
        data: { userId: admin.id, phoneE164: `+2376${String(Date.now() + phones).slice(-8)}`, codeHash: 'a'.repeat(64), createdAt: at, expiresAt: at, consumedAt: at, verifiedAt: at },
      });
    }
    if (secondFactor) await proveSecondFactor(prisma, admin.id);
    return admin;
  }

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
  const handOver = (cookie: string, ref: string, code: unknown) => http().post(`/v1/seller/orders/${ref}/handover`).set('Cookie', cookie).send({ code });
  const renew = (cookie: string, ref: string) => http().post(`/v1/orders/${ref}/handover-code/renew`).set('Cookie', cookie).send();
  const ownerRead = (cookie: string, ref: string) => http().get(`/v1/admin/orders/${ref}`).set('Cookie', cookie);
  const ownerConfirm = (cookie: string, ref: string, body: unknown) => http().post(`/v1/admin/orders/${ref}/handover`).set('Cookie', cookie).send(body as object);

  async function makeReady(cookie: string, ref: string) {
    await http().post(`/v1/seller/orders/${ref}/accept`).set('Cookie', cookie).send().expect(200);
    const items = (await parcel(cookie, ref).expect(200)).body.items as Array<{ id: string }>;
    for (const item of items) await http().put(`/v1/seller/orders/${ref}/items/${item.id}/picked`).set('Cookie', cookie).send({ picked: true }).expect(200);
    await http().post(`/v1/seller/orders/${ref}/ready`).set('Cookie', cookie).send().expect(200);
  }

  async function readyOrder(label: string) {
    const { owner, shop } = await sellerShop(label, `Page 237 ${label}`);
    const order = await paidOrderAt(shop.id, `${label}-reader`);
    await makeReady(owner.cookie, order.ref);
    const code = (await readerOrder(order.reader.cookie, order.ref).expect(200)).body.handoverCode as string;
    expect(code).toMatch(/^\d{4}$/);
    return { owner, shop, order, code };
  }

  const wrongOf = (code: string, step = 1) => String((Number(code) + step) % 10_000).padStart(4, '0');
  /** `step` values that never land on `avoid` (two codes), so a wrong code is never one of them by chance. */
  const wrongAvoiding = (code: string, avoid: string[], step: number) => {
    let n = step;
    while (avoid.includes(wrongOf(code, n))) n += 100;
    return wrongOf(code, n);
  };
  const statusOf = async (id: string) => (await prisma.order.findUniqueOrThrow({ where: { id }, select: { status: true } })).status;
  const lines = (orderId: string, action: string) =>
    prisma.auditEntry.findMany({ where: { subjectType: 'Order', subjectId: orderId, action }, select: { actorId: true, reason: true, before: true, after: true } });
  /** True when `body` carries `code`: a `handoverCode` key with a value, or a text holding it as its own digits (refs and ISO times left out). */
  function holdsCode(body: unknown, code: string): boolean {
    const own = new RegExp(`(^|[^0-9])${code}([^0-9]|$)`);
    const walk = (value: unknown, key?: string): boolean => {
      if (key === 'handoverCode' && value !== null && value !== undefined) return true;
      if (typeof value === 'string') return !value.startsWith('BNH-') && !/^\d{4}-\d{2}-\d{2}T/.test(value) && own.test(value);
      if (Array.isArray(value)) return value.some((item) => walk(item));
      if (value && typeof value === 'object') return Object.entries(value).some(([k, v]) => walk(v, k));
      return false;
    };
    return walk(body);
  }

  /** Five wrong codes of the current window: the 5th locks (429) or, on the 3rd lock, blocks (423). */
  async function lockOnce(cookie: string, ref: string, orderId: string, code: string, avoid: string[], round: number) {
    const answers: number[] = [];
    for (let i = 1; i <= 5; i += 1) answers.push((await handOver(cookie, ref, wrongAvoiding(code, avoid, round * 10 + i))).status);
    // Wait out the window: age this generation's wrong codes by 15 minutes and a second.
    await prisma.handoverCodeAttempt.updateMany({ where: { orderId, ok: false }, data: { createdAt: new Date(Date.now() - 15 * 60_000 - 1000) } });
    return answers;
  }

  /** The reader's « Colis remis » rows in the outbox (story 09-02), whatever became of them. */
  const handedOverNotices = (orderId: string) =>
    prisma.notification.findMany({ where: { refType: 'Order', refId: orderId, kind: 'ORDER_HANDED_OVER' }, select: { kind: true, userId: true } });

  it('the reader renews: the old code answers 422 and the new one hands over; one HANDOVER_CODE_RENEWED line, never the code', async () => {
    const { owner, order, code } = await readyOrder('renew');
    expect((await readerOrder(order.reader.cookie, order.ref).expect(200)).body).toMatchObject({ handoverCodeRenewalsLeft: 3, handoverBlocked: false, handedOverByAdmin: false });

    const renewed = (await renew(order.reader.cookie, order.ref).expect(200)).body;
    const fresh = renewed.handoverCode as string;
    expect(fresh).toMatch(/^\d{4}$/);
    expect(renewed).toMatchObject({ status: 'READY_FOR_HANDOVER', handoverCodeRenewalsLeft: 2 });
    // The reader reads the new one from now on.
    expect((await readerOrder(order.reader.cookie, order.ref).expect(200)).body.handoverCode).toBe(fresh);

    const journal = await lines(order.id, 'HANDOVER_CODE_RENEWED');
    expect(journal).toEqual([{ actorId: order.reader.id, reason: null, before: { renewals: 0 }, after: { renewals: 1, orderRef: order.ref } }]);
    expect(holdsCode(journal, code)).toBe(false);
    expect(holdsCode(journal, fresh)).toBe(false);

    // Two generations may give the same four digits (1 in 10 000): then there is no « old code » to refuse.
    if (fresh !== code) {
      // The old code is dead at once (the shop was still typing it).
      expect((await handOver(owner.cookie, order.ref, code).expect(422)).body.error.code).toBe('HANDOVER_CODE_WRONG');
    }
    await handOver(owner.cookie, order.ref, fresh).expect(200);
    expect(await statusOf(order.id)).toBe('HANDED_OVER');
    // Handed over: no code, no renewal left to show.
    expect((await readerOrder(order.reader.cookie, order.ref).expect(200)).body).toMatchObject({ handoverCode: null, handoverCodeRenewalsLeft: null, handedOverByAdmin: false });
    // And no renewal any more.
    expect((await renew(order.reader.cookie, order.ref).expect(409)).body.error.code).toBe('ORDER_NOT_READY');
  });

  it('3 renewals at most: the 4th is 409 HANDOVER_CODE_RENEW_LIMIT and the code is unchanged', async () => {
    const { order } = await readyOrder('limit');
    for (const left of [2, 1, 0]) expect((await renew(order.reader.cookie, order.ref).expect(200)).body.handoverCodeRenewalsLeft).toBe(left);
    const before = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, select: { handoverCodeGeneration: true, handoverCodeRenewals: true } });
    const shown = (await readerOrder(order.reader.cookie, order.ref).expect(200)).body.handoverCode;

    expect((await renew(order.reader.cookie, order.ref).expect(409)).body.error.code).toBe('HANDOVER_CODE_RENEW_LIMIT');
    expect(await prisma.order.findUniqueOrThrow({ where: { id: order.id }, select: { handoverCodeGeneration: true, handoverCodeRenewals: true } })).toEqual(before);
    expect(before).toEqual({ handoverCodeGeneration: 4, handoverCodeRenewals: 3 });
    expect((await readerOrder(order.reader.cookie, order.ref).expect(200)).body.handoverCode).toBe(shown);
    expect(await lines(order.id, 'HANDOVER_CODE_RENEWED')).toHaveLength(3);
  });

  it('only the order’s reader renews, only while ready: the shop, another reader, signed out, a paid order are refused', async () => {
    const { owner, shop } = await sellerShop('renew-access', 'Page 237 access');
    const order = await paidOrderAt(shop.id, 'renew-access-reader');
    // Paid, not ready: nothing to renew.
    expect((await renew(order.reader.cookie, order.ref).expect(409)).body.error.code).toBe('ORDER_NOT_READY');
    await makeReady(owner.cookie, order.ref);

    const stranger = await world.reader('renew-stranger');
    expect((await renew(stranger.cookie, order.ref).expect(404)).body.error.code).toBe('ORDER_NOT_FOUND');
    // The shop's owner is not the buyer: « introuvable » on a reader's route.
    expect((await renew(owner.cookie, order.ref).expect(404)).body.error.code).toBe('ORDER_NOT_FOUND');
    await http().post(`/v1/orders/${order.ref}/handover-code/renew`).send().expect(401);
    // No body field: the order comes from the route, the reader from the session.
    await http().post(`/v1/orders/${order.ref}/handover-code/renew`).set('Cookie', order.reader.cookie).send({ buyerId: owner.id }).expect(400);
    // No seller route renews it.
    await http().post(`/v1/seller/orders/${order.ref}/handover-code/renew`).set('Cookie', owner.cookie).send().expect(404);

    expect(await prisma.order.findUniqueOrThrow({ where: { id: order.id }, select: { handoverCodeGeneration: true } })).toEqual({ handoverCodeGeneration: 1 });
    expect(await lines(order.id, 'HANDOVER_CODE_RENEWED')).toEqual([]);
  });

  it('3 locks on one code: the shop gets 423 HANDOVER_CODE_BLOCKED, the right code too, until the reader renews; the new code hands over', async () => {
    const { owner, order, code } = await readyOrder('block');
    // Two locks: the 5th wrong code of each window is 429.
    expect(await lockOnce(owner.cookie, order.ref, order.id, code, [code], 1)).toEqual([422, 422, 422, 422, 429]);
    expect(await lockOnce(owner.cookie, order.ref, order.id, code, [code], 2)).toEqual([422, 422, 422, 422, 429]);
    // The third lock blocks at once.
    expect(await lockOnce(owner.cookie, order.ref, order.id, code, [code], 3)).toEqual([422, 422, 422, 422, 423]);

    // Blocked, the window long gone: even the right code is 423, and not counted.
    const attemptsBefore = await prisma.handoverCodeAttempt.count({ where: { orderId: order.id } });
    const blocked = await handOver(owner.cookie, order.ref, code).expect(423);
    expect(blocked.body.error).toMatchObject({ code: 'HANDOVER_CODE_BLOCKED', message: 'Le client doit demander un nouveau code.' });
    expect(holdsCode(blocked.body, code)).toBe(false);
    expect(await prisma.handoverCodeAttempt.count({ where: { orderId: order.id } })).toBe(attemptsBefore);
    expect(await statusOf(order.id)).toBe('READY_FOR_HANDOVER');
    // Both pages say so; the shop's never with the code.
    const shopView = (await parcel(owner.cookie, order.ref).expect(200)).body;
    expect(shopView).toMatchObject({ handoverBlocked: true, handedOverByAdmin: false });
    expect(holdsCode(shopView, code)).toBe(false);
    expect((await readerOrder(order.reader.cookie, order.ref).expect(200)).body).toMatchObject({ handoverBlocked: true, handoverCode: code });

    // The reader renews: the block and the lock go, the new code hands over at the first try.
    const fresh = (await renew(order.reader.cookie, order.ref).expect(200)).body;
    expect(fresh).toMatchObject({ handoverBlocked: false, handoverCodeRenewalsLeft: 2 });
    expect((await parcel(owner.cookie, order.ref).expect(200)).body.handoverBlocked).toBe(false);
    await handOver(owner.cookie, order.ref, fresh.handoverCode).expect(200);
    expect(await statusOf(order.id)).toBe('HANDED_OVER');
  });

  it('the drip: 4 wrong codes per window never lock, but the 15th wrong code of the code blocks it, the right code too (review 1, P1)', async () => {
    const { owner, order, code } = await readyOrder('drip');
    /** Four wrong codes, then the window is waited out: never a 5th in one window, so never a lock. */
    async function dripOnce(round: number, count = 4) {
      const answers: number[] = [];
      for (let i = 1; i <= count; i += 1) answers.push((await handOver(owner.cookie, order.ref, wrongAvoiding(code, [code], round * 10 + i))).status);
      await prisma.handoverCodeAttempt.updateMany({ where: { orderId: order.id, ok: false }, data: { createdAt: new Date(Date.now() - 15 * 60_000 - 1000) } });
      return answers;
    }
    for (let round = 1; round <= 3; round += 1) expect(await dripOnce(round)).toEqual([422, 422, 422, 422]);
    // 12 wrong codes and not one lock; the 13th and 14th are still plain wrong codes, the 15th blocks.
    expect(await dripOnce(4, 3)).toEqual([422, 422, 423]);
    expect(await prisma.handoverCodeAttempt.count({ where: { orderId: order.id, ok: false } })).toBe(15);
    const blocked = await handOver(owner.cookie, order.ref, code).expect(423);
    expect(blocked.body.error.code).toBe('HANDOVER_CODE_BLOCKED');
    expect(await statusOf(order.id)).toBe('READY_FOR_HANDOVER');
    expect((await parcel(owner.cookie, order.ref).expect(200)).body.handoverBlocked).toBe(true);
    expect((await readerOrder(order.reader.cookie, order.ref).expect(200)).body.handoverBlocked).toBe(true);
    // A new code starts a new count.
    const fresh = (await renew(order.reader.cookie, order.ref).expect(200)).body.handoverCode as string;
    await handOver(owner.cookie, order.ref, fresh).expect(200);
  });

  it('a renewal clears the current lock: the old generation’s wrong codes no longer count', async () => {
    const { owner, order, code } = await readyOrder('unlock');
    for (let step = 1; step <= 5; step += 1) await handOver(owner.cookie, order.ref, wrongOf(code, step));
    expect((await handOver(owner.cookie, order.ref, code).expect(429)).body.error.code).toBe('HANDOVER_CODE_LOCKED');
    const fresh = (await renew(order.reader.cookie, order.ref).expect(200)).body.handoverCode as string;
    // Within the same 15 minutes: a wrong code of the new generation has 4 tries left, not a lock.
    const wrong = await handOver(owner.cookie, order.ref, wrongAvoiding(fresh, [fresh], 1)).expect(422);
    expect(wrong.body.error.details).toEqual({ triesLeft: 4 });
    await handOver(owner.cookie, order.ref, fresh).expect(200);
  });

  it('the owner confirms with « client sans téléphone, remise vue en boutique »: HANDED_OVER by the owner, one journal line with the reason, both pages read it', async () => {
    const { owner, order, code } = await readyOrder('owner');
    const admin = await platformOwner('confirm');

    const read = (await ownerRead(admin.cookie, order.ref.toLowerCase()).expect(200)).body;
    expect(read).toMatchObject({ ref: order.ref, status: 'READY_FOR_HANDOVER', shopName: 'Page 237 owner', handedOverByAdmin: false, handoverBlocked: false });
    expect(holdsCode(read, code)).toBe(false);

    const reason = 'client sans téléphone, remise vue en boutique';
    const res = await ownerConfirm(admin.cookie, order.ref, { reason: `  ${reason}  ` }).expect(200);
    expect(res.body).toMatchObject({ ref: order.ref, status: 'HANDED_OVER', handedOverByAdmin: true, handedOverAt: expect.any(String) });
    expect(holdsCode(res.body, code)).toBe(false);

    const row = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, select: { status: true, handedOverBy: true, handedOverByAdmin: true, handedOverAt: true, buyerId: true } });
    expect(row).toMatchObject({ status: 'HANDED_OVER', handedOverBy: admin.id, handedOverByAdmin: true });
    expect(row.handedOverAt?.toISOString()).toBe(res.body.handedOverAt);
    expect(await lines(order.id, 'ORDER_HANDED_OVER_BY_ADMIN')).toEqual([
      { actorId: admin.id, reason, before: { status: 'READY_FOR_HANDOVER' }, after: { status: 'HANDED_OVER', handedOverAt: res.body.handedOverAt, orderRef: order.ref } },
    ]);
    expect(await lines(order.id, 'ORDER_HANDED_OVER')).toEqual([]);
    expect(await prisma.orderStatusHistory.findMany({ where: { orderId: order.id, to: 'HANDED_OVER' }, select: { from: true, actorId: true } })).toEqual([{ from: 'READY_FOR_HANDOVER', actorId: admin.id }]);

    // Like the shop's handover (story 09-02), the reader's « Colis remis » goes to the outbox, once
    // (review 2, P2-a); it never carries the code.
    const tracked = await handedOverNotices(order.id);
    expect(tracked).toEqual([{ kind: 'ORDER_HANDED_OVER', userId: row.buyerId }]);

    // « Remise confirmée par Binah Shelf » on both pages.
    expect((await readerOrder(order.reader.cookie, order.ref).expect(200)).body).toMatchObject({ status: 'HANDED_OVER', handedOverByAdmin: true, handoverCode: null });
    expect((await parcel(owner.cookie, order.ref).expect(200)).body).toMatchObject({ status: 'HANDED_OVER', handedOverByAdmin: true, handedOverAt: res.body.handedOverAt });

    // Twice: a conflict, nothing new.
    expect((await ownerConfirm(admin.cookie, order.ref, { reason }).expect(409)).body.error.code).toBe('ORDER_ALREADY_HANDED_OVER');
    expect(await lines(order.id, 'ORDER_HANDED_OVER_BY_ADMIN')).toHaveLength(1);
    expect(await handedOverNotices(order.id)).toHaveLength(1);
  });

  it('a code blocked with no new code left closes only by the owner: renewalsLeft 0, then HANDED_OVER (review 2, P3)', async () => {
    const { order } = await readyOrder('no-renewal');
    const admin = await platformOwner('no-renewal');
    await prisma.order.update({ where: { id: order.id }, data: { handoverCodeRenewals: 3, handoverCodeLocks: 3 } });
    expect((await renew(order.reader.cookie, order.ref).expect(409)).body.error.code).toBe('HANDOVER_CODE_RENEW_LIMIT');
    expect((await ownerRead(admin.cookie, order.ref).expect(200)).body).toMatchObject({ status: 'READY_FOR_HANDOVER', handoverBlocked: true, renewalsLeft: 0 });
    await ownerConfirm(admin.cookie, order.ref, { reason: 'Code bloqué, plus de nouveau code : remise vue' }).expect(200);
    expect((await ownerRead(admin.cookie, order.ref).expect(200)).body).toMatchObject({ status: 'HANDED_OVER', handedOverByAdmin: true, handoverBlocked: false, renewalsLeft: null });
    expect(await handedOverNotices(order.id)).toHaveLength(1);
  });

  it.each(['CANCELLED', 'PAYMENT_EXPIRED'] as const)('an order ended %s is never confirmed by the owner: 409 ORDER_NOT_READY, nothing written (review 2, P3)', async (ended) => {
    // Short labels: a reader's email stays within the register route's limit.
    const label = ended === 'CANCELLED' ? 'end-c' : 'end-e';
    const { shop } = await sellerShop(label, `Page ${label}`);
    const reader = await world.reader(`${label}-reader`);
    const copy = await world.copy(shop.id, 2, 4500);
    await http().put(`/v1/cart/items/${copy.id}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    const ref = (await world.orderPickup(reader.cookie).expect(201)).body.ref as string;
    const order = await prisma.order.findUniqueOrThrow({ where: { ref }, select: { id: true, ref: true } });
    orderIds.push(order.id);
    // Ended the way readers end them (as 09-02's test does): « Annuler », or the hold run out on read.
    if (ended === 'CANCELLED') await http().post(`/v1/orders/${ref}/cancel`).set('Cookie', reader.cookie).send().expect(200);
    else await prisma.order.update({ where: { ref }, data: { holdExpiresAt: new Date(Date.now() - 60_000) } });
    expect((await readerOrder(reader.cookie, ref).expect(200)).body.status).toBe(ended);
    const admin = await platformOwner(label);
    expect((await ownerConfirm(admin.cookie, order.ref, { reason: 'Une raison assez longue' }).expect(409)).body.error.code).toBe('ORDER_NOT_READY');
    expect(await statusOf(order.id)).toBe(ended);
    expect(await lines(order.id, 'ORDER_HANDED_OVER_BY_ADMIN')).toEqual([]);
    expect(await handedOverNotices(order.id)).toEqual([]);
  });

  it('a suspended shop’s ready parcel closes only by the owner', async () => {
    const { owner, shop, order } = await readyOrder('suspended');
    const admin = await platformOwner('suspended');
    await prisma.store.update({ where: { id: shop.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } });
    const code = (await readerOrder(order.reader.cookie, order.ref).expect(200)).body.handoverCode as string;
    expect((await handOver(owner.cookie, order.ref, code).expect(403)).body.error.code).toBe('SHOP_NOT_APPROVED');
    await ownerConfirm(admin.cookie, order.ref, { reason: 'Boutique suspendue, livre remis devant nous' }).expect(200);
    expect(await statusOf(order.id)).toBe('HANDED_OVER');
    expect(await handedOverNotices(order.id)).toHaveLength(1);
  });

  it('the admin is the order’s buyer or owns its shop: 409 OWN_ORDER, nothing written; another admin confirms it (review 3, P3)', async () => {
    const { owner, order } = await readyOrder('own');
    const reason = 'client sans téléphone, remise vue en boutique';
    // Both stay what they were for the order; only their role changes.
    for (const self of [await asAdmin(order.reader), await asAdmin(owner)]) {
      expect((await ownerConfirm(self.cookie, order.ref, { reason }).expect(409)).body.error.code).toBe('OWN_ORDER');
    }
    expect(await statusOf(order.id)).toBe('READY_FOR_HANDOVER');
    expect(await lines(order.id, 'ORDER_HANDED_OVER_BY_ADMIN')).toEqual([]);
    expect(await handedOverNotices(order.id)).toEqual([]);
    await ownerConfirm((await platformOwner('own-other')).cookie, order.ref, { reason }).expect(200);
    expect(await statusOf(order.id)).toBe('HANDED_OVER');
  });

  it('a reader, a shop, signed out, an admin without the second factor, or the owner without a valid reason: 404, 403 or 400, nothing changes; no route gives the code to the shop or the owner', async () => {
    const { owner, order, code } = await readyOrder('refused');
    const admin = await platformOwner('refused');
    const reason = 'client sans téléphone, remise vue en boutique';

    // Admin routes answer 404 to anyone who is not a confirmed ADMIN, signed out included (story 10-07).
    for (const cookie of [order.reader.cookie, owner.cookie]) {
      expect((await ownerConfirm(cookie, order.ref, { reason }).expect(404)).body.error.code).toBe('NOT_FOUND');
      expect((await ownerRead(cookie, order.ref).expect(404)).body.error.code).toBe('NOT_FOUND');
    }
    expect((await http().post(`/v1/admin/orders/${order.ref}/handover`).send({ reason }).expect(404)).body.error.code).toBe('NOT_FOUND');
    expect((await http().get(`/v1/admin/orders/${order.ref}`).expect(404)).body.error.code).toBe('NOT_FOUND');
    // An admin whose second factor is not proven: 403 SECOND_FACTOR_REQUIRED on both routes, nothing written.
    const unproven = await platformOwner('refused-2f', { secondFactor: false });
    expect((await ownerConfirm(unproven.cookie, order.ref, { reason }).expect(403)).body.error.code).toBe('SECOND_FACTOR_REQUIRED');
    expect((await ownerRead(unproven.cookie, order.ref).expect(403)).body.error.code).toBe('SECOND_FACTOR_REQUIRED');
    expect(await statusOf(order.id)).toBe('READY_FOR_HANDOVER');
    expect(await lines(order.id, 'ORDER_HANDED_OVER_BY_ADMIN')).toEqual([]);
    expect(await handedOverNotices(order.id)).toEqual([]);
    // The owner without a reason, or one too short, too long, hidden characters, an unknown field.
    for (const body of [{}, { reason: '' }, { reason: 'x'.repeat(9) }, { reason: 'x'.repeat(301) }, { reason: 'remise vue\u200b en boutique' }, { reason, code }]) {
      expect((await ownerConfirm(admin.cookie, order.ref, body).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    }
    // Unknown and malformed refs.
    expect((await ownerConfirm(admin.cookie, 'BNH-0101-9999', { reason }).expect(404)).body.error.code).toBe('ORDER_NOT_FOUND');
    await ownerRead(admin.cookie, 'nope').expect(404);

    expect(await statusOf(order.id)).toBe('READY_FOR_HANDOVER');
    expect(await lines(order.id, 'ORDER_HANDED_OVER_BY_ADMIN')).toEqual([]);

    // Not ready yet: nothing to confirm.
    const { owner: other, shop } = await sellerShop('refused-paid', 'Page paid');
    const paid = await paidOrderAt(shop.id, 'refused-paid-reader');
    expect((await ownerConfirm(admin.cookie, paid.ref, { reason }).expect(409)).body.error.code).toBe('ORDER_NOT_READY');
    expect(await statusOf(paid.id)).toBe('PAID');

    // The code reaches neither the shop nor the owner on any route.
    for (const res of [
      await parcel(owner.cookie, order.ref).expect(200),
      await http().get('/v1/seller/orders').set('Cookie', owner.cookie).expect(200),
      await ownerRead(admin.cookie, order.ref).expect(200),
      await http().get('/v1/admin/journal').set('Cookie', admin.cookie).expect(200),
      await parcel(other.cookie, paid.ref).expect(200),
    ]) {
      expect(JSON.stringify(res.body)).not.toContain('handoverCode');
      expect(holdsCode(res.body, code)).toBe(false);
    }
  });
});
