import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { AssetStore, type AssetReport } from '../src/common/images/cloudinary-client.js';
import { DisputeSweeps } from '../src/disputes/public/index.js';
import { PhotoCleanup } from '../src/listings/public/index.js';
import { OrderPayments } from '../src/orders/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cartWorld } from './fixtures/cart-world.js';
import { proveSecondFactor } from './fixtures/second-factor.js';

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'disputes-e2e-';
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const TEXT = 'La couverture est déchirée et il manque des pages.';

/** Cloudinary, played in memory: no request leaves for it; `destroyed` lists what the cleanup removed. */
class FakeCloudinary extends AssetStore {
  destroyed: string[] = [];
  read(): Promise<AssetReport | null> {
    return Promise.resolve(null);
  }
  destroy(publicId: string): Promise<void> {
    this.destroyed.push(publicId);
    return Promise.resolve();
  }
}

const rulesOf = (res: request.Response, field: string) =>
  ((res.body.error?.details ?? []) as { field: string; rules: string[] }[]).filter((d) => d.field === field).flatMap((d) => d.rules);

/**
 * Story 09-04, « Un souci avec cette commande ? »: a reader opens a dispute on an order of theirs
 * within its window, with the proof its reason asks; the shop answers, refunds or disagrees; either
 * asks Binah Shelf's help from 24 h; the sweep escalates a silent shop. Nothing moves money.
 */
