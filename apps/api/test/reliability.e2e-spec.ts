import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { type Mock, vi } from 'vitest';
import { configureApp } from '../src/app.setup.js';
import { ErrorReporter } from '../src/common/reporting/error-reporter.js';
import { VerifiedPhones } from '../src/phone-verification/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { RELIABILITY_CONFIG, type ReliabilityConfig, ReliabilityJob } from '../src/reputation/public/index.js';
import { READER_PASS } from './fixtures/cart-world.js';
import { ago, DAY, douala, HOUR, reliabilityWorld, type Account, type TestShop } from './fixtures/reliability-world.js';

// Many requests from one address in a minute; the global throttler (120) would answer 429.
const throttleLimit = process.env.THROTTLE_LIMIT;
process.env.THROTTLE_LIMIT = '1000000';
const { AppModule } = await import('../src/app.module.js');
if (throttleLimit === undefined) delete process.env.THROTTLE_LIMIT;
else process.env.THROTTLE_LIMIT = throttleLimit;

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'e2e-reliability-';
const TEXT = 'La couverture est déchirée et il manque des pages.';
const REASON = 'Les photos montrent ce que l’annonce ne disait pas.';
/** Counting starts well before every date of these tests; AC 11 moves it. */
const SINCE = new Date(Date.now() - 400 * DAY);

const yearBefore = (date: Date) => {
  const before = new Date(date);
  before.setUTCFullYear(before.getUTCFullYear() - 1);
  return before;
};
const aYearAfter = (date: Date | string) => {
  const after = new Date(date);
  after.setUTCFullYear(after.getUTCFullYear() + 1);
  return after.toISOString();
};

/**
 * Story 18-01, the reliability facts of readers and shops: the job that notes handed-over orders,
 * lost disputes, missed deadlines and misleading removals, and the two routes each party reads its
 * own facts by. Nothing about another party is ever read.
 */
