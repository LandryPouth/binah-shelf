import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { CRON_LOCK } from '../src/common/cron-lock.js';
import { DisputeSweeps, OwnerDisputes } from '../src/disputes/public/index.js';
import { AccountDeletionHooks } from '../src/identity/public/index.js';
import { OrderPayments } from '../src/orders/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cartWorld } from './fixtures/cart-world.js';
import { proveSecondFactor } from './fixtures/second-factor.js';

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'disputes-admin-e2e-';
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const TEXT = 'La couverture est déchirée et il manque des pages.';
const REASON = 'Les photos de la lectrice montrent les pages manquantes.';

/** A test that waits for a job's lock: held up to 30 s by another run, tried again for 40 s (the default limit is 20 s). */
const LOCK_WAIT_MS = 60_000;

/**
 * Story 09-05, « Litiges » on the guichet: the owner sees only the disputes escalated by a party or by
 * the system (09-04's sweep), reads one with its thread, its books and each party's counts, and records
 * one decision with a reason, journaled; both parties see it. Nothing moves money.
 */
describe('disputes for the owner (story 09-05)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let payments: OrderPayments;
  const world = cartWorld(PREFIX, () => app, () => prisma);
  const { http } = world;
  const orderIds: string[] = [];
  const adminIds: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    payments = app.get(OrderPayments);
  });

  afterAll(async () => {
    const disputes = await prisma.dispute.findMany({ where: { orderId: { in: orderIds } }, select: { id: true } });
    await prisma.notification.deleteMany({ where: { refType: 'Dispute', refId: { in: disputes.map((d) => d.id) } } });
    await prisma.dispute.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.auditEntry.deleteMany({ where: { OR: [{ subjectType: 'Order', subjectId: { in: orderIds } }, { actorId: { in: adminIds } }] } });
    await world.cleanUp();
    await app.close();
  });

  async function sellerShop(label: string) {
    const owner = await world.reader(`owner-${label}`);
    await prisma.user.update({ where: { id: owner.id }, data: { role: 'SELLER', emailVerifiedAt: new Date() } });
    const shop = await world.shop(`Page 237 ${label}`);
    await prisma.store.update({ where: { id: shop.id }, data: { ownerId: owner.id, reviewedAt: new Date(), reviewedById: owner.id } });
    return { owner, shop };
  }

  async function adminAccount(label: string) {
    const admin = await world.reader(`admin-${label}`);
    await prisma.user.update({ where: { id: admin.id }, data: { role: 'ADMIN', emailVerifiedAt: new Date() } });
    await proveSecondFactor(prisma, admin.id);
    adminIds.push(admin.id);
    return admin;
  }

  /** A paid order of `books` copies, handed over `ago` ms ago. */
  async function order(storeId: string, reader: { cookie: string }, books: number, ago = HOUR) {
    for (let i = 0; i < books; i++) {
      const copy = await world.copy(storeId, 2, 4500 + i * 500, `Livre ${i + 1} ${randomUUID().slice(0, 6)}`);
      await http().put(`/v1/cart/items/${copy.id}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    }
    const ref = (await world.orderPickup(reader.cookie).expect(201)).body.ref as string;
    const { id } = await prisma.order.findUniqueOrThrow({ where: { ref }, select: { id: true } });
    orderIds.push(id);
    expect((await payments.markPaid(id)).ok).toBe(true);
    const at = new Date(Date.now() - ago);
    await prisma.order.update({ where: { id }, data: { status: 'HANDED_OVER', acceptedAt: new Date(at.getTime() - DAY), readyAt: new Date(at.getTime() - HOUR), handedOverAt: at } });
    const items = await prisma.orderItem.findMany({ where: { orderId: id }, orderBy: { id: 'asc' }, select: { id: true } });
    return { ref, id, items };
  }

  const open = (cookie: string, ref: string, body: object = { reason: 'MISSING_BOOK', text: TEXT }) => http().post(`/v1/orders/${ref}/dispute`).set('Cookie', cookie).send(body).expect(201);
  const disputeOf = (orderId: string) => prisma.dispute.findFirstOrThrow({ where: { orderId }, orderBy: { openedAt: 'desc' } });
  /** Moves the dispute's opening back by `ms` (the server's clock decides). */
  const age = (orderId: string, ms: number) => prisma.$executeRaw`UPDATE "Dispute" SET "openedAt" = "openedAt" - ${ms} * interval '1 millisecond' WHERE "orderId" = ${orderId}::uuid`;
  const journal = (orderId: string, action: string) => prisma.auditEntry.findMany({ where: { subjectType: 'Order', subjectId: orderId, action } });
  const owner = (cookie: string) => ({
    list: () => http().get('/v1/admin/disputes').set('Cookie', cookie),
    count: () => http().get('/v1/admin/disputes/count').set('Cookie', cookie),
    read: (id: string) => http().get(`/v1/admin/disputes/${id}`).set('Cookie', cookie),
    decide: (id: string, body: object) => http().post(`/v1/admin/disputes/${id}/decision`).set('Cookie', cookie).send(body),
  });
  /** Runs the sweep; another file's app may hold the lock for its own run: tried again once free. */
  async function sweep(now = new Date()) {
    let run = await app.get(DisputeSweeps).run(now, { minHoldMs: 0 });
    for (let attempt = 0; attempt < 8 && run.status === 'skipped'; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 5_000));
      run = await app.get(DisputeSweeps).run(now, { minHoldMs: 0 });
    }
    expect(run.status).toBe('ran');
  }

  it('AC1: « Litiges » lists a dispute escalated by the reader and one open for 4 days (escalated by « Système », journaled), not one the parties resolved', async () => {
    const { owner: shopOwner, shop } = await sellerShop('ac1');
    const aicha = await world.reader('ac1-aicha');
    const admin = await adminAccount('ac1');

    const byReader = await order(shop.id, aicha, 1);
    await open(aicha.cookie, byReader.ref);
    await age(byReader.id, 25 * HOUR);
    await http().post(`/v1/orders/${byReader.ref}/dispute/escalate`).set('Cookie', aicha.cookie).send().expect(200);
    // Messages still go in once escalated: a long one, shown cut to 140 characters in the row.
    const long = `${'Le colis est arrivé ouvert et le livre abîmé, '.repeat(5)}fin.`;
    await http().post(`/v1/orders/${byReader.ref}/dispute/messages`).set('Cookie', aicha.cookie).send({ text: long }).expect(200);

    const stale = await order(shop.id, aicha, 1);
    await open(aicha.cookie, stale.ref);
    await http().post(`/v1/seller/orders/${stale.ref}/dispute/messages`).set('Cookie', shopOwner.cookie).send({ text: 'Nous regardons le colis tout de suite.' }).expect(200);
    await age(stale.id, 4 * DAY);

    const settled = await order(shop.id, aicha, 1);
    await open(aicha.cookie, settled.ref);
    await http().post(`/v1/orders/${settled.ref}/dispute/resolve`).set('Cookie', aicha.cookie).send().expect(200);

    await sweep();
    const list = (await owner(admin.cookie).list().expect(200)).body;
    const ids = list.items.map((row: { id: string }) => row.id);
    const [readerOne, staleOne, settledOne] = [await disputeOf(byReader.id), await disputeOf(stale.id), await disputeOf(settled.id)];
    expect(ids).toEqual(expect.arrayContaining([readerOne.id, staleOne.id]));
    expect(ids).not.toContain(settledOne.id);
    expect(list.total).toBeGreaterThanOrEqual(2);
    const row = list.items.find((item: { id: string }) => item.id === staleOne.id);
    expect(row).toMatchObject({ orderRef: stale.ref, storeName: shop.name, reason: 'MISSING_BOOK', escalatedBy: 'SYSTEM' });
    // The last thing said: the system's step, after the shop's message.
    expect(row.lastMessage).toMatchObject({ side: 'SYSTEM', kind: 'ESCALATED' });
    expect(list.items.find((item: { id: string }) => item.id === readerOne.id)).toMatchObject({ escalatedBy: 'READER' });
    // Oldest escalation first: the reader's (escalated before the sweep ran) comes before the system's.
    expect(ids.indexOf(readerOne.id)).toBeLessThan(ids.indexOf(staleOne.id));
    const rows = list.items as Array<{ escalatedAt: string }>;
    expect(rows.map((item) => item.escalatedAt)).toEqual(rows.map((item) => item.escalatedAt).sort());
    const readerRow = list.items.find((item: { id: string }) => item.id === readerOne.id);
    expect(readerRow.lastMessage).toMatchObject({ side: 'READER', kind: 'MESSAGE', text: Array.from(long).slice(0, 140).join('') });
    expect(Array.from(long).length).toBeGreaterThan(140);
    // The desk's sentence counts them without reading the rows.
    expect((await owner(admin.cookie).count().expect(200)).body).toEqual({ total: list.total });
    expect(await journal(stale.id, 'DISPUTE_ESCALATED')).toHaveLength(1);
    expect((await journal(stale.id, 'DISPUTE_ESCALATED'))[0]!.after).toMatchObject({ escalatedBy: 'SYSTEM' });
  }, LOCK_WAIT_MS);

  it('AC2: « Rembourser ces livres » on 1 book of 3: DECIDED, REFUND_ITEMS, decidedAgainst SHOP, one DISPUTE_DECIDED line with before/after and the reason, both parties see it and are told, no money moves', async () => {
    const { owner: shopOwner, shop } = await sellerShop('ac2');
    const aicha = await world.reader('ac2-aicha');
    const admin = await adminAccount('ac2');
    const o = await order(shop.id, aicha, 3);
    const line = o.items[1]!;
    await open(aicha.cookie, o.ref, { reason: 'MISSING_BOOK', text: TEXT, itemIds: [line.id] });
    await age(o.id, 25 * HOUR);
    await http().post(`/v1/orders/${o.ref}/dispute/escalate`).set('Cookie', aicha.cookie).send().expect(200);
    const { id } = await disputeOf(o.id);
    const before = await prisma.order.findUniqueOrThrow({ where: { id: o.id } });

    const detail = (await owner(admin.cookie).read(id).expect(200)).body;
    expect(detail).toMatchObject({ id, orderRef: o.ref, storeName: shop.name, status: 'ESCALATED', itemIds: [line.id] });
    expect(detail.items).toHaveLength(3);
    // Story 15-15: the owner reads each book's language as ordered.
    expect(detail.items.map((item: { language: string | null }) => item.language)).toEqual(['fr', 'fr', 'fr']);
    expect(detail.entries.map((entry: { kind: string }) => entry.kind)).toEqual(['OPENED', 'ESCALATED']);
    expect(detail.history).toEqual({ reader: { opened: 1, refunded: 0, decidedAgainst: 0 }, shop: { received: 1, refunded: 0, decidedAgainst: 0 } });

    const decided = (await owner(admin.cookie).decide(id, { outcome: 'REFUND_ITEMS', itemIds: [line.id], decidedAgainst: 'SHOP', reason: REASON }).expect(200)).body;
    expect(decided).toMatchObject({ status: 'DECIDED', outcome: 'REFUND_ITEMS', refundItemIds: [line.id], decidedAgainst: 'SHOP', decisionReason: REASON });
    const row = await disputeOf(o.id);
    expect(row).toMatchObject({ status: 'DECIDED', outcome: 'REFUND_ITEMS', refundItemIds: [line.id], outcomeBy: 'OWNER', decidedAgainst: 'SHOP', decidedById: admin.id, decisionReason: REASON });
    expect(row.decidedAt).toEqual(row.resolvedAt);

    const lines = await journal(o.id, 'DISPUTE_DECIDED');
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ actorId: admin.id, reason: REASON, before: { disputeId: id, status: 'ESCALATED', outcome: null } });
    expect(lines[0]!.after).toMatchObject({ disputeId: id, status: 'DECIDED', outcome: 'REFUND_ITEMS', refundItemIds: [line.id], decidedAgainst: 'SHOP' });

    // Both parties see the decision, never whom it went against.
    for (const view of [
      (await http().get(`/v1/orders/${o.ref}/dispute`).set('Cookie', aicha.cookie).expect(200)).body,
      (await http().get(`/v1/seller/orders/${o.ref}/dispute`).set('Cookie', shopOwner.cookie).expect(200)).body,
    ]) {
      expect(view.dispute).toMatchObject({ status: 'DECIDED', outcome: 'REFUND_ITEMS', outcomeBy: 'OWNER', refundItemIds: [line.id], decisionReason: REASON });
      expect(view.dispute.entries.at(-1)).toMatchObject({ side: 'OWNER', kind: 'DECIDED', itemIds: [line.id] });
      expect(JSON.stringify(view)).not.toMatch(/decidedAgainst|decidedById/);
    }
    const told = await prisma.notification.findMany({ where: { refType: 'Dispute', refId: id, kind: 'DISPUTE_DECIDED' }, select: { userId: true } });
    expect(told.map((n) => n.userId).sort()).toEqual([aicha.id, shopOwner.id].sort());
    // The message: the ref and each party's own page, in their language; never the reason.
    const messages = app.get(OwnerDisputes);
    for (const language of ['fr', 'en'] as const) {
      const toReader = await messages.decidedMessage(id, language, aicha.id);
      const toShop = await messages.decidedMessage(id, language, shopOwner.id);
      expect(toReader).toEqual([o.ref, expect.stringMatching(new RegExp(`/${language}/orders/${o.ref}$`))]);
      expect(toShop).toEqual([o.ref, expect.stringMatching(new RegExp(`/${language}/seller/orders/${o.ref}$`))]);
      expect(JSON.stringify([toReader, toShop])).not.toContain(REASON);
    }
    // Nothing about money: the order row is as it was (no ledger exists before epic 08).
    expect(await prisma.order.findUniqueOrThrow({ where: { id: o.id } })).toEqual(before);
  });

  it('AC3: a dispute the shop left unanswered 48 h: the job escalates it by « Système », journaled, and it is listed', async () => {
    const { shop } = await sellerShop('ac3');
    const reading = await world.reader('ac3-reader');
    const admin = await adminAccount('ac3');
    const o = await order(shop.id, reading, 1);
    await open(reading.cookie, o.ref);
    await age(o.id, 48 * HOUR + 1000);
    await sweep();
    const dispute = await disputeOf(o.id);
    expect(dispute).toMatchObject({ status: 'ESCALATED', escalatedBy: 'SYSTEM' });
    expect(await journal(o.id, 'DISPUTE_ESCALATED')).toHaveLength(1);
    const ids = (await owner(admin.cookie).list().expect(200)).body.items.map((row: { id: string }) => row.id);
    expect(ids).toContain(dispute.id);
  }, LOCK_WAIT_MS);

  it('AC4: a decided dispute decided again: 409 DISPUTE_ALREADY_DECIDED, nothing written; and the other refusals of a decision', async () => {
    const { owner: shopOwner, shop } = await sellerShop('ac4');
    const aicha = await world.reader('ac4-aicha');
    const admin = await adminAccount('ac4');
    const o = await order(shop.id, aicha, 2);
    await open(aicha.cookie, o.ref, { reason: 'CODE_CONTESTED', text: TEXT });
    const { id, itemIds } = await disputeOf(o.id);
    const as = owner(admin.cookie);

    // Incoherent: a refund against the reader, no refund against the shop, lines with no refund, a line outside the order.
    for (const body of [
      { outcome: 'REFUND_ALL', decidedAgainst: 'READER', reason: REASON },
      { outcome: 'NO_REFUND', decidedAgainst: 'SHOP', reason: REASON },
      { outcome: 'NO_REFUND', itemIds: [itemIds[0]], decidedAgainst: 'READER', reason: REASON },
      { outcome: 'REFUND_ITEMS', itemIds: [randomUUID()], decidedAgainst: 'SHOP', reason: REASON },
      { outcome: 'REFUND_ITEMS', itemIds: [itemIds[0], itemIds[0]], decidedAgainst: 'SHOP', reason: REASON },
    ])
      expect((await as.decide(id, body).expect(400)).body.error.code).toBe('DISPUTE_DECISION_INVALID');
    // The reason: 10 to 500 characters, no hidden character; an unknown outcome or side.
    for (const body of [
      { outcome: 'NO_REFUND', decidedAgainst: 'NONE', reason: 'court' },
      { outcome: 'NO_REFUND', decidedAgainst: 'NONE', reason: 'x'.repeat(501) },
      { outcome: 'NO_REFUND', decidedAgainst: 'NONE', reason: `Une raison​ assez longue.` },
      { outcome: 'NO_REFUND', decidedAgainst: 'NONE' },
      { outcome: 'PARTIAL', decidedAgainst: 'NONE', reason: REASON },
      { outcome: 'NO_REFUND', decidedAgainst: 'BOTH', reason: REASON },
    ])
      expect((await as.decide(id, body).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    expect((await as.decide(randomUUID(), { outcome: 'NO_REFUND', decidedAgainst: 'NONE', reason: REASON }).expect(404)).body.error.code).toBe('DISPUTE_NOT_FOUND');
    expect((await as.read('not-a-uuid').expect(404)).body.error.code).toBe('DISPUTE_NOT_FOUND');

    await as.decide(id, { outcome: 'NO_REFUND', decidedAgainst: 'READER', reason: REASON }).expect(200);
    const again = await as.decide(id, { outcome: 'REFUND_ALL', decidedAgainst: 'SHOP', reason: 'Je change d’avis après relecture.' }).expect(409);
    expect(again.body.error.code).toBe('DISPUTE_ALREADY_DECIDED');
    expect(await disputeOf(o.id)).toMatchObject({ outcome: 'NO_REFUND', decidedAgainst: 'READER', refundItemIds: [] });
    expect(await journal(o.id, 'DISPUTE_DECIDED')).toHaveLength(1);
    // The parties cannot write on a decided dispute (09-04's DISPUTE_CLOSED); the order takes no new dispute.
    expect((await http().post(`/v1/seller/orders/${o.ref}/dispute/messages`).set('Cookie', shopOwner.cookie).send({ text: TEXT }).expect(409)).body.error.code).toBe('DISPUTE_CLOSED');

    // A dispute the parties are still settling: not the owner's to decide.
    const between = await order(shop.id, aicha, 1);
    await open(aicha.cookie, between.ref);
    const open1 = await disputeOf(between.id);
    expect((await as.decide(open1.id, { outcome: 'NO_REFUND', decidedAgainst: 'NONE', reason: REASON }).expect(409)).body.error.code).toBe('DISPUTE_NOT_ESCALATED');
    // A dispute the parties settled: not the owner's either.
    await http().post(`/v1/orders/${between.ref}/dispute/resolve`).set('Cookie', aicha.cookie).send().expect(200);
    expect((await disputeOf(between.id)).status).toBe('RESOLVED');
    expect((await as.decide(open1.id, { outcome: 'NO_REFUND', decidedAgainst: 'NONE', reason: REASON }).expect(409)).body.error.code).toBe('DISPUTE_NOT_ESCALATED');
    expect(await journal(between.id, 'DISPUTE_DECIDED')).toHaveLength(0);

    // Two decisions at once: one goes through.
    const twice = await order(shop.id, aicha, 1);
    await open(aicha.cookie, twice.ref, { reason: 'CODE_CONTESTED', text: TEXT });
    const raced = await disputeOf(twice.id);
    const answers = await Promise.all([1, 2].map(() => as.decide(raced.id, { outcome: 'NO_REFUND', decidedAgainst: 'NONE', reason: REASON })));
    expect(answers.map((res) => res.status).sort((a, b) => a - b)).toEqual([200, 409]);
    expect(answers.find((res) => res.status === 409)!.body.error.code).toBe('DISPUTE_ALREADY_DECIDED');
    expect(await journal(twice.id, 'DISPUTE_DECIDED')).toHaveLength(1);
  });

  it('story 18-01: bad faith goes with a side, is kept on the dispute and in the journal, and the parties never read it', async () => {
    const against = await escalatedFor('bad-faith');
    const as = owner(against.admin.cookie);
    // With « sans suite » there is no side to hold it against; a word is not a boolean.
    expect((await as.decide(against.id, { outcome: 'NO_REFUND', decidedAgainst: 'NONE', reason: REASON, badFaith: true }).expect(400)).body.error.code).toBe('DISPUTE_DECISION_INVALID');
    expect((await as.decide(against.id, { outcome: 'NO_REFUND', decidedAgainst: 'READER', reason: REASON, badFaith: 'yes' }).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    expect(await disputeOf(against.o.id)).toMatchObject({ status: 'ESCALATED', badFaith: false });
    expect(await journal(against.o.id, 'DISPUTE_DECIDED')).toHaveLength(0);

    // The owner reads the tick back, on the answer and on the dispute read again.
    expect((await as.decide(against.id, { outcome: 'NO_REFUND', decidedAgainst: 'READER', reason: REASON, badFaith: true }).expect(200)).body.badFaith).toBe(true);
    expect((await http().get(`/v1/admin/disputes/${against.id}`).set('Cookie', against.admin.cookie).expect(200)).body.badFaith).toBe(true);
    expect(await disputeOf(against.o.id)).toMatchObject({ status: 'DECIDED', decidedAgainst: 'READER', badFaith: true });
    expect((await journal(against.o.id, 'DISPUTE_DECIDED'))[0]!.after).toMatchObject({ decidedAgainst: 'READER', badFaith: true });
    for (const view of [
      (await http().get(`/v1/orders/${against.o.ref}/dispute`).set('Cookie', against.aicha.cookie).expect(200)).body,
      (await http().get(`/v1/seller/orders/${against.o.ref}/dispute`).set('Cookie', against.shopOwner.cookie).expect(200)).body,
    ])
      expect(JSON.stringify(view)).not.toMatch(/badFaith/);

    // Left out: false, on the row and in the journal.
    const plain = await escalatedFor('no-bad-faith');
    expect((await owner(plain.admin.cookie).decide(plain.id, { outcome: 'REFUND_ALL', decidedAgainst: 'SHOP', reason: REASON }).expect(200)).body.badFaith).toBe(false);
    expect(await disputeOf(plain.o.id)).toMatchObject({ badFaith: false });
    expect((await journal(plain.o.id, 'DISPUTE_DECIDED'))[0]!.after).toMatchObject({ badFaith: false });
  });

  /** An escalated dispute (CODE_CONTESTED escalates at once) on a 1-book order of a fresh shop and reader. */
  async function escalatedFor(label: string) {
    const { owner: shopOwner, shop } = await sellerShop(label);
    const aicha = await world.reader(`${label}-aicha`);
    const admin = await adminAccount(label);
    const o = await order(shop.id, aicha, 1);
    await open(aicha.cookie, o.ref, { reason: 'CODE_CONTESTED', text: TEXT });
    const { id, status } = await disputeOf(o.id);
    expect(status).toBe('ESCALATED');
    return { shopOwner, shop, aicha, admin, o, id };
  }
  const toldOf = async (id: string) =>
    (await prisma.notification.findMany({ where: { refType: 'Dispute', refId: id, kind: 'DISPUTE_DECIDED' }, select: { userId: true } })).map((n) => n.userId).sort();

  it('review 09-05 round 2: a reader whose account is gone is not told; the shop still is; the decision is recorded', async () => {
    const { shopOwner, aicha, admin, o, id } = await escalatedFor('gone');
    // The reader's account deleted: the hooks the account deletion runs (disputes' forgetAccount detaches the dispute).
    await prisma.$transaction((tx) => app.get(AccountDeletionHooks).run(tx, aicha.id));
    await owner(admin.cookie).decide(id, { outcome: 'NO_REFUND', decidedAgainst: 'NONE', reason: REASON }).expect(200);
    expect(await disputeOf(o.id)).toMatchObject({ status: 'DECIDED', outcome: 'NO_REFUND', decidedAgainst: 'NONE', decidedById: admin.id });
    expect(await journal(o.id, 'DISPUTE_DECIDED')).toHaveLength(1);
    expect(await toldOf(id)).toEqual([shopOwner.id]);
  });

  it('review 09-05 round 2, requirement 3: the detail holds the listing photo beside the copy, a handover confirmed by Binah Shelf, « Compte supprimé » and the reader’s counts at 0 once the account is gone', async () => {
    const { aicha, admin, o, id } = await escalatedFor('detail');
    const photo = 'https://res.cloudinary.com/binah-test/image/upload/v1/listings/detail-e2e.jpg';
    await prisma.orderItem.update({ where: { id: o.items[0]!.id }, data: { photoUrl: photo } });
    await prisma.order.update({ where: { id: o.id }, data: { handedOverByAdmin: true } });
    const before = (await owner(admin.cookie).read(id).expect(200)).body;
    expect(before.items[0]).toMatchObject({ id: o.items[0]!.id, photoUrl: photo });
    expect(before.order).toMatchObject({ status: 'HANDED_OVER', handedOverByAdmin: true });
    expect(before.readerName).not.toBeNull();
    expect(before.history.reader.opened).toBe(1);

    await prisma.$transaction((tx) => app.get(AccountDeletionHooks).run(tx, aicha.id));
    const after = (await owner(admin.cookie).read(id).expect(200)).body;
    expect(after.readerName).toBeNull();
    expect(after.history.reader).toEqual({ opened: 0, refunded: 0, decidedAgainst: 0 });
  });

  it('review 09-05 round 2: a suspended shop is not told; the reader still is', async () => {
    const { shop, aicha, admin, o, id } = await escalatedFor('suspended');
    await prisma.store.update({ where: { id: shop.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } });
    await owner(admin.cookie).decide(id, { outcome: 'NO_REFUND', decidedAgainst: 'NONE', reason: REASON }).expect(200);
    expect(await journal(o.id, 'DISPUTE_DECIDED')).toHaveLength(1);
    expect(await toldOf(id)).toEqual([aicha.id]);
  });

  it('review 09-05 round 2: a shop without an owner: only the reader is told', async () => {
    const { shop, aicha, admin, o, id } = await escalatedFor('ownerless');
    await prisma.store.update({ where: { id: shop.id }, data: { ownerId: null } });
    await owner(admin.cookie).decide(id, { outcome: 'NO_REFUND', decidedAgainst: 'NONE', reason: REASON }).expect(200);
    expect(await journal(o.id, 'DISPUTE_DECIDED')).toHaveLength(1);
    expect(await toldOf(id)).toEqual([aicha.id]);
  });

  it('an admin never decides a dispute on an order they bought or whose shop they own: 409 OWN_ORDER', async () => {
    const { shop } = await sellerShop('own');
    const admin = await adminAccount('own');
    const o = await order(shop.id, admin, 1);
    await open(admin.cookie, o.ref, { reason: 'CODE_CONTESTED', text: TEXT });
    const { id } = await disputeOf(o.id);
    expect((await owner(admin.cookie).decide(id, { outcome: 'REFUND_ALL', decidedAgainst: 'SHOP', reason: REASON }).expect(409)).body.error.code).toBe('OWN_ORDER');
    expect(await disputeOf(o.id)).toMatchObject({ status: 'ESCALATED', decidedAt: null });

    // An admin who owns the order's shop: refused the same way.
    const { owner: shopAdmin, shop: adminShop } = await sellerShop('own-shop');
    await prisma.user.update({ where: { id: shopAdmin.id }, data: { role: 'ADMIN' } });
    await proveSecondFactor(prisma, shopAdmin.id);
    adminIds.push(shopAdmin.id);
    const buyer = await world.reader('own-shop-buyer');
    const theirs = await order(adminShop.id, buyer, 1);
    await open(buyer.cookie, theirs.ref, { reason: 'CODE_CONTESTED', text: TEXT });
    const contested = await disputeOf(theirs.id);
    expect((await owner(shopAdmin.cookie).decide(contested.id, { outcome: 'NO_REFUND', decidedAgainst: 'NONE', reason: REASON }).expect(409)).body.error.code).toBe('OWN_ORDER');
    expect(await disputeOf(theirs.id)).toMatchObject({ status: 'ESCALATED', decidedAt: null });
    expect(await journal(theirs.id, 'DISPUTE_DECIDED')).toHaveLength(0);
  });

  it('AC5: a reader or a shop on the admin dispute routes is refused (the guichet answers 404 NOT_FOUND to anyone but a confirmed admin, story 10-07); nothing changes', async () => {
    const { owner: shopOwner, shop } = await sellerShop('ac5');
    const aicha = await world.reader('ac5-aicha');
    const o = await order(shop.id, aicha, 1);
    await open(aicha.cookie, o.ref, { reason: 'CODE_CONTESTED', text: TEXT });
    const { id } = await disputeOf(o.id);
    // The story says 403; since 10-07 the guichet hides itself: 404 NOT_FOUND, stricter than a 403 that would say it exists.
    for (const cookie of [aicha.cookie, shopOwner.cookie]) {
      expect((await owner(cookie).list().expect(404)).body.error.code).toBe('NOT_FOUND');
      expect((await owner(cookie).read(id).expect(404)).body.error.code).toBe('NOT_FOUND');
      expect((await owner(cookie).decide(id, { outcome: 'REFUND_ALL', decidedAgainst: 'SHOP', reason: REASON }).expect(404)).body.error.code).toBe('NOT_FOUND');
    }
    expect((await http().get('/v1/admin/disputes').expect(404)).body.error.code).toBe('NOT_FOUND');
    expect((await http().post(`/v1/admin/disputes/${id}/decision`).send({ outcome: 'REFUND_ALL', decidedAgainst: 'SHOP', reason: REASON }).expect(404)).body.error.code).toBe('NOT_FOUND');
    // An admin whose session has not given its second factor (story 10-07): 403.
    const fresh = await world.reader('ac5-admin-no-2fa');
    await prisma.user.update({ where: { id: fresh.id }, data: { role: 'ADMIN', emailVerifiedAt: new Date() } });
    adminIds.push(fresh.id);
    expect((await owner(fresh.cookie).decide(id, { outcome: 'REFUND_ALL', decidedAgainst: 'SHOP', reason: REASON }).expect(403)).body.error.code).toBe('SECOND_FACTOR_REQUIRED');
    expect(await disputeOf(o.id)).toMatchObject({ status: 'ESCALATED', decidedAt: null });
    expect(await journal(o.id, 'DISPUTE_DECIDED')).toHaveLength(0);
  });

  it('AC6: two instances start the escalation job at once: one runs, each dispute is escalated once', async () => {
    const { shop } = await sellerShop('ac6');
    const reading = await world.reader('ac6-reader');
    const silent = await order(shop.id, reading, 1);
    await open(reading.cookie, silent.ref);
    await age(silent.id, 48 * HOUR + 1000);
    expect(CRON_LOCK.DISPUTE_ESCALATION_SWEEP).toBeDefined();
    const sweeps = app.get(DisputeSweeps);
    let runs = await Promise.all([sweeps.run(new Date(), { minHoldMs: 500 }), sweeps.run(new Date(), { minHoldMs: 500 })]);
    for (let attempt = 0; attempt < 8 && runs.every((run) => run.status === 'skipped'); attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 5_000));
      runs = await Promise.all([sweeps.run(new Date(), { minHoldMs: 500 }), sweeps.run(new Date(), { minHoldMs: 500 })]);
    }
    expect(runs.map((run) => run.status).sort()).toEqual(['ran', 'skipped']);
    expect(await disputeOf(silent.id)).toMatchObject({ status: 'ESCALATED', escalatedBy: 'SYSTEM' });
    expect(await journal(silent.id, 'DISPUTE_ESCALATED')).toHaveLength(1);
    expect(await prisma.disputeMessage.count({ where: { dispute: { orderId: silent.id }, kind: 'ESCALATED' } })).toBe(1);
  }, LOCK_WAIT_MS);

  it('the counts over 12 months: the reader’s disputes opened, refunded, decided against them; the shop’s received, refunded, decided against it', async () => {
    const { owner: shopOwner, shop } = await sellerShop('history');
    const reading = await world.reader('history-reader');
    const admin = await adminAccount('history');
    // One the shop refunded, one decided against the reader, one more than a year old (not counted).
    const refunded = await order(shop.id, reading, 1);
    await open(reading.cookie, refunded.ref);
    await http().post(`/v1/seller/orders/${refunded.ref}/dispute/refund`).set('Cookie', shopOwner.cookie).send({ itemIds: [refunded.items[0]!.id] }).expect(200);
    const against = await order(shop.id, reading, 1);
    await open(reading.cookie, against.ref, { reason: 'CODE_CONTESTED', text: TEXT });
    await owner(admin.cookie).decide((await disputeOf(against.id)).id, { outcome: 'NO_REFUND', decidedAgainst: 'READER', reason: REASON }).expect(200);
    const old = await order(shop.id, reading, 1);
    await open(reading.cookie, old.ref);
    await age(old.id, 400 * DAY);
    // The one on screen.
    const now = await order(shop.id, reading, 1);
    await open(reading.cookie, now.ref, { reason: 'CODE_CONTESTED', text: TEXT });
    const detail = (await owner(admin.cookie).read((await disputeOf(now.id)).id).expect(200)).body;
    expect(detail.history).toEqual({ reader: { opened: 3, refunded: 1, decidedAgainst: 1 }, shop: { received: 3, refunded: 1, decidedAgainst: 0 } });
  });
});