describe('disputes (story 09-04)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let payments: OrderPayments;
  const world = cartWorld(PREFIX, () => app, () => prisma);
  const { http } = world;
  const orderIds: string[] = [];
  const uploadIds: string[] = [];
  const cloudinary = new FakeCloudinary();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(AssetStore).useValue(cloudinary).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    payments = app.get(OrderPayments);
  });

  afterAll(async () => {
    const disputes = await prisma.dispute.findMany({ where: { orderId: { in: orderIds } }, select: { id: true } });
    await prisma.notification.deleteMany({ where: { refType: 'Dispute', refId: { in: disputes.map((d) => d.id) } } });
    await prisma.dispute.deleteMany({ where: { orderId: { in: orderIds } } });
    // This file's uploads, a run that stopped half-way's too (by its shops' and readers' prefix).
    const mine = { OR: [{ id: { in: uploadIds } }, { store: { slug: { startsWith: PREFIX } } }, { user: { email: { startsWith: PREFIX } } }] };
    await prisma.listingPhoto.deleteMany({ where: { upload: mine } });
    await prisma.photoUpload.deleteMany({ where: mine });
    await prisma.auditEntry.deleteMany({ where: { subjectType: 'Order', subjectId: { in: orderIds } } });
    await world.cleanUp();
    await app.close();
  });

  async function sellerShop(label: string, name = 'Page 237') {
    const owner = await world.reader(`owner-${label}`);
    await prisma.user.update({ where: { id: owner.id }, data: { role: 'SELLER', emailVerifiedAt: new Date() } });
    const shop = await world.shop(`${name} ${label}`);
    await prisma.store.update({ where: { id: shop.id }, data: { ownerId: owner.id, reviewedAt: new Date(), reviewedById: owner.id } });
    return { owner, shop };
  }

  /** A paid order of `books` copies at `storeId`, by `reader`, then set to `state` on the server's clock. */
  async function order(storeId: string, reader: { cookie: string }, books: number, state: { status: 'ACCEPTED' | 'READY_FOR_HANDOVER' | 'HANDED_OVER'; ago: number }) {
    for (let i = 0; i < books; i++) {
      const copy = await world.copy(storeId, 2, 4500 + i * 500, `Livre ${i + 1} ${randomUUID().slice(0, 6)}`);
      await http().put(`/v1/cart/items/${copy.id}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    }
    const ref = (await world.orderPickup(reader.cookie).expect(201)).body.ref as string;
    const { id } = await prisma.order.findUniqueOrThrow({ where: { ref }, select: { id: true } });
    orderIds.push(id);
    expect((await payments.markPaid(id)).ok).toBe(true);
    const at = new Date(Date.now() - state.ago);
    const dates =
      state.status === 'HANDED_OVER'
        ? { acceptedAt: new Date(at.getTime() - DAY), readyAt: new Date(at.getTime() - HOUR), handedOverAt: at }
        : state.status === 'READY_FOR_HANDOVER'
          ? { acceptedAt: at, readyAt: at }
          : { acceptedAt: at };
    await prisma.order.update({ where: { id }, data: { status: state.status, ...dates } });
    const items = await prisma.orderItem.findMany({ where: { orderId: id }, orderBy: { id: 'asc' }, select: { id: true, listingId: true } });
    return { ref, id, items };
  }

  /** A ready upload of `owner`'s, sent `ago` ms ago (as `/v1/request-photos` or `/v1/seller/photo-uploads` leaves it). */
  async function upload(owner: { userId: string } | { storeId: string }, ago = 0) {
    const at = new Date(Date.now() - ago);
    const row = await prisma.photoUpload.create({
      data: { ...owner, publicId: `binah-test/listings/${randomUUID()}`, status: 'READY', bytes: 1000, format: 'jpg', width: 800, height: 600, version: 1765000000n, readyAt: at, createdAt: at },
    });
    uploadIds.push(row.id);
    return row.id;
  }

  const reader = (cookie: string, ref: string) => ({
    read: () => http().get(`/v1/orders/${ref}/dispute`).set('Cookie', cookie),
    open: (body: object) => http().post(`/v1/orders/${ref}/dispute`).set('Cookie', cookie).send(body),
    message: (body: object) => http().post(`/v1/orders/${ref}/dispute/messages`).set('Cookie', cookie).send(body),
    resolve: () => http().post(`/v1/orders/${ref}/dispute/resolve`).set('Cookie', cookie).send(),
    escalate: () => http().post(`/v1/orders/${ref}/dispute/escalate`).set('Cookie', cookie).send(),
  });
  const shopSide = (cookie: string, ref: string) => ({
    read: () => http().get(`/v1/seller/orders/${ref}/dispute`).set('Cookie', cookie),
    message: (body: object) => http().post(`/v1/seller/orders/${ref}/dispute/messages`).set('Cookie', cookie).send(body),
    refund: (itemIds: string[]) => http().post(`/v1/seller/orders/${ref}/dispute/refund`).set('Cookie', cookie).send({ itemIds }),
    disagree: (body: object) => http().post(`/v1/seller/orders/${ref}/dispute/disagree`).set('Cookie', cookie).send(body),
    resolve: () => http().post(`/v1/seller/orders/${ref}/dispute/resolve`).set('Cookie', cookie).send(),
    escalate: () => http().post(`/v1/seller/orders/${ref}/dispute/escalate`).set('Cookie', cookie).send(),
  });
  /**
   * A verified number the reader said yes for, order tracking on (story 11-03): a message that may
   * reach them is QUEUED then SENT, not SKIPPED, so the hourly throttle of DISPUTE_ANSWERED applies.
   */
  async function consented(userId: string, phoneE164: string) {
    const at = new Date();
    await prisma.phoneVerification.create({ data: { userId, phoneE164, codeHash: 'a'.repeat(64), createdAt: at, expiresAt: at, consumedAt: at, verifiedAt: at } });
    await prisma.notificationConsent.create({ data: { userId, phoneE164, consentedAt: at } });
    await prisma.notificationPreference.create({ data: { userId, kind: 'ORDER_TRACKING', enabled: true } });
  }
  const journal = (orderId: string, action: string) => prisma.auditEntry.count({ where: { subjectType: 'Order', subjectId: orderId, action } });
  const disputeOf = (orderId: string) => prisma.dispute.findFirstOrThrow({ where: { orderId }, orderBy: { openedAt: 'desc' } });
  /** Moves the dispute's opening back by `ms` (the parties' clock is the server's). */
  const age = (orderId: string, ms: number) => prisma.$executeRaw`UPDATE "Dispute" SET "openedAt" = "openedAt" - ${ms} * interval '1 millisecond' WHERE "orderId" = ${orderId}::uuid`;

  it('AC1: damaged, 1 of 3 books, handed over 2 h ago, a text and 1 photo: OPEN on that book, shown to the shop beside the copy’s photos, DISPUTE_OPENED queued for the shop', async () => {
    const { owner, shop } = await sellerShop('ac1');
    const aicha = await world.reader('ac1-aicha');
    const o = await order(shop.id, aicha, 3, { status: 'HANDED_OVER', ago: 2 * HOUR });
    const line = o.items[1]!;
    await prisma.listingPhoto.create({ data: { listingId: line.listingId!, uploadId: await upload({ storeId: shop.id }, 3 * DAY), position: 0, url: 'https://res.cloudinary.com/binah-test/image/upload/v1/binah-test/listings/copy.jpg' } });
    const photo = await upload({ userId: aicha.id }, HOUR);

    expect((await reader(aicha.cookie, o.ref).read().expect(200)).body.openable).toContain('DAMAGED_OR_PAGES_MISSING');
    const opened = await reader(aicha.cookie, o.ref).open({ reason: 'DAMAGED_OR_PAGES_MISSING', text: TEXT, itemIds: [line.id], photoIds: [photo] }).expect(201);
    expect(opened.body.dispute).toMatchObject({ status: 'OPEN', reason: 'DAMAGED_OR_PAGES_MISSING', itemIds: [line.id] });
    expect(opened.body.openable).toEqual([]);

    const seen = (await shopSide(owner.cookie, o.ref).read().expect(200)).body;
    expect(seen.dispute.entries[0]).toMatchObject({ side: 'READER', kind: 'OPENED', text: TEXT, mine: false });
    expect(seen.dispute.entries[0].photos).toHaveLength(1);
    expect(seen.dispute.entries[0].photos[0]).toMatch(/^https:\/\/res\.cloudinary\.com\/binah-test\/image\/upload\//);
    expect(seen.items.find((item: { id: string }) => item.id === line.id).copyPhotos).toHaveLength(1);

    const outbox = await prisma.notification.findMany({ where: { refType: 'Dispute', refId: opened.body.dispute.id }, select: { kind: true, userId: true } });
    expect(outbox).toEqual([{ kind: 'DISPUTE_OPENED', userId: owner.id }]);
    expect(await journal(o.id, 'DISPUTE_OPENED')).toBe(1);
  });

  it('story 15-15: the dispute names each book’s language as ordered, to the reader and to the shop, whatever is corrected since', async () => {
    const { owner, shop } = await sellerShop('language');
    const aicha = await world.reader('language-aicha');
    const english = await world.copy(shop.id, 2, 6500, 'Deep Work', 'en');
    const unknown = await world.copy(shop.id, 2, 3000, 'Sans langue', null);
    for (const copy of [english, unknown]) await http().put(`/v1/cart/items/${copy.id}`).set('Cookie', aicha.cookie).send({ quantity: 1 }).expect(200);
    const ref = (await world.orderPickup(aicha.cookie).expect(201)).body.ref as string;
    const { id } = await prisma.order.findUniqueOrThrow({ where: { ref }, select: { id: true } });
    orderIds.push(id);
    expect((await payments.markPaid(id)).ok).toBe(true);
    await prisma.order.update({ where: { id }, data: { status: 'HANDED_OVER', acceptedAt: new Date(Date.now() - DAY), readyAt: new Date(Date.now() - HOUR), handedOverAt: new Date() } });
    await prisma.book.update({ where: { id: english.bookId }, data: { language: 'fr', title: 'Un autre titre' } });
    for (const view of [await reader(aicha.cookie, ref).read().expect(200), await shopSide(owner.cookie, ref).read().expect(200)]) {
      const books = view.body.items.map((item: { title: string; language: string | null }) => [item.title, item.language]);
      expect(books.sort()).toEqual([['Deep Work', 'en'], ['Sans langue', null]]);
    }
  });

  it('AC2: a reason needing a photo without one: 422 DISPUTE_PHOTO_REQUIRED; NOT_HANDED_OVER and MISSING_BOOK open without; an unknown reason or OTHER: 400', async () => {
    const { shop } = await sellerShop('ac2');
    const reading = await world.reader('ac2-reader');
    const handed = await order(shop.id, reading, 2, { status: 'HANDED_OVER', ago: HOUR });
    const as = reader(reading.cookie, handed.ref);
    for (const reason of ['WRONG_BOOK', 'CONDITION_NOT_AS_DESCRIBED', 'DAMAGED_OR_PAGES_MISSING'])
      expect((await as.open({ reason, text: TEXT, itemIds: [handed.items[0]!.id] }).expect(422)).body.error.code).toBe('DISPUTE_PHOTO_REQUIRED');
    for (const reason of ['OTHER', 'CHANGED_MY_MIND']) expect((await as.open({ reason, text: TEXT }).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    expect(await prisma.dispute.count({ where: { orderId: handed.id } })).toBe(0);
    await as.open({ reason: 'MISSING_BOOK', text: TEXT, itemIds: [handed.items[1]!.id] }).expect(201);

    const late = await order(shop.id, reading, 1, { status: 'READY_FOR_HANDOVER', ago: 4 * DAY });
    const notHanded = await reader(reading.cookie, late.ref).open({ reason: 'NOT_HANDED_OVER', text: TEXT }).expect(201);
    expect(notHanded.body.dispute.itemIds).toEqual(late.items.map((item) => item.id));
  });

  it('AC3: handed over 25 h ago, or ready for 1 day (NOT_HANDED_OVER): 409 DISPUTE_WINDOW_CLOSED', async () => {
    const { shop } = await sellerShop('ac3');
    const reading = await world.reader('ac3-reader');
    const old = await order(shop.id, reading, 1, { status: 'HANDED_OVER', ago: 25 * HOUR });
    expect((await reader(reading.cookie, old.ref).read().expect(200)).body.openable).toEqual([]);
    expect((await reader(reading.cookie, old.ref).open({ reason: 'MISSING_BOOK', text: TEXT }).expect(409)).body.error.code).toBe('DISPUTE_WINDOW_CLOSED');
    const fresh = await order(shop.id, reading, 1, { status: 'READY_FOR_HANDOVER', ago: DAY });
    expect((await reader(reading.cookie, fresh.ref).open({ reason: 'NOT_HANDED_OVER', text: TEXT }).expect(409)).body.error.code).toBe('DISPUTE_WINDOW_CLOSED');
    // A reason after the handover on a parcel not handed over: the same answer.
    expect((await reader(reading.cookie, fresh.ref).open({ reason: 'MISSING_BOOK', text: TEXT }).expect(409)).body.error.code).toBe('DISPUTE_WINDOW_CLOSED');
  });

  it('AC4: « Rembourser » the dispute’s book: RESOLVED, REFUND_ITEMS for that line, by the shop, one DISPUTE_REFUND_AGREED, no money row', async () => {
    const { owner, shop } = await sellerShop('ac4');
    const aicha = await world.reader('ac4-aicha');
    const o = await order(shop.id, aicha, 3, { status: 'HANDED_OVER', ago: 2 * HOUR });
    const line = o.items[0]!;
    await reader(aicha.cookie, o.ref).open({ reason: 'MISSING_BOOK', text: TEXT, itemIds: [line.id] }).expect(201);
    const money = await prisma.order.findUniqueOrThrow({ where: { id: o.id } });

    // A line outside the dispute (short of the whole order): refused, nothing changes.
    expect((await shopSide(owner.cookie, o.ref).refund([o.items[1]!.id]).expect(400)).body.error.code).toBe('DISPUTE_REFUND_INVALID');
    const res = await shopSide(owner.cookie, o.ref).refund([line.id]).expect(200);
    expect(res.body.dispute).toMatchObject({ status: 'RESOLVED', outcome: 'REFUND_ITEMS', refundItemIds: [line.id], outcomeBy: 'SHOP' });
    expect(await journal(o.id, 'DISPUTE_REFUND_AGREED')).toBe(1);
    expect(await prisma.order.findUniqueOrThrow({ where: { id: o.id } })).toEqual(money);
    // Settled: a second « Rembourser » is refused.
    expect((await shopSide(owner.cookie, o.ref).refund([line.id]).expect(409)).body.error.code).toBe('DISPUTE_CLOSED');
    // Review 09-04 P2: a refunded order takes no new dispute, within the window or not (one refund per order).
    expect((await reader(aicha.cookie, o.ref).read().expect(200)).body.openable).toEqual([]);
    const again = await reader(aicha.cookie, o.ref).open({ reason: 'MISSING_BOOK', text: TEXT, itemIds: [o.items[1]!.id] }).expect(409);
    expect(again.body.error.code).toBe('DISPUTE_ALREADY_SETTLED');
    expect(await prisma.dispute.count({ where: { orderId: o.id } })).toBe(1);
  });

  it('AC5: CODE_CONTESTED, the shop silent 48 h, or a reader’s 4th dispute in 90 days: ESCALATED by « Système »', async () => {
    const { owner, shop } = await sellerShop('ac5');
    const reading = await world.reader('ac5-reader');
    const contested = await order(shop.id, reading, 1, { status: 'HANDED_OVER', ago: HOUR });
    const atOnce = await reader(reading.cookie, contested.ref).open({ reason: 'CODE_CONTESTED', text: TEXT }).expect(201);
    expect(atOnce.body.dispute).toMatchObject({ status: 'ESCALATED', escalatedBy: 'SYSTEM' });
    expect(atOnce.body.dispute.entries.map((e: { kind: string; side: string }) => [e.kind, e.side])).toEqual([['OPENED', 'READER'], ['ESCALATED', 'SYSTEM']]);
    expect(await journal(contested.id, 'DISPUTE_ESCALATED')).toBe(1);

    const silent = await order(shop.id, reading, 1, { status: 'HANDED_OVER', ago: HOUR });
    await reader(reading.cookie, silent.ref).open({ reason: 'MISSING_BOOK', text: TEXT }).expect(201);
    const answered = await order(shop.id, reading, 1, { status: 'HANDED_OVER', ago: HOUR });
    await reader(reading.cookie, answered.ref).open({ reason: 'MISSING_BOOK', text: TEXT }).expect(201);
    await shopSide(owner.cookie, answered.ref).message({ text: 'Nous regardons le colis tout de suite.' }).expect(200);
    await age(silent.id, 48 * HOUR + 1000);
    await age(answered.id, 48 * HOUR + 1000);
    expect((await app.get(DisputeSweeps).run(new Date(), { minHoldMs: 0 })).status).toBe('ran');
    expect(await disputeOf(silent.id)).toMatchObject({ status: 'ESCALATED', escalatedBy: 'SYSTEM' });
    expect(await disputeOf(answered.id)).toMatchObject({ status: 'SHOP_ANSWERED' });
    // A second run (the next hour, or two instances): no second escalation, one journal line.
    expect((await app.get(DisputeSweeps).run(new Date(), { minHoldMs: 0 })).status).toBe('ran');
    expect(await journal(silent.id, 'DISPUTE_ESCALATED')).toBe(1);
    expect(await journal(answered.id, 'DISPUTE_ESCALATED')).toBe(0);

    // The 4th in 90 days (contested, silent, answered, then this one): at once, never refused.
    const fourth = await order(shop.id, reading, 1, { status: 'HANDED_OVER', ago: HOUR });
    const res = await reader(reading.cookie, fourth.ref).open({ reason: 'MISSING_BOOK', text: TEXT }).expect(201);
    expect(res.body.dispute).toMatchObject({ status: 'ESCALATED', escalatedBy: 'SYSTEM' });
  });

  it('AC6: the shop answers, proposes resolved, the reader confirms: RESOLVED, one journal line, the thread shows the 3 steps', async () => {
    const { owner, shop } = await sellerShop('ac6');
    const aicha = await world.reader('ac6-aicha');
    await consented(aicha.id, '+237677190406');
    const o = await order(shop.id, aicha, 1, { status: 'HANDED_OVER', ago: HOUR });
    await reader(aicha.cookie, o.ref).open({ reason: 'MISSING_BOOK', text: TEXT }).expect(201);
    const after = (await shopSide(owner.cookie, o.ref).message({ text: 'Le livre manquant vous attend en boutique.' }).expect(200)).body;
    expect(after.dispute.status).toBe('SHOP_ANSWERED');
    await shopSide(owner.cookie, o.ref).resolve().expect(200);
    await shopSide(owner.cookie, o.ref).resolve().expect(200);
    const done = (await reader(aicha.cookie, o.ref).resolve().expect(200)).body;
    expect(done.dispute).toMatchObject({ status: 'RESOLVED', outcome: 'NO_REFUND', outcomeBy: 'SHOP' });
    expect(done.dispute.entries.slice(1).map((e: { kind: string; side: string }) => [e.kind, e.side])).toEqual([
      ['MESSAGE', 'SHOP'],
      ['PROPOSED_RESOLVED', 'SHOP'],
      ['RESOLVED', 'READER'],
    ]);
    expect(await journal(o.id, 'DISPUTE_RESOLVED')).toBe(1);
    const told = await prisma.notification.findMany({ where: { refType: 'Dispute', refId: done.dispute.id, kind: 'DISPUTE_ANSWERED' }, select: { userId: true } });
    // Review 09-04 P2: one message an hour per dispute — the answer, not the proposal right after it.
    expect(told).toEqual([{ userId: aicha.id }]);
    // A NO_REFUND settlement leaves the window to the reader: another souci may still open.
    expect((await reader(aicha.cookie, o.ref).read().expect(200)).body.openable).toContain('MISSING_BOOK');
  });

  it('AC7: a text with a phone number, from either side: refused by the 14-02 guard with its code', async () => {
    const { owner, shop } = await sellerShop('ac7');
    const reading = await world.reader('ac7-reader');
    const o = await order(shop.id, reading, 1, { status: 'HANDED_OVER', ago: HOUR });
    const phone = 'Appelez-moi au 6 99 12 34 56 pour régler ça.';
    expect(rulesOf(await reader(reading.cookie, o.ref).open({ reason: 'MISSING_BOOK', text: phone }).expect(400), 'text')).toEqual(['TEXT_CONTAINS_PHONE']);
    await reader(reading.cookie, o.ref).open({ reason: 'MISSING_BOOK', text: TEXT }).expect(201);
    expect(rulesOf(await shopSide(owner.cookie, o.ref).message({ text: phone }).expect(400), 'text')).toEqual(['TEXT_CONTAINS_PHONE']);
    expect(rulesOf(await shopSide(owner.cookie, o.ref).disagree({ reason: 'OTHER', text: phone }).expect(400), 'text')).toEqual(['TEXT_CONTAINS_PHONE']);
    expect(rulesOf(await reader(reading.cookie, o.ref).message({ text: 'Écrivez à aicha@example.com svp' }).expect(400), 'text')).toEqual(['TEXT_CONTAINS_EMAIL']);
    // Too short: the field's own length rule.
    expect((await reader(reading.cookie, o.ref).message({ text: 'court' }).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    expect(await prisma.disputeMessage.count({ where: { dispute: { orderId: o.id } } })).toBe(1);
  });

  it('AC8: another reader, another shop, the owner: 404/403 and nothing changes; a second open dispute: 409; another party’s photo: refused', async () => {
    const { owner, shop } = await sellerShop('ac8');
    const other = await sellerShop('ac8-other', 'Autre');
    const aicha = await world.reader('ac8-aicha');
    const stranger = await world.reader('ac8-stranger');
    const admin = await world.reader('ac8-admin');
    await prisma.user.update({ where: { id: admin.id }, data: { role: 'ADMIN', emailVerifiedAt: new Date() } });
    await proveSecondFactor(prisma, admin.id);
    const o = await order(shop.id, aicha, 1, { status: 'HANDED_OVER', ago: HOUR });

    // Another reader's photo, or the shop's, on the reader's dispute: the one answer of a photo not available.
    for (const photo of [await upload({ userId: stranger.id }), await upload({ storeId: shop.id })])
      expect((await reader(aicha.cookie, o.ref).open({ reason: 'WRONG_BOOK', text: TEXT, photoIds: [photo] }).expect(400)).body.error.code).toBe('PHOTO_NOT_AVAILABLE');
    // A photo taken before the handover: no proof.
    expect((await reader(aicha.cookie, o.ref).open({ reason: 'WRONG_BOOK', text: TEXT, photoIds: [await upload({ userId: aicha.id }, 2 * HOUR)] }).expect(400)).body.error.code).toBe('PHOTO_NOT_AVAILABLE');

    for (const intruder of [stranger, admin]) {
      expect((await reader(intruder.cookie, o.ref).open({ reason: 'MISSING_BOOK', text: TEXT }).expect(404)).body.error.code).toBe('ORDER_NOT_FOUND');
      expect((await reader(intruder.cookie, o.ref).read().expect(404)).body.error.code).toBe('ORDER_NOT_FOUND');
    }
    expect(await prisma.dispute.count({ where: { orderId: o.id } })).toBe(0);
    await reader(aicha.cookie, o.ref).open({ reason: 'MISSING_BOOK', text: TEXT }).expect(201);
    expect((await reader(aicha.cookie, o.ref).open({ reason: 'MISSING_BOOK', text: TEXT }).expect(409)).body.error.code).toBe('DISPUTE_ALREADY_OPEN');

    for (const intruder of [stranger, admin]) {
      for (const call of [reader(intruder.cookie, o.ref).message({ text: TEXT }), reader(intruder.cookie, o.ref).resolve(), reader(intruder.cookie, o.ref).escalate()])
        expect((await call.expect(404)).body.error.code).toBe('ORDER_NOT_FOUND');
    }
    expect((await shopSide(other.owner.cookie, o.ref).read().expect(404)).body.error.code).toBe('ORDER_NOT_FOUND');
    expect((await shopSide(other.owner.cookie, o.ref).refund([o.items[0]!.id]).expect(404)).body.error.code).toBe('ORDER_NOT_FOUND');
    expect((await shopSide(other.owner.cookie, o.ref).message({ text: TEXT }).expect(404)).body.error.code).toBe('ORDER_NOT_FOUND');
    // A reader (or the owner without the seller role) on the shop's routes: 403.
    await shopSide(aicha.cookie, o.ref).read().expect(403);
    for (const call of [
      shopSide(admin.cookie, o.ref).read(),
      shopSide(admin.cookie, o.ref).message({ text: TEXT }),
      shopSide(admin.cookie, o.ref).refund([o.items[0]!.id]),
      shopSide(admin.cookie, o.ref).disagree({ reason: 'BOOK_AS_DESCRIBED', text: TEXT }),
      shopSide(admin.cookie, o.ref).resolve(),
      shopSide(admin.cookie, o.ref).escalate(),
    ])
      await call.expect(403);
    await shopSide(stranger.cookie, o.ref).refund([o.items[0]!.id]).expect(403);
    // The buyer on the shop's routes cannot refund herself either; the shop's owner on the reader's routes is not the buyer.
    expect((await reader(owner.cookie, o.ref).resolve().expect(404)).body.error.code).toBe('ORDER_NOT_FOUND');

    const dispute = await disputeOf(o.id);
    expect(dispute).toMatchObject({ status: 'OPEN', outcome: null });
    expect(await prisma.disputeMessage.count({ where: { disputeId: dispute.id } })).toBe(1);

    // Two « Envoyer » at once on another order: one dispute.
    const twice = await order(shop.id, aicha, 1, { status: 'HANDED_OVER', ago: HOUR });
    const answers = await Promise.all([1, 2].map(() => reader(aicha.cookie, twice.ref).open({ reason: 'MISSING_BOOK', text: TEXT })));
    expect(answers.map((res) => res.status).sort((a, b) => a - b)).toEqual([201, 409]);
    expect(await prisma.dispute.count({ where: { orderId: twice.id } })).toBe(1);
  });

  it('AC9: escalating 23 h after the opening: 409 DISPUTE_TOO_EARLY; at 25 h: ESCALATED with one journal line', async () => {
    const { owner, shop } = await sellerShop('ac9');
    const reading = await world.reader('ac9-reader');
    const o = await order(shop.id, reading, 1, { status: 'HANDED_OVER', ago: HOUR });
    await reader(reading.cookie, o.ref).open({ reason: 'MISSING_BOOK', text: TEXT }).expect(201);
    await age(o.id, 23 * HOUR);
    expect((await reader(reading.cookie, o.ref).escalate().expect(409)).body.error.code).toBe('DISPUTE_TOO_EARLY');
    expect((await shopSide(owner.cookie, o.ref).escalate().expect(409)).body.error.code).toBe('DISPUTE_TOO_EARLY');
    expect(await journal(o.id, 'DISPUTE_ESCALATED')).toBe(0);
    await age(o.id, 2 * HOUR);
    const res = await shopSide(owner.cookie, o.ref).escalate().expect(200);
    expect(res.body.dispute).toMatchObject({ status: 'ESCALATED', escalatedBy: 'SHOP', canEscalate: false });
    expect(await journal(o.id, 'DISPUTE_ESCALATED')).toBe(1);
    expect((await reader(reading.cookie, o.ref).escalate().expect(409)).body.error.code).toBe('DISPUTE_ALREADY_ESCALATED');
  });

  it('review 09-04: a refund always tells the reader, even within the hour of an answer; the shop’s proposal alone does not stop the 48 h clock', async () => {
    const { owner, shop } = await sellerShop('notice');
    const reading = await world.reader('notice-reader');
    await consented(reading.id, '+237677190407');
    const o = await order(shop.id, reading, 1, { status: 'HANDED_OVER', ago: HOUR });
    await reader(reading.cookie, o.ref).open({ reason: 'MISSING_BOOK', text: TEXT }).expect(201);
    await shopSide(owner.cookie, o.ref).message({ text: 'Nous regardons le colis tout de suite.' }).expect(200);
    await shopSide(owner.cookie, o.ref).disagree({ reason: 'CHECKED_AT_HANDOVER', text: 'Le colis a été vérifié ensemble.' }).expect(200);
    const done = (await shopSide(owner.cookie, o.ref).refund([o.items[0]!.id]).expect(200)).body;
    const told = await prisma.notification.count({ where: { refType: 'Dispute', refId: done.dispute.id, kind: 'DISPUTE_ANSWERED' } });
    expect(told).toBe(2);

    const proposed = await order(shop.id, reading, 1, { status: 'HANDED_OVER', ago: HOUR });
    await reader(reading.cookie, proposed.ref).open({ reason: 'MISSING_BOOK', text: TEXT }).expect(201);
    const after = (await shopSide(owner.cookie, proposed.ref).resolve().expect(200)).body;
    expect(after.dispute).toMatchObject({ status: 'OPEN', shopAnsweredAt: null });
    await age(proposed.id, 48 * HOUR + 1000);
    expect((await app.get(DisputeSweeps).run(new Date(), { minHoldMs: 0 })).status).toBe('ran');
    expect(await disputeOf(proposed.id)).toMatchObject({ status: 'ESCALATED', escalatedBy: 'SYSTEM' });
  });

  it('review 09-04: two openings at once at the 3rd and 4th dispute in 90 days: the 4th still goes to the owner', async () => {
    const { shop } = await sellerShop('race');
    const reading = await world.reader('race-reader');
    for (let i = 0; i < 2; i++) {
      const earlier = await order(shop.id, reading, 1, { status: 'HANDED_OVER', ago: HOUR });
      await reader(reading.cookie, earlier.ref).open({ reason: 'MISSING_BOOK', text: TEXT }).expect(201);
    }
    const third = await order(shop.id, reading, 1, { status: 'HANDED_OVER', ago: HOUR });
    const fourth = await order(shop.id, reading, 1, { status: 'HANDED_OVER', ago: HOUR });
    const answers = await Promise.all([third, fourth].map((o) => reader(reading.cookie, o.ref).open({ reason: 'MISSING_BOOK', text: TEXT })));
    expect(answers.map((res) => res.status)).toEqual([201, 201]);
    const statuses = answers.map((res) => res.body.dispute.status as string).sort();
    expect(statuses).toEqual(['ESCALATED', 'OPEN']);
  });

  it('review 09-04: a suspended shop still reads its dispute and writes nothing (403); after the settlement, either side’s write is 409', async () => {
    const { owner, shop } = await sellerShop('suspended');
    const reading = await world.reader('suspended-reader');
    const o = await order(shop.id, reading, 1, { status: 'HANDED_OVER', ago: HOUR });
    await reader(reading.cookie, o.ref).open({ reason: 'MISSING_BOOK', text: TEXT }).expect(201);
    await prisma.store.update({ where: { id: shop.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } });
    expect((await shopSide(owner.cookie, o.ref).read().expect(200)).body.dispute.status).toBe('OPEN');
    for (const call of [
      shopSide(owner.cookie, o.ref).message({ text: TEXT }),
      shopSide(owner.cookie, o.ref).refund([o.items[0]!.id]),
      shopSide(owner.cookie, o.ref).disagree({ reason: 'OTHER', text: TEXT }),
      shopSide(owner.cookie, o.ref).resolve(),
      shopSide(owner.cookie, o.ref).escalate(),
    ])
      expect((await call.expect(403)).body.error.code).toBe('SHOP_NOT_APPROVED');
    const dispute = await disputeOf(o.id);
    expect(dispute).toMatchObject({ status: 'OPEN', shopAnsweredAt: null });
    expect(await prisma.disputeMessage.count({ where: { disputeId: dispute.id } })).toBe(1);

    await prisma.store.update({ where: { id: shop.id }, data: { status: 'APPROVED', suspendedAt: null } });
    await reader(reading.cookie, o.ref).resolve().expect(200);
    expect((await reader(reading.cookie, o.ref).message({ text: TEXT }).expect(409)).body.error.code).toBe('DISPUTE_CLOSED');
    expect((await shopSide(owner.cookie, o.ref).message({ text: TEXT }).expect(409)).body.error.code).toBe('DISPUTE_CLOSED');
    expect((await shopSide(owner.cookie, o.ref).disagree({ reason: 'OTHER', text: TEXT }).expect(409)).body.error.code).toBe('DISPUTE_CLOSED');
  });

  it('review 09-04 round 2: the 4th dispute counts the 90 days before only (a dispute of 91 days ago does not count, one of 89 does)', async () => {
    const { shop } = await sellerShop('ninety');
    for (const [label, oldAgo, expected] of [
      ['ninety-out', 91 * DAY, 'OPEN'],
      ['ninety-in', 89 * DAY, 'ESCALATED'],
    ] as const) {
      const reading = await world.reader(label);
      const old = await order(shop.id, reading, 1, { status: 'HANDED_OVER', ago: HOUR });
      await reader(reading.cookie, old.ref).open({ reason: 'MISSING_BOOK', text: TEXT }).expect(201);
      await age(old.id, oldAgo);
      for (let i = 0; i < 2; i++) {
        const recent = await order(shop.id, reading, 1, { status: 'HANDED_OVER', ago: HOUR });
        await reader(reading.cookie, recent.ref).open({ reason: 'MISSING_BOOK', text: TEXT }).expect(201);
      }
      const next = await order(shop.id, reading, 1, { status: 'HANDED_OVER', ago: HOUR });
      const res = await reader(reading.cookie, next.ref).open({ reason: 'MISSING_BOOK', text: TEXT }).expect(201);
      expect(res.body.dispute.status).toBe(expected);
    }
  });

  it('review 09-04 round 2: once escalated, the owner decides: neither party settles nor refunds (409 DISPUTE_ALREADY_ESCALATED), messages still go in', async () => {
    const { owner, shop } = await sellerShop('escalated');
    const reading = await world.reader('escalated-reader');
    const o = await order(shop.id, reading, 1, { status: 'HANDED_OVER', ago: HOUR });
    await reader(reading.cookie, o.ref).open({ reason: 'CODE_CONTESTED', text: TEXT }).expect(201);
    for (const call of [reader(reading.cookie, o.ref).resolve(), shopSide(owner.cookie, o.ref).refund([o.items[0]!.id]), shopSide(owner.cookie, o.ref).resolve()])
      expect((await call.expect(409)).body.error.code).toBe('DISPUTE_ALREADY_ESCALATED');
    await reader(reading.cookie, o.ref).message({ text: 'Je n’ai jamais donné ce code à personne.' }).expect(200);
    await shopSide(owner.cookie, o.ref).message({ text: 'Nous avons remis le colis en main propre.' }).expect(200);
    expect(await disputeOf(o.id)).toMatchObject({ status: 'ESCALATED', outcome: null, resolvedAt: null, shopProposedResolvedAt: null });
    expect(await journal(o.id, 'DISPUTE_REFUND_AGREED')).toBe(0);
    expect(await journal(o.id, 'DISPUTE_RESOLVED')).toBe(0);
  });

  it('review 09-04 round 2: a dispute photo cannot be removed (409 PHOTO_ATTACHED); kept while open and a year after closing, destroyed after', async () => {
    const { shop } = await sellerShop('kept');
    const reading = await world.reader('kept-reader');
    const o = await order(shop.id, reading, 1, { status: 'HANDED_OVER', ago: HOUR });
    const photo = await upload({ userId: reading.id });
    await reader(reading.cookie, o.ref).open({ reason: 'WRONG_BOOK', text: TEXT, photoIds: [photo] }).expect(201);
    expect((await http().delete(`/v1/request-photos/${photo}`).set('Cookie', reading.cookie).expect(409)).body.error.code).toBe('PHOTO_ATTACHED');

    // The upload is old enough for the daily cleanup; only the dispute keeps it.
    await prisma.photoUpload.update({ where: { id: photo }, data: { createdAt: new Date(Date.now() - 400 * DAY) } });
    const { publicId } = await prisma.photoUpload.findUniqueOrThrow({ where: { id: photo }, select: { publicId: true } });
    const kept = () => prisma.photoUpload.count({ where: { id: photo } });
    await app.get(PhotoCleanup).purge();
    expect(await kept()).toBe(1);

    const dispute = await disputeOf(o.id);
    const closed = (ago: number) =>
      prisma.dispute.update({ where: { id: dispute.id }, data: { status: 'RESOLVED', outcome: 'NO_REFUND', outcomeBy: 'SHOP', resolvedAt: new Date(Date.now() - ago) } });
    await closed(364 * DAY);
    await app.get(PhotoCleanup).purge();
    expect(await kept()).toBe(1);
    expect(cloudinary.destroyed).not.toContain(publicId);

    await closed(366 * DAY);
    await app.get(PhotoCleanup).purge();
    expect(await kept()).toBe(0);
    expect(cloudinary.destroyed).toContain(publicId);
    expect(await prisma.disputePhoto.count({ where: { uploadId: photo } })).toBe(0);
  });

  it('the « Litige » chip of the parcel list, and a deleted reader shown as « Compte supprimé »', async () => {
    const { owner, shop } = await sellerShop('chip');
    const reading = await world.reader('chip-reader');
    const o = await order(shop.id, reading, 1, { status: 'HANDED_OVER', ago: HOUR });
    const chip = async () => ((await http().get('/v1/seller/orders').set('Cookie', owner.cookie).expect(200)).body.handedOver as Array<{ ref: string; disputeOpen: boolean }>).find((row) => row.ref === o.ref)?.disputeOpen;
    expect(await chip()).toBe(false);
    await reader(reading.cookie, o.ref).open({ reason: 'MISSING_BOOK', text: TEXT }).expect(201);
    expect(await chip()).toBe(true);
    // Each open status of OPEN_STATUSES shows the chip (seller-orders.service.ts copies them); a settled one does not.
    const dispute = await disputeOf(o.id);
    await prisma.dispute.update({ where: { id: dispute.id }, data: { status: 'SHOP_ANSWERED', shopAnsweredAt: new Date() } });
    expect(await chip()).toBe(true);
    await prisma.dispute.update({ where: { id: dispute.id }, data: { status: 'ESCALATED', escalatedBy: 'SYSTEM', escalatedAt: new Date() } });
    expect(await chip()).toBe(true);
    await prisma.dispute.update({ where: { id: dispute.id }, data: { status: 'RESOLVED', outcome: 'NO_REFUND', outcomeBy: 'SHOP', resolvedAt: new Date() } });
    expect(await chip()).toBe(false);
    await prisma.disputeMessage.updateMany({ where: { dispute: { orderId: o.id } }, data: { authorId: null } });
    const seen = (await shopSide(owner.cookie, o.ref).read().expect(200)).body;
    expect(seen.dispute.entries[0]).toMatchObject({ side: 'READER', authorDeleted: true });
  });
});