describe('reliability facts (story 18-01)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let job: ReliabilityJob;
  const config: ReliabilityConfig = { since: SINCE };
  const captured: Mock<(error: unknown, context: Record<string, unknown>) => void> = vi.fn();
  const world = reliabilityWorld(PREFIX, () => app, () => prisma);
  const { http } = world;
  const deleted: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(RELIABILITY_CONFIG)
      .useValue(config)
      .overrideProvider(ErrorReporter)
      .useValue({ capture: captured, flush: async () => true })
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    job = app.get(ReliabilityJob);
  });

  afterAll(async () => {
    await prisma.listingReport.deleteMany({ where: { listing: { store: { slug: { startsWith: PREFIX } } } } });
    await world.cleanUp(deleted);
    await app.close();
  });

  // The two tables are this file's alone (no other writes them): each test starts from none, so the
  // job notes every handed-over order again.
  beforeEach(async () => {
    vi.restoreAllMocks();
    captured.mockReset();
    config.since = SINCE;
    await prisma.reliabilityFault.deleteMany({});
    await prisma.reliabilityFact.deleteMany({});
  });

  /** One run of the job, as the cron does it (the lock freed at once). */
  const run = async (now = new Date()) => expect((await job.run(now, { minHoldMs: 0 })).status).toBe('ran');
  const mine = (cookie: string) => http().get('/v1/me/reliability').set('Cookie', cookie);
  const shops = (cookie: string) => http().get('/v1/seller/reliability').set('Cookie', cookie);
  type Answer = { level: string; handedOver: number; faults: { kind: string; points: number; orderRef: string | null; title: string | null; at: string; until: string }[]; moreFaults: number };
  const readOf = async (account: Account) => (await mine(account.cookie).expect(200)).body as Answer;
  const shopOf = async (shop: TestShop) => (await shops(shop.owner.cookie).expect(200)).body as Answer;
  const kinds = (answer: Answer) => answer.faults.map((fault) => [fault.kind, fault.points]);
  const NOTHING: Answer = { level: 'NEW', handedOver: 0, faults: [], moreFaults: 0 };

  /** A reader and a shop with one order handed over `hours` ago. */
  async function handedOver(label: string, hours = 30) {
    const shop = await world.shop(label);
    const reader = await world.reader(`${label}-reader`);
    const order = await world.order(shop.id, reader.id, { handedOverAt: ago(hours * HOUR) });
    return { shop, reader, order };
  }

  it('AC 1: five orders handed over at five shops and no fault read « very reliable », 5 counted, no fault', async () => {
    const aicha = await world.reader('ac1-aicha');
    for (let i = 0; i < 5; i++) {
      const shop = await world.shop(`ac1-${i}`);
      await world.order(shop.id, aicha.id, { handedOverAt: ago((30 + i) * HOUR) });
    }
    await run();
    const res = await mine(aicha.cookie).expect(200);
    expect(res.body).toEqual({ level: 'VERY_RELIABLE', handedOver: 5, faults: [], moreFaults: 0 });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('AC 1: an order counts 24 h and 10 minutes after the handover, not before', async () => {
    const early = await handedOver('ac1-early', 23);
    const due = await handedOver('ac1-due', 25);
    await run();
    expect((await readOf(early.reader)).handedOver).toBe(0);
    expect((await readOf(due.reader)).handedOver).toBe(1);
    // The 10 minutes are the margin of a dispute opened at the last second.
    const { handedOverAt } = await prisma.order.findUniqueOrThrow({ where: { id: early.order.id }, select: { handedOverAt: true } });
    await run(new Date(handedOverAt!.getTime() + 24 * HOUR + 9 * 60_000));
    expect((await readOf(early.reader)).handedOver).toBe(0);
    await run(new Date(handedOverAt!.getTime() + 24 * HOUR + 11 * 60_000));
    expect((await readOf(early.reader)).handedOver).toBe(1);
    expect(await shopOf(early.shop)).toMatchObject({ handedOver: 1 });
  });

  it('AC 2: a dispute decided against weighs the same on a shop and on a reader, until 12 months after; bad faith doubles either', async () => {
    for (const badFaith of [false, true]) {
      const shopSide = await handedOver(`ac2-shop-${badFaith}`);
      const readerSide = await handedOver(`ac2-reader-${badFaith}`);
      const decidedAt = ago(HOUR);
      await world.dispute(shopSide.order.id, { outcome: 'REFUND_ALL', refundItemIds: shopSide.order.items.map((i) => i.id), against: 'SHOP', badFaith, at: decidedAt });
      await world.dispute(readerSide.order.id, { outcome: 'NO_REFUND', against: 'READER', badFaith, at: decidedAt });
      await run();
      const shop = await shopOf(shopSide.shop);
      const reader = await readOf(readerSide.reader);
      const expected = { kind: badFaith ? 'DISPUTE_BAD_FAITH' : 'DISPUTE_LOST', points: badFaith ? 2 : 1, title: null, at: decidedAt.toISOString(), until: aYearAfter(decidedAt) };
      expect(shop.faults).toEqual([{ ...expected, orderRef: shopSide.order.ref }]);
      expect(reader.faults).toEqual([{ ...expected, orderRef: readerSide.order.ref }]);
      // The other party of each dispute has no fault.
      expect((await readOf(shopSide.reader)).faults).toEqual([]);
      expect((await shopOf(readerSide.shop)).faults).toEqual([]);
      expect([shop.level, reader.level]).toEqual(['NEW', 'NEW']);
    }
  });

  it('AC 3: a shop with no order is « new »; one order and 1.5 points of faults are still « new »', async () => {
    const empty = await world.shop('ac3-empty');
    expect(await shopOf(empty)).toEqual(NOTHING);

    const { shop } = await handedOver('ac3-one', 40);
    const other = await world.reader('ac3-other');
    const lost = await world.order(shop.id, other.id, { handedOverAt: ago(40 * HOUR) });
    await world.dispute(lost.id, { outcome: 'REFUND_ALL', refundItemIds: lost.items.map((i) => i.id), against: 'SHOP' });
    await world.order(shop.id, other.id, { paidAt: douala(3, '12:00'), acceptBy: douala(3, '14:00') });
    await run();
    const answer = await shopOf(shop);
    expect(answer.handedOver).toBe(1);
    expect(answer.faults.map((fault) => fault.points).sort((a, b) => a - b)).toEqual([0.5, 1]);
    expect(answer.level).toBe('NEW');
  });

  describe('AC 4: one order per reader and shop in 30 days, and no self-dealing', () => {
    const counted = async (reader: Account, shop: TestShop) => [(await readOf(reader)).handedOver, (await shopOf(shop)).handedOver];

    it('4 orders of one reader at one shop within 30 days: 1 counts', async () => {
      const shop = await world.shop('ac4-four');
      const reader = await world.reader('ac4-four-reader');
      for (const days of [28, 20, 10, 2]) await world.order(shop.id, reader.id, { handedOverAt: ago(days * DAY) });
      await run();
      expect(await counted(reader, shop)).toEqual([1, 1]);
    });

    it('days 0, 20 and 40: 2 count (a rolling 30 days, not calendar buckets)', async () => {
      const shop = await world.shop('ac4-rolling');
      const reader = await world.reader('ac4-rolling-reader');
      for (const days of [45, 25, 5]) await world.order(shop.id, reader.id, { handedOverAt: ago(days * DAY) });
      await run();
      expect(await counted(reader, shop)).toEqual([2, 2]);
    });

    it('an order waiting for its dispute holds the later one of the pair: one counts in the end, the earlier', async () => {
      const shop = await world.shop('ac4-late');
      const reader = await world.reader('ac4-late-reader');
      const first = await world.order(shop.id, reader.id, { handedOverAt: ago(25 * DAY) });
      await world.order(shop.id, reader.id, { handedOverAt: ago(5 * DAY) });
      const open = await prisma.dispute.create({ data: { orderId: first.id, reason: 'MISSING_BOOK', itemIds: first.items.map((i) => i.id) } });
      await run();
      expect(await counted(reader, shop)).toEqual([0, 0]);
      await prisma.dispute.update({ where: { id: open.id }, data: { status: 'RESOLVED', outcome: 'NO_REFUND', outcomeBy: 'SHOP', resolvedAt: new Date() } });
      await run();
      expect(await counted(reader, shop)).toEqual([1, 1]);
      expect(await prisma.reliabilityFact.findMany({ where: { readerId: reader.id }, orderBy: { at: 'asc' }, select: { forReader: true, forShop: true } })).toEqual([
        { forReader: true, forShop: true },
        { forReader: false, forShop: false },
      ]);
    });

    it('a dispute on day 0 changes nothing of days 20 and 40: the same two count as without it; refunded whole, day 20 counts alone', async () => {
      // The same three orders, whatever the dispute ends with and whenever it ends.
      const three = async (label: string) => {
        const shop = await world.shop(label);
        const reader = await world.reader(`${label}-reader`);
        const first = await world.order(shop.id, reader.id, { handedOverAt: ago(45 * DAY) });
        for (const days of [25, 5]) await world.order(shop.id, reader.id, { handedOverAt: ago(days * DAY) });
        const items = first.items.map((i) => i.id);
        const open = await prisma.dispute.create({ data: { orderId: first.id, reason: 'MISSING_BOOK', itemIds: items } });
        return { shop, reader, items, open };
      };
      const kept = await three('ac4-held');
      const refunded = await three('ac4-held-refunded');
      await run();
      // Nothing of either pair is judged while the first order waits: never more than the rule allows.
      expect(await counted(kept.reader, kept.shop)).toEqual([0, 0]);
      expect(await counted(refunded.reader, refunded.shop)).toEqual([0, 0]);

      await prisma.dispute.update({ where: { id: kept.open.id }, data: { status: 'RESOLVED', outcome: 'NO_REFUND', outcomeBy: 'SHOP', resolvedAt: new Date() } });
      await prisma.dispute.update({ where: { id: refunded.open.id }, data: { status: 'RESOLVED', outcome: 'REFUND_ALL', refundItemIds: refunded.items, outcomeBy: 'SHOP', resolvedAt: new Date() } });
      await run();
      expect(await counted(kept.reader, kept.shop)).toEqual([2, 2]);
      expect(await counted(refunded.reader, refunded.shop)).toEqual([1, 1]);
    });

    it('a later order already judged when an earlier one of the pair is not: the earlier counts for nobody', async () => {
      const shop = await world.shop('ac4-after');
      const reader = await world.reader('ac4-after-reader');
      await world.order(shop.id, reader.id, { handedOverAt: ago(5 * DAY) });
      await run();
      expect(await counted(reader, shop)).toEqual([1, 1]);

      // Written by hand: the job notes from the latest fact on, and would not look this far back.
      const at = ago(25 * DAY);
      const earlier = await world.order(shop.id, reader.id, { handedOverAt: at });
      await prisma.reliabilityFact.create({ data: { orderId: earlier.id, readerId: reader.id, storeId: shop.id, at } });
      await run();
      expect(await prisma.reliabilityFact.findUniqueOrThrow({ where: { orderId: earlier.id }, select: { settledAt: true, forReader: true, forShop: true } })).toEqual({
        settledAt: expect.any(Date),
        forReader: false,
        forShop: false,
      });
      expect(await counted(reader, shop)).toEqual([1, 1]);
    });

    it('the shop’s owner as the buyer, the shop’s number as the recipient’s, or a number the buyer verified: nothing counts', async () => {
      const own = await world.shop('ac4-own');
      await world.order(own.id, own.owner.id, { handedOverAt: ago(30 * HOUR) });

      const recipient = await world.shop('ac4-recipient');
      const first = await world.reader('ac4-recipient-reader');
      await world.order(recipient.id, first.id, { handedOverAt: ago(30 * HOUR), recipientPhone: recipient.phone });

      const verified = await world.shop('ac4-verified');
      const second = await world.reader('ac4-verified-reader');
      await prisma.phoneVerification.create({
        data: { userId: second.id, phoneE164: verified.phone, codeHash: '0'.repeat(64), expiresAt: new Date(), consumedAt: ago(2 * DAY), verifiedAt: ago(2 * DAY) },
      });
      await world.order(verified.id, second.id, { handedOverAt: ago(30 * HOUR) });

      await run();
      expect(await counted(own.owner, own)).toEqual([0, 0]);
      expect(await counted(first, recipient)).toEqual([0, 0]);
      expect(await counted(second, verified)).toEqual([0, 0]);
    });

    it('under 1 000 F of books: nothing counts', async () => {
      const shop = await world.shop('ac4-small');
      const reader = await world.reader('ac4-small-reader');
      await world.order(shop.id, reader.id, { handedOverAt: ago(30 * HOUR), prices: [999] });
      await run();
      expect(await counted(reader, shop)).toEqual([0, 0]);
    });
  });

  it('AC 5: a fault 12 months and 1 day old, or voided, no longer counts nor shows; an order that old no longer counts', async () => {
    const { shop, reader } = await handedOver('ac5');
    const fault = (orderRef: string, at: Date, over: { voidedAt?: Date; voidReason?: string } = {}) =>
      prisma.reliabilityFault.create({
        data: { party: 'READER', userId: reader.id, kind: 'DISPUTE_LOST', halfPoints: 2, originKind: 'DISPUTE', originId: randomUUID(), orderRef, at, expiresAt: new Date(aYearAfter(at)), ...over },
      });
    await fault('BNH-OLD', new Date(yearBefore(new Date()).getTime() - DAY));
    await fault('BNH-LIVE', new Date(yearBefore(new Date()).getTime() + DAY));
    await fault('BNH-VOID', ago(DAY), { voidedAt: new Date(), voidReason: 'LISTING_RESTORED' });
    await world.order(shop.id, reader.id, { handedOverAt: new Date(yearBefore(new Date()).getTime() - DAY) });
    await run();
    const answer = await readOf(reader);
    expect(answer.faults.map((f) => f.orderRef)).toEqual(['BNH-LIVE']);
    // Only the order of 30 h ago.
    expect(answer.handedOver).toBe(1);
  });

  it('AC 5: past 50 live faults, the 50 newest show, the others are counted and still weigh', async () => {
    const reader = await world.reader('ac5-many');
    await prisma.reliabilityFault.createMany({
      data: Array.from({ length: 53 }, (_, i) => ({
        party: 'READER' as const,
        userId: reader.id,
        kind: 'DISPUTE_LOST' as const,
        halfPoints: 2,
        originKind: 'DISPUTE' as const,
        originId: randomUUID(),
        orderRef: `BNH-${i}`,
        at: ago((i + 1) * HOUR),
        expiresAt: new Date(Date.now() + 100 * DAY),
      })),
    });
    const answer = await readOf(reader);
    expect(answer.faults).toHaveLength(50);
    expect(answer.faults[0]!.orderRef).toBe('BNH-0');
    expect(answer.moreFaults).toBe(3);
    expect(answer.level).toBe('TO_WATCH');
  });

  it('AC 6: each party reads its own facts only: no id in the path, the query or the body is taken; signed out 401; a reader on the seller’s route 403', async () => {
    const { shop, reader, order } = await handedOver('ac6');
    await world.dispute(order.id, { outcome: 'REFUND_ALL', refundItemIds: order.items.map((i) => i.id), against: 'SHOP' });
    await run();
    const other = await world.shop('ac6-other');
    const nosy = await world.reader('ac6-nosy');

    for (const id of [reader.id, shop.id]) {
      await http().get(`/v1/me/reliability/${id}`).set('Cookie', nosy.cookie).expect(404);
      await http().get(`/v1/seller/reliability/${id}`).set('Cookie', other.owner.cookie).expect(404);
    }
    for (const query of [{ userId: reader.id }, { storeId: shop.id }, { id: shop.id }]) {
      expect((await mine(nosy.cookie).query(query).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
      expect((await shops(other.owner.cookie).query(query).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    }
    expect((await mine(nosy.cookie).send({ userId: reader.id }).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    expect((await shops(other.owner.cookie).send({ storeId: shop.id }).expect(400)).body.error.code).toBe('VALIDATION_FAILED');

    // Each reads its own only: the nosy reader and the other shop have nothing.
    expect(await readOf(nosy)).toEqual(NOTHING);
    expect((await shopOf(other)).faults).toEqual([]);
    // The shop's fault is not on its reader's page, nor its owner's own reader page.
    expect((await readOf(reader)).faults).toEqual([]);
    expect((await readOf(shop.owner)).faults).toEqual([]);
    expect((await shopOf(shop)).faults).toHaveLength(1);

    expect((await http().get('/v1/me/reliability').expect(401)).body.error.code).toBe('UNAUTHENTICATED');
    expect((await http().get('/v1/seller/reliability').expect(401)).body.error.code).toBe('UNAUTHENTICATED');
    expect((await shops(reader.cookie).expect(403)).body.error.code).toBe('FORBIDDEN');
    // A seller account without a shop.
    await prisma.user.update({ where: { id: nosy.id }, data: { role: 'SELLER' } });
    expect((await shops(nosy.cookie).expect(403)).body.error.code).toBe('SHOP_NOT_APPROVED');
    // A suspended shop still reads its page.
    await prisma.store.update({ where: { id: shop.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } });
    expect((await shopOf(shop)).faults).toHaveLength(1);
  });

  describe('AC 7: disputes, through the owner’s decision', () => {
    /** An escalated dispute on a fresh order of two books, handed over an hour ago. */
    async function escalated(label: string) {
      const shop = await world.shop(label);
      const reader = await world.reader(`${label}-reader`);
      const order = await world.order(shop.id, reader.id, { handedOverAt: ago(HOUR), prices: [4_000, 6_000] });
      await http().post(`/v1/orders/${order.ref}/dispute`).set('Cookie', reader.cookie).send({ reason: 'CODE_CONTESTED', text: TEXT }).expect(201);
      const { id } = await prisma.dispute.findFirstOrThrow({ where: { orderId: order.id }, select: { id: true } });
      return { shop, reader, order, id };
    }
    /** Two days on: the 24 h of every order of this test are over. */
    const later = () => new Date(Date.now() + 2 * DAY);

    it('an open dispute waits; decided against the shop with part refunded, it counts for the reader, not the shop, and the shop has one fault', async () => {
      const admin = await world.admin('ac7');
      const { shop, reader, order, id } = await escalated('ac7-part');
      await run(later());
      expect((await readOf(reader)).handedOver).toBe(0);
      expect((await shopOf(shop)).handedOver).toBe(0);

      await http()
        .post(`/v1/admin/disputes/${id}/decision`)
        .set('Cookie', admin.cookie)
        .send({ outcome: 'REFUND_ITEMS', itemIds: [order.items[0]!.id], decidedAgainst: 'SHOP', reason: REASON })
        .expect(200);
      await run(later());
      expect(await readOf(reader)).toMatchObject({ handedOver: 1, faults: [] });
      const answer = await shopOf(shop);
      expect(answer.handedOver).toBe(0);
      expect(kinds(answer)).toEqual([['DISPUTE_LOST', 1]]);
    });

    it('refunded whole, it counts for nobody; against the reader, it counts for the shop only; bad faith from the owner’s tick', async () => {
      const admin = await world.admin('ac7-whole');
      const whole = await escalated('ac7-all');
      const against = await escalated('ac7-reader');
      const decide = (id: string, body: object) => http().post(`/v1/admin/disputes/${id}/decision`).set('Cookie', admin.cookie).send({ reason: REASON, ...body }).expect(200);
      await decide(whole.id, { outcome: 'REFUND_ALL', decidedAgainst: 'SHOP' });
      await decide(against.id, { outcome: 'NO_REFUND', decidedAgainst: 'READER', badFaith: true });
      await run(later());
      expect((await readOf(whole.reader)).handedOver).toBe(0);
      expect((await shopOf(whole.shop)).handedOver).toBe(0);
      expect(kinds(await shopOf(whole.shop))).toEqual([['DISPUTE_LOST', 1]]);
      expect((await shopOf(against.shop)).handedOver).toBe(1);
      const answer = await readOf(against.reader);
      expect(answer.handedOver).toBe(0);
      expect(kinds(answer)).toEqual([['DISPUTE_BAD_FAITH', 2]]);
    });

    it('settled by the parties, refund included: both count (a part) or nobody (all of it), and no fault', async () => {
      const part = await handedOver('ac7-settled-part', 30);
      const more = await world.order(part.shop.id, part.reader.id, { handedOverAt: ago(40 * DAY), prices: [4_000, 6_000] });
      await world.dispute(more.id, { outcome: 'REFUND_ITEMS', refundItemIds: [more.items[0]!.id] });
      const all = await handedOver('ac7-settled-all', 30);
      await world.dispute(all.order.id, { outcome: 'REFUND_ALL', refundItemIds: all.order.items.map((i) => i.id) });
      await run();
      expect(await readOf(part.reader)).toMatchObject({ handedOver: 2, faults: [] });
      expect(await shopOf(part.shop)).toMatchObject({ handedOver: 2, faults: [] });
      expect(await readOf(all.reader)).toMatchObject({ handedOver: 0, faults: [] });
      expect(await shopOf(all.shop)).toMatchObject({ handedOver: 0, faults: [] });
    });
  });

  describe('AC 8: a missed acceptance deadline', () => {
    /** Paid at 22:30, deadline 00:30 the next day, as `ORDER_ACCEPT_HOURS` = 2 gives. */
    async function night(label: string, acceptedAt: Date | null, daysAgo = 3) {
      const shop = await world.shop(label);
      const reader = await world.reader(`${label}-reader`);
      const acceptBy = douala(daysAgo, '00:30');
      const order = await world.order(shop.id, reader.id, { paidAt: douala(daysAgo + 1, '22:30'), acceptBy, acceptedAt, status: acceptedAt ? 'ACCEPTED' : 'PAID' });
      return { shop, reader, order, acceptBy };
    }

    it('accepted at 09:00: no fault; accepted at 11:00, or never: one fault of 0.5 on the shop, dated at the deadline', async () => {
      const inTime = await night('ac8-nine', douala(3, '09:00'));
      const atTen = await night('ac8-ten', douala(3, '10:00'));
      const late = await night('ac8-eleven', douala(3, '11:00'));
      const never = await night('ac8-never', null);
      await run();
      expect((await shopOf(inTime.shop)).faults).toEqual([]);
      expect((await shopOf(atTen.shop)).faults).toEqual([]);
      for (const missed of [late, never]) {
        expect((await shopOf(missed.shop)).faults).toEqual([
          { kind: 'ACCEPT_DEADLINE_MISSED', points: 0.5, orderRef: missed.order.ref, title: null, at: missed.acceptBy.toISOString(), until: aYearAfter(missed.acceptBy) },
        ]);
        expect((await readOf(missed.reader)).faults).toEqual([]);
      }
    });

    it('is judged 10 minutes after 10:00, not before', async () => {
      const never = await night('ac8-margin', null, 1);
      await run(douala(1, '10:05'));
      expect((await shopOf(never.shop)).faults).toEqual([]);
      await run(douala(1, '10:11'));
      expect((await shopOf(never.shop)).faults).toHaveLength(1);
    });

    it('none for a shop suspended at any time between the payment and 10:00; one for a suspension over before the payment', async () => {
      const meanwhile = await night('ac8-suspended', null);
      const before = await night('ac8-earlier', null);
      const line = (storeId: string, action: 'SHOP_SUSPENDED' | 'SHOP_REINSTATED', createdAt: Date) =>
        prisma.auditEntry.create({ data: { actorId: randomUUID(), action, subjectType: 'Store', subjectId: storeId, createdAt } });
      await line(meanwhile.shop.id, 'SHOP_SUSPENDED', douala(3, '01:00'));
      await line(meanwhile.shop.id, 'SHOP_REINSTATED', douala(3, '08:00'));
      await line(before.shop.id, 'SHOP_SUSPENDED', douala(9, '08:00'));
      await line(before.shop.id, 'SHOP_REINSTATED', douala(5, '08:00'));
      await run();
      expect((await shopOf(meanwhile.shop)).faults).toEqual([]);
      expect((await shopOf(before.shop)).faults).toHaveLength(1);
    });
  });

  describe('AC 9: a listing removed as misleading', () => {
    async function reported(label: string, reasons: string[]) {
      const shop = await world.shop(label);
      const copy = await world.copy(shop.id, 1, 5_000, `Titre ${label}`);
      for (const [i, reason] of reasons.entries()) {
        const reader = await world.reader(`${label}-r${i}`);
        await http().post(`/v1/listings/${copy.id}/reports`).set('Cookie', reader.cookie).send({ reason }).expect(201);
      }
      return { shop, copy };
    }
    const post = (admin: Account, path: string) => http().post(`/v1/admin/${path}`).set('Cookie', admin.cookie).send({ reason: REASON }).expect(200);

    it('removed from « Signalement » for a misleading condition or another copy’s photos: one fault of 1, whatever the number of reports; restored: voided', async () => {
      const admin = await world.admin('ac9');
      const condition = await reported('ac9-condition', ['MISLEADING_CONDITION', 'PIRATED']);
      const photos = await reported('ac9-photos', ['OTHER_COPY_PHOTOS']);
      await post(admin, `reports/${condition.copy.id}/remove`);
      await post(admin, `reports/${photos.copy.id}/remove`);
      await run();
      for (const { shop, copy } of [condition, photos]) {
        const answer = await shopOf(shop);
        expect(kinds(answer)).toEqual([['LISTING_MISLEADING', 1]]);
        expect(answer.faults[0]).toMatchObject({ title: copy.title, orderRef: null });
      }
      await post(admin, `listings/${condition.copy.id}/restore`);
      await run();
      expect((await shopOf(condition.shop)).faults).toEqual([]);
      expect((await shopOf(photos.shop)).faults).toHaveLength(1);
      expect(await prisma.reliabilityFault.findMany({ where: { storeId: condition.shop.id }, select: { voidReason: true } })).toEqual([{ voidReason: 'LISTING_RESTORED' }]);
    });

    it('removed for piracy only, or from « Catalogue », or reports dismissed: no fault', async () => {
      const admin = await world.admin('ac9-none');
      const pirated = await reported('ac9-pirated', ['PIRATED']);
      const catalogue = await reported('ac9-catalogue', []);
      const dismissed = await reported('ac9-dismissed', ['MISLEADING_CONDITION']);
      await post(admin, `reports/${pirated.copy.id}/remove`);
      await post(admin, `listings/${catalogue.copy.id}/remove`);
      await http().post(`/v1/admin/reports/${dismissed.copy.id}/dismiss`).set('Cookie', admin.cookie).send().expect(200);
      await run();
      for (const { shop } of [pirated, catalogue, dismissed]) expect((await shopOf(shop)).faults).toEqual([]);
    });

    it('restored then removed again between two runs: the first fault is voided, the second counts', async () => {
      const admin = await world.admin('ac9-again');
      const { shop, copy } = await reported('ac9-again', ['MISLEADING_CONDITION']);
      await post(admin, `reports/${copy.id}/remove`);
      await run();
      await post(admin, `listings/${copy.id}/restore`);
      const reader = await world.reader('ac9-again-second');
      await http().post(`/v1/listings/${copy.id}/reports`).set('Cookie', reader.cookie).send({ reason: 'OTHER_COPY_PHOTOS' }).expect(201);
      await post(admin, `reports/${copy.id}/remove`);
      await run();
      expect((await shopOf(shop)).faults).toHaveLength(1);
      expect((await prisma.reliabilityFault.findMany({ where: { storeId: shop.id }, orderBy: { at: 'asc' }, select: { voidReason: true } })).map((f) => f.voidReason)).toEqual(['LISTING_RESTORED', null]);
    });
  });

  describe('AC 10: once each, whatever happens to the job', () => {
    /** One shop with a counted order, a lost dispute and a missed deadline. */
    async function everything(label: string) {
      const { shop, reader } = await handedOver(label, 30);
      const other = await world.reader(`${label}-other`);
      const lost = await world.order(shop.id, other.id, { handedOverAt: ago(40 * HOUR) });
      await world.dispute(lost.id, { outcome: 'NO_REFUND', against: 'READER' });
      await world.order(shop.id, other.id, { paidAt: douala(3, '12:00'), acceptBy: douala(3, '14:00') });
      return { shop, reader, other };
    }
    const rows = async (shop: TestShop, readerAgainst: Account) => ({
      facts: await prisma.reliabilityFact.count({ where: { storeId: shop.id } }),
      faults: await prisma.reliabilityFault.count({ where: { OR: [{ storeId: shop.id }, { userId: readerAgainst.id }] } }),
    });
    const ONCE = { facts: 2, faults: 2 };

    it('run twice: each fact and fault once, unchanged', async () => {
      const { shop, reader, other } = await everything('ac10-twice');
      await run();
      expect(await rows(shop, other)).toEqual(ONCE);
      const first = await prisma.reliabilityFact.findMany({ where: { storeId: shop.id }, orderBy: { orderId: 'asc' } });
      await run(new Date(Date.now() + HOUR));
      expect(await rows(shop, other)).toEqual(ONCE);
      expect(await prisma.reliabilityFact.findMany({ where: { storeId: shop.id }, orderBy: { orderId: 'asc' } })).toEqual(first);
      expect((await readOf(reader)).handedOver).toBe(1);
      expect(captured).not.toHaveBeenCalled();
    });

    it('two instances at once: one runs, the other is skipped', async () => {
      const { shop, other } = await everything('ac10-two');
      const runs = await Promise.all([job.run(new Date(), { minHoldMs: 1_000 }), job.run(new Date(), { minHoldMs: 1_000 })]);
      expect(runs.map((r) => r.status).sort()).toEqual(['ran', 'skipped']);
      expect(await rows(shop, other)).toEqual(ONCE);
    });

    it('three passes side by side, past the cron lock: still once, by the advisory lock and the unique keys', async () => {
      const { shop, other } = await everything('ac10-passes');
      await Promise.all([job.pass(new Date()), job.pass(new Date()), job.pass(new Date())]);
      expect(await rows(shop, other)).toEqual(ONCE);
      expect(captured).not.toHaveBeenCalled();
    });

    it('one order failing leaves the others counted, is reported, and is counted at the next run', async () => {
      const failing = await handedOver('ac10-failing', 40);
      const fine = await handedOver('ac10-fine', 30);
      const verified = app.get(VerifiedPhones);
      const of = verified.of.bind(verified);
      vi.spyOn(verified, 'of').mockImplementation((pairs) => (pairs.some((pair) => pair.userId === failing.reader.id) ? Promise.reject(new Error('down')) : of(pairs)));
      await run();
      expect((await readOf(failing.reader)).handedOver).toBe(0);
      expect((await readOf(fine.reader)).handedOver).toBe(1);
      expect(captured).toHaveBeenCalledTimes(1);
      vi.restoreAllMocks();
      await run();
      expect((await readOf(failing.reader)).handedOver).toBe(1);
    });
  });

  it('AC 11: nothing before RELIABILITY_SINCE counts: not noted, and no longer read once the start moves', async () => {
    const shop = await world.shop('ac11');
    const reader = await world.reader('ac11-reader');
    const old = await world.order(shop.id, reader.id, { handedOverAt: ago(80 * DAY) });
    await world.dispute(old.id, { outcome: 'NO_REFUND', against: 'READER', at: ago(79 * DAY) });
    await world.order(shop.id, reader.id, { paidAt: douala(5, '12:00'), acceptBy: douala(5, '14:00') });
    await world.order(shop.id, reader.id, { handedOverAt: ago(30 * HOUR) });
    config.since = ago(3 * DAY);
    await run();
    expect(await prisma.reliabilityFact.count({ where: { readerId: reader.id } })).toBe(1);
    expect(await prisma.reliabilityFault.count({ where: { OR: [{ userId: reader.id }, { storeId: shop.id }] } })).toBe(0);

    // Counted while the start was earlier, then the count restarted: reads filter on it too.
    config.since = SINCE;
    // The job notes from the latest fact on: with none left, from the start again.
    await prisma.reliabilityFact.deleteMany({});
    await run();
    expect((await readOf(reader)).faults).toHaveLength(1);
    expect((await shopOf(shop)).faults).toHaveLength(1);
    expect((await readOf(reader)).handedOver + (await shopOf(shop)).handedOver).toBeGreaterThan(0);
    config.since = new Date();
    expect(await readOf(reader)).toEqual(NOTHING);
    expect(await shopOf(shop)).toEqual(NOTHING);
  });

  describe('AC 12: a deleted account', () => {
    /** A reader with one counted order at a shop, and a second order whose dispute they lost. */
    async function lost(label: string) {
      const { shop, reader } = await handedOver(label, 30);
      const second = await world.shop(`${label}-second`);
      const order = await world.order(second.id, reader.id, { handedOverAt: ago(40 * HOUR) });
      await world.dispute(order.id, { outcome: 'NO_REFUND', against: 'READER' });
      return { shop, reader };
    }
    const faultsOf = (userId: string) => prisma.reliabilityFault.count({ where: { userId } });
    const remove = async (reader: Account) => {
      await http().delete('/v1/me').set('Cookie', reader.cookie).send({ confirmation: 'SUPPRIMER', current: READER_PASS }).expect(204);
      deleted.push(reader.id);
    };

    it('deleted before the job: no fault is ever written; the shop still counts the order', async () => {
      const { shop, reader } = await lost('ac12-before');
      await remove(reader);
      await run();
      await run();
      expect(await faultsOf(reader.id)).toBe(0);
      expect((await shopOf(shop)).handedOver).toBe(1);
    });

    it('deleted after it: its faults are erased and never written again; the shop’s count does not change', async () => {
      const { shop, reader } = await lost('ac12-after');
      await run();
      expect(await faultsOf(reader.id)).toBe(1);
      expect((await shopOf(shop)).handedOver).toBe(1);
      await remove(reader);
      expect(await faultsOf(reader.id)).toBe(0);
      await run();
      expect(await faultsOf(reader.id)).toBe(0);
      expect((await shopOf(shop)).handedOver).toBe(1);
    });

    it('deleted while the job writes: the job waits for the deletion, then writes nothing', async () => {
      const { reader } = await lost('ac12-during');
      // Everything settled beforehand: the pass held below has only the faults left to write.
      await job.pass(new Date());
      await prisma.reliabilityFault.deleteMany({});
      let free!: () => void;
      const held = new Promise<void>((resolve) => (free = resolve));
      let taken!: () => void;
      const isTaken = new Promise<void>((resolve) => (taken = resolve));
      // A deletion under way: the account's row is taken, not yet committed.
      const deletion = prisma.$transaction(
        async (tx) => {
          await tx.user.update({ where: { id: reader.id }, data: { deletedAt: new Date() } });
          taken();
          await held;
        },
        { timeout: 30_000 },
      );
      await isTaken;
      const pass = job.pass(new Date());
      await vi.waitFor(
        async () => {
          const waiting = await prisma.$queryRaw<unknown[]>`SELECT 1 FROM pg_stat_activity WHERE "datname" = current_database() AND cardinality(pg_blocking_pids("pid")) > 0`;
          expect(waiting.length).toBeGreaterThan(0);
        },
        { timeout: 20_000, interval: 50 },
      );
      free();
      await Promise.all([deletion, pass]);
      deleted.push(reader.id);
      expect(await faultsOf(reader.id)).toBe(0);
    }, 60_000);
  });
});
