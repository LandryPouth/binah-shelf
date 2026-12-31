import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import type { ListingStatus, StoreStatus } from '../src/generated/prisma/enums.js';
import { STOCK_HOLD_SWEEP_JOB, StockHolds, type ReserveRequest } from '../src/inventory/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createWork } from './fixtures/works.js';
import { TERMS_VERSION } from '../src/identity/public/index.js';

/** Everything this file creates starts with this prefix and is deleted by it. */
const PREFIX = 'e2e-holds-';
const PASS = 'lecture8';
const PROOF = process.env.EDGE_PROXY_SECRET!;

let ipCount = 0;
const nextIp = () => `10.52.${Math.floor(++ipCount / 250)}.${ipCount % 250}`;

function cookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown;
  const all = Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  return all.map((c) => c.split(';')[0]).join('; ');
}

/** A word no other row holds, so a search for it finds only this file's book. */
const uniqueWord = () => `H${randomUUID().replace(/-/g, '')}`;
const MINUTE = 60_000;

describe('holds for a checkout: inventory/public StockHolds (story 05-02)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let holds: StockHolds;
  /** Each test's clock: holds are made at the real time, so the real sweep never ends one early. */
  let t0: Date;
  const at = (minutes: number) => new Date(t0.getTime() + minutes * MINUTE);
  let ip = nextIp();
  const http = () => {
    const agent = request(app.getHttpServer());
    const as = <T extends request.Test>(test: T) => test.set('x-binah-client-ip', ip).set('x-binah-edge', PROOF);
    return { get: (url: string) => as(agent.get(url)), post: (url: string) => as(agent.post(url)) };
  };
  const owners: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    holds = app.get(StockHolds);
  });

  beforeEach(() => {
    ip = nextIp();
    t0 = new Date();
  });

  afterAll(async () => {
    const stores = await prisma.store.findMany({ where: { slug: { startsWith: PREFIX } }, select: { id: true } });
    const storeIds = stores.map((s) => s.id);
    const books = await prisma.book.findMany({ where: { slug: { startsWith: PREFIX } }, select: { id: true } });
    const bookIds = books.map((b) => b.id);
    // Holds and movements go with their copies (cascade).
    await prisma.listing.deleteMany({ where: { OR: [{ storeId: { in: storeIds } }, { bookId: { in: bookIds } }] } });
    await prisma.bookEdition.deleteMany({ where: { bookId: { in: bookIds } } });
    await prisma.book.deleteMany({ where: { id: { in: bookIds } } });
    await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
    const users = await prisma.user.findMany({ where: { id: { in: owners } }, select: { id: true } });
    const userIds = users.map((u) => u.id);
    await prisma.auditEntry.deleteMany({ where: { actorId: { in: userIds } } });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  /** A SELLER account owning a shop in `status`, signed in. */
  async function seller(label: string, status: StoreStatus = 'APPROVED') {
    const email = `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
    const res = await http().post('/v1/auth/register').send({ name: label, email, password: PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
    const user = await prisma.user.update({ where: { email }, data: { role: 'SELLER' }, select: { id: true } });
    owners.push(user.id);
    const store = await prisma.store.create({
      data: {
        slug: `${PREFIX}${label}-${randomUUID().slice(0, 8)}`,
        name: `Boutique ${label}`,
        district: 'Bastos',
        ownerId: user.id,
        status,
        ...(status === 'APPROVED' && { reviewedAt: new Date(), reviewedById: user.id }),
        ...(status === 'PENDING' && { submittedAt: new Date() }),
      },
    });
    return { id: user.id, cookie: cookieHeader(res), store };
  }

  /** A copy of a new work in `storeId` (a fixture, outside `src/`). */
  async function copy(storeId: string, quantity: number, status: ListingStatus = 'PUBLISHED') {
    const word = uniqueWord();
    const slug = `${PREFIX}${randomUUID().slice(0, 8)}`;
    const book = await createWork(prisma, { slug, title: `Petit Pays ${word}`, author: 'Gaël Faye' });
    const listing = await prisma.listing.create({
      data: { bookId: book.id, editionId: book.editionId, storeId, condition: 'NEW', priceXaf: 5500, quantity, status, publishedAt: status === 'DRAFT' ? null : new Date() },
    });
    return { id: listing.id, word, slug };
  }

  const ask = (lines: Array<[string, number]>, holderRef = `checkout-${randomUUID()}`, idempotencyKey = randomUUID()): ReserveRequest => ({
    holderRef,
    idempotencyKey,
    lines: lines.map(([listingId, quantity]) => ({ listingId, quantity })),
  });
  const stockOf = (id: string) => prisma.listing.findUniqueOrThrow({ where: { id }, select: { quantity: true, reservedQuantity: true } });
  /** A copy's history in time order, as story 05-03 reads it (createdAt, then id). An expiry's release line is dated at the hold's `expiresAt`, so it never ties with the call that noticed it. */
  const movementsOf = (listingId: string) => prisma.stockMovement.findMany({ where: { listingId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
  const linesOf = async (listingId: string) => (await movementsOf(listingId)).map((m) => [m.type, m.delta, m.heldDelta, m.quantityAfter]);
  /** The counter equals the sum of the copy's ACTIVE holds (plan « Counter consistency »), after every scenario. */
  async function counterHolds(...listingIds: string[]) {
    for (const id of listingIds) {
      const active = await prisma.stockReservation.aggregate({ where: { listingId: id, status: 'ACTIVE' }, _sum: { quantity: true } });
      expect((await stockOf(id)).reservedQuantity, `counter of ${id}`).toBe(active._sum.quantity ?? 0);
    }
  }
  const searchCount = async (word: string) => ((await http().get('/v1/search').query({ q: word }).expect(200)).body.items as unknown[]).length;

  it('twenty buyers, one hold on the last copy', async () => {
    const shop = await seller('race');
    const last = await copy(shop.store.id, 1);
    // Twenty callers, each on its own connection.
    const clients = Array.from({ length: 20 }, () => new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL!, max: 1 }) }));
    try {
      await Promise.all(clients.map((client) => client.$queryRaw`SELECT 1`));
      const answers = await Promise.all(clients.map((client) => new StockHolds(client).reserve(ask([[last.id, 1]]), t0)));
      expect(answers.filter((a) => a.ok)).toHaveLength(1);
      expect(answers.filter((a) => !a.ok)).toEqual(Array.from({ length: 19 }, () => ({ ok: false, unavailable: [last.id] })));
    } finally {
      await Promise.all(clients.map((client) => client.$disconnect()));
    }
    expect(await stockOf(last.id)).toEqual({ quantity: 1, reservedQuantity: 1 });
    expect(await prisma.stockReservation.count({ where: { listingId: last.id } })).toBe(1);
    expect(await linesOf(last.id)).toEqual([['RESERVATION', 0, 1, 1]]);
    await counterHolds(last.id);
  });

  it('a cart short on one line holds nothing', async () => {
    const shop = await seller('cart');
    const plenty = await copy(shop.store.id, 2);
    const last = await copy(shop.store.id, 1);
    expect((await holds.reserve(ask([[last.id, 1]]), t0)).ok).toBe(true);

    const cart = ask([
      [plenty.id, 1],
      [last.id, 1],
    ]);
    expect(await holds.reserve(cart, t0)).toEqual({ ok: false, unavailable: [last.id] });
    expect(await prisma.stockReservation.count({ where: { holderRef: cart.holderRef } })).toBe(0);
    expect(await stockOf(plenty.id)).toEqual({ quantity: 2, reservedQuantity: 0 });
    expect(await linesOf(plenty.id)).toEqual([]);

    // Not public: a draft, a withdrawn copy, a pending shop's copy, an unknown id, more than available.
    const pending = await seller('cart-pending', 'PENDING');
    const unknown = randomUUID();
    const shut = [await copy(shop.store.id, 3, 'DRAFT'), await copy(shop.store.id, 3, 'WITHDRAWN'), await copy(pending.store.id, 3)];
    for (const id of [...shut.map((c) => c.id), unknown]) expect(await holds.reserve(ask([[id, 1]]), t0), id).toEqual({ ok: false, unavailable: [id] });
    expect(await holds.reserve(ask([[plenty.id, 3]]), t0)).toEqual({ ok: false, unavailable: [plenty.id] });
    expect(await holds.reserve(ask([[plenty.id, 2]]), t0)).toMatchObject({ ok: true });
    await counterHolds(plenty.id, last.id, ...shut.map((c) => c.id));
  });

  it('two carts sharing two copies in opposite order never deadlock', async () => {
    const shop = await seller('order');
    const a = await copy(shop.store.id, 20);
    const b = await copy(shop.store.id, 20);
    const answers = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        holds.reserve(
          ask(
            i % 2
              ? [
                  [a.id, 1],
                  [b.id, 1],
                ]
              : [
                  [b.id, 1],
                  [a.id, 1],
                ],
          ),
          t0,
        ),
      ),
    );
    expect(answers.every((answer) => answer.ok)).toBe(true);
    expect(await stockOf(a.id)).toEqual({ quantity: 20, reservedQuantity: 10 });
    expect(await stockOf(b.id)).toEqual({ quantity: 20, reservedQuantity: 10 });
    await counterHolds(a.id, b.id);
  });

  it('the same key holds once', async () => {
    const shop = await seller('key');
    const three = await copy(shop.store.id, 3);
    const other = await copy(shop.store.id, 3);
    const cart = ask([
      [three.id, 2],
      [other.id, 1],
    ]);
    const first = await holds.reserve(cart, t0);
    expect(first).toMatchObject({ ok: true, expiresAt: at(15) });
    // Sent again, at once and later: the same holds, never new ones.
    const again = await Promise.all([holds.reserve(cart, at(1)), holds.reserve(cart, at(1)), holds.reserve({ ...cart, lines: [...cart.lines].reverse() }, at(2))]);
    for (const answer of again) expect(answer).toEqual(first);
    expect(await prisma.stockReservation.count({ where: { holderRef: cart.holderRef } })).toBe(2);
    expect(await stockOf(three.id)).toEqual({ quantity: 3, reservedQuantity: 2 });
    expect(await linesOf(three.id)).toEqual([['RESERVATION', 0, 2, 3]]);
    // A new key of the same holder is a new attempt.
    expect(await holds.reserve({ ...cart, idempotencyKey: randomUUID(), lines: [{ listingId: three.id, quantity: 1 }] }, t0)).toMatchObject({ ok: true });
    expect(await stockOf(three.id)).toEqual({ quantity: 3, reservedQuantity: 3 });
    // One key run twice at once with other lines, both available, still holds one set (the key's lock).
    const spare = await copy(shop.store.id, 1);
    const racing = ask([[other.id, 1]]);
    const [x, y] = await Promise.all([holds.reserve(racing, t0), holds.reserve({ ...racing, lines: [{ listingId: spare.id, quantity: 1 }] }, t0)]);
    expect(x).toMatchObject({ ok: true });
    expect(x).toEqual(y);
    expect(await prisma.stockReservation.count({ where: { holderRef: racing.holderRef } })).toBe(1);
    await counterHolds(three.id, other.id, spare.id);
  });

  it('an overdue hold is released by the next hold and by the sweep', async () => {
    const shop = await seller('expiry');
    const last = await copy(shop.store.id, 1);
    const first = await holds.reserve(ask([[last.id, 1]]), t0);
    expect(first).toMatchObject({ ok: true, expiresAt: at(15) });
    // 10:14: still held.
    expect(await holds.reserve(ask([[last.id, 1]]), at(14))).toEqual({ ok: false, unavailable: [last.id] });
    // 10:16: the next hold expires the old one in its own transaction, then takes the copy.
    const second = await holds.reserve(ask([[last.id, 1]]), at(16));
    expect(second).toMatchObject({ ok: true, expiresAt: at(31) });
    const old = await prisma.stockReservation.findUniqueOrThrow({ where: { id: first.ok ? first.reservations[0]!.id : '' } });
    expect(old).toMatchObject({ status: 'EXPIRED', endedAt: at(16) });
    expect(await linesOf(last.id)).toEqual([
      ['RESERVATION', 0, 1, 1],
      ['RESERVATION_RELEASE', 0, -1, 1],
      ['RESERVATION', 0, 1, 1],
    ]);
    // In time order without a tie: the release is dated when the hold ended (10:15), the new hold when made (10:16).
    expect((await movementsOf(last.id)).map((m) => m.createdAt)).toEqual([t0, at(15), at(16)]);
    await counterHolds(last.id);

    // No call at all: the sweep gives the copy back.
    const swept = await copy(shop.store.id, 1);
    expect((await holds.reserve(ask([[swept.id, 1]]), t0)).ok).toBe(true);
    expect(await searchCount(swept.word)).toBe(0);
    // The sweep counts the whole database's overdue holds: only this test's copy is asserted on.
    await holds.expireOverdue(at(14));
    expect(await stockOf(swept.id)).toEqual({ quantity: 1, reservedQuantity: 1 });
    expect((await linesOf(swept.id)).filter(([type]) => type === 'RESERVATION_RELEASE')).toHaveLength(0);
    expect(await holds.expireOverdue(at(16))).toBeGreaterThanOrEqual(1);
    expect(await stockOf(swept.id)).toEqual({ quantity: 1, reservedQuantity: 0 });
    expect(await searchCount(swept.word)).toBe(1);
    // Swept twice, or swept then touched: released once.
    await holds.expireOverdue(at(17));
    expect((await holds.reserve(ask([[swept.id, 1]]), at(17))).ok).toBe(true);
    expect((await linesOf(swept.id)).filter(([type]) => type === 'RESERVATION_RELEASE')).toHaveLength(1);
    await counterHolds(swept.id);
    // The job runs every minute.
    expect(app.get(SchedulerRegistry).getCronJob(STOCK_HOLD_SWEEP_JOB)).toBeDefined();
  });

  it('a sale is counted once, an expired hold is not sold', async () => {
    const shop = await seller('sale');
    const three = await copy(shop.store.id, 3);
    const held = await holds.reserve(ask([[three.id, 2]]), t0);
    const id = held.ok ? held.reservations[0]!.id : '';
    // Called twice at once, then again: one sale, the same answer.
    const sales = await Promise.all([holds.convertToSale(id, at(5)), holds.convertToSale(id, at(5))]);
    expect(sales[0]).toEqual({ ok: true, reservationId: id, listingId: three.id, quantity: 2, quantityAfter: 1, soldAt: at(5) });
    expect(sales[1]).toEqual(sales[0]);
    expect(await holds.convertToSale(id, at(20))).toEqual(sales[0]);
    expect(await stockOf(three.id)).toEqual({ quantity: 1, reservedQuantity: 0 });
    expect(await linesOf(three.id)).toEqual([
      ['RESERVATION', 0, 2, 3],
      ['SALE', -2, -2, 1],
    ]);
    expect(await holds.release(id)).toEqual({ ok: false, reason: 'CONVERTED' });
    await counterHolds(three.id);

    // Expired by the sweep, then paid: not sold, nothing changes.
    const late = await copy(shop.store.id, 2);
    const lateHold = await holds.reserve(ask([[late.id, 1]]), t0);
    const lateId = lateHold.ok ? lateHold.reservations[0]!.id : '';
    await holds.expireOverdue(at(16));
    const before = await linesOf(late.id);
    expect(await holds.convertToSale(lateId, at(16))).toEqual({ ok: false, reason: 'EXPIRED' });
    expect(await stockOf(late.id)).toEqual({ quantity: 2, reservedQuantity: 0 });
    expect(await linesOf(late.id)).toEqual(before);

    // Overdue but never swept: the conversion expires it, and does not sell it.
    const unswept = await holds.reserve(ask([[late.id, 1]]), at(16));
    const unsweptId = unswept.ok ? unswept.reservations[0]!.id : '';
    expect(await holds.convertToSale(unsweptId, at(32))).toEqual({ ok: false, reason: 'EXPIRED' });
    expect(await stockOf(late.id)).toEqual({ quantity: 2, reservedQuantity: 0 });
    expect((await linesOf(late.id)).filter(([type]) => type === 'SALE')).toEqual([]);

    // Released, then paid: not sold. Released twice: given back once.
    const freed = await holds.reserve(ask([[late.id, 1]]), at(32));
    const freedId = freed.ok ? freed.reservations[0]!.id : '';
    expect(await holds.release(freedId, at(33))).toEqual({ ok: true, status: 'RELEASED' });
    expect(await holds.release(freedId, at(34))).toEqual({ ok: true, status: 'RELEASED' });
    expect(await holds.convertToSale(freedId, at(34))).toEqual({ ok: false, reason: 'RELEASED' });
    expect(await holds.release(unsweptId)).toEqual({ ok: true, status: 'EXPIRED' });
    expect(await holds.convertToSale(randomUUID())).toEqual({ ok: false, reason: 'NOT_FOUND' });
    expect(await holds.convertToSale('petit-pays')).toEqual({ ok: false, reason: 'NOT_FOUND' });
    expect(await holds.release(randomUUID())).toEqual({ ok: false, reason: 'NOT_FOUND' });
    expect(await stockOf(late.id)).toEqual({ quantity: 2, reservedQuantity: 0 });
    expect((await linesOf(late.id)).filter(([type]) => type === 'RESERVATION_RELEASE')).toHaveLength(3);
    await counterHolds(late.id);
  });

  it('a fully held copy reads sold out: it leaves the search and the book page, and comes back once released', async () => {
    const shop = await seller('readers');
    const last = await copy(shop.store.id, 1);
    const two = await copy(shop.store.id, 2);
    const offers = async (slug: string) => (await http().get(`/v1/books/${slug}`).expect(200)).body.offers as Array<{ listingId: string; quantity: number }>;
    expect(await searchCount(last.word)).toBe(1);

    const held = await holds.reserve(
      ask([
        [last.id, 1],
        [two.id, 1],
      ]),
      t0,
    );
    expect(held.ok).toBe(true);
    // The last copy, held: « Épuisé », in no search and no offer, not even to hold again.
    expect(await searchCount(last.word)).toBe(0);
    expect(await offers(last.slug)).toEqual([]);
    expect(await holds.reserve(ask([[last.id, 1]]), t0)).toEqual({ ok: false, unavailable: [last.id] });
    // A copy of two with one held: one left, « Dernier exemplaire ».
    expect(await searchCount(two.word)).toBe(1);
    expect((await offers(two.slug)).map((o) => [o.listingId, o.quantity])).toEqual([[two.id, 1]]);
    // The shop's counts read what is available (ShopStockReader, the storefront).
    const store = await http().get(`/v1/stores/${shop.store.slug}`).expect(200);
    expect(store.body).toMatchObject({ inStock: 1 });

    // The seller's « Mes livres » reads on hand (board `Vendeur-stock`, review P2-1): the copy fully
    // held is still « En ligne » for its seller, « Réservé » saying why readers no longer see it.
    const mine = (await http().get('/v1/seller/listings').set('Cookie', shop.cookie).expect(200)).body.items as Array<{ id: string; reservedQuantity: number; quantity: number; state: string }>;
    expect(mine.find((l) => l.id === last.id)).toMatchObject({ quantity: 1, reservedQuantity: 1, state: 'ONLINE' });
    expect(mine.find((l) => l.id === two.id)).toMatchObject({ quantity: 2, reservedQuantity: 1, state: 'ONLINE' });

    for (const hold of held.ok ? held.reservations : []) expect(await holds.release(hold.id)).toEqual({ ok: true, status: 'RELEASED' });
    expect(await searchCount(last.word)).toBe(1);
    expect((await offers(last.slug)).map((o) => o.quantity)).toEqual([1]);
    await counterHolds(last.id, two.id);
  });

  it('a correction below the held count is refused', async () => {
    const shop = await seller('guard');
    const two = await copy(shop.store.id, 2);
    const held = await holds.reserve(ask([[two.id, 1]]), t0);
    expect(held.ok).toBe(true);
    const move = (body: Record<string, unknown>) => http().post(`/v1/seller/listings/${two.id}/stock-movements`).set('Cookie', shop.cookie).send(body);

    const refused = await move({ delta: -2, reason: 'SOLD_IN_SHOP', expectedQuantity: 2 }).expect(409);
    expect(refused.body.error).toMatchObject({ code: 'STOCK_RESERVED', message: '1 exemplaire réservé par un paiement en cours.', details: { reservedQuantity: 1 } });
    expect(await stockOf(two.id)).toEqual({ quantity: 2, reservedQuantity: 1 });
    expect(await linesOf(two.id)).toEqual([['RESERVATION', 0, 1, 2]]);
    // A stale screen is still « changed », not « reserved ».
    expect((await move({ delta: -2, reason: 'SOLD_IN_SHOP', expectedQuantity: 3 }).expect(409)).body.error.code).toBe('STOCK_CHANGED');

    await move({ delta: -1, reason: 'SOLD_IN_SHOP', expectedQuantity: 2 }).expect(201);
    expect(await stockOf(two.id)).toEqual({ quantity: 1, reservedQuantity: 1 });

    // Two held: the plural.
    const more = await copy(shop.store.id, 3);
    expect((await holds.reserve(ask([[more.id, 2]]), t0)).ok).toBe(true);
    const plural = await http().post(`/v1/seller/listings/${more.id}/stock-movements`).set('Cookie', shop.cookie).send({ delta: -2, reason: 'LOST', expectedQuantity: 3 }).expect(409);
    expect(plural.body.error.message).toBe('2 exemplaires réservés par un paiement en cours.');
    // The database refuses it too: never fewer on hand than held.
    await expect(prisma.listing.update({ where: { id: more.id }, data: { quantity: 1 } })).rejects.toThrow(/Listing_reserved_within_stock|check constraint/);
    await counterHolds(two.id, more.id);
  });
  it('a repeat of a key whose holds are over answers ENDED, never ok', async () => {
    const shop = await seller('replay');
    const one = await copy(shop.store.id, 1);
    const cart = ask([[one.id, 1]]);
    const first = await holds.reserve(cart, t0);
    expect(first).toMatchObject({ ok: true, expiresAt: at(15) });
    const id = first.ok ? first.reservations[0]!.id : '';
    // 10:14: still held, the same answer.
    expect(await holds.reserve(cart, at(14))).toEqual(first);
    // 10:16, never swept: the repeat expires the hold first, then says the set is over.
    expect(await holds.reserve(cart, at(16))).toEqual({
      ok: false,
      reason: 'ENDED',
      reservations: [{ id, listingId: one.id, quantity: 1, status: 'EXPIRED', expiresAt: at(15) }],
    });
    expect(await stockOf(one.id)).toEqual({ quantity: 1, reservedQuantity: 0 });
    expect(await linesOf(one.id)).toEqual([
      ['RESERVATION', 0, 1, 1],
      ['RESERVATION_RELEASE', 0, -1, 1],
    ]);
    // Asked again: still ENDED, nothing written, and the copy is free for a new key.
    expect(await holds.reserve(cart, at(17))).toMatchObject({ ok: false, reason: 'ENDED' });
    expect(await prisma.stockReservation.count({ where: { holderRef: cart.holderRef } })).toBe(1);
    expect((await holds.reserve({ ...cart, idempotencyKey: randomUUID() }, at(17))).ok).toBe(true);

    // Released, or sold: a repeat is ENDED too, with the hold's status.
    const two = await copy(shop.store.id, 2);
    const released = ask([[two.id, 1]]);
    const r = await holds.reserve(released, t0);
    await holds.release(r.ok ? r.reservations[0]!.id : '', at(1));
    expect(await holds.reserve(released, at(2))).toMatchObject({ ok: false, reason: 'ENDED', reservations: [{ status: 'RELEASED' }] });
    const sold = ask([[two.id, 1]]);
    const s = await holds.reserve(sold, t0);
    await holds.convertToSale(s.ok ? s.reservations[0]!.id : '', at(1));
    expect(await holds.reserve(sold, at(2))).toMatchObject({ ok: false, reason: 'ENDED', reservations: [{ status: 'CONVERTED' }] });
    expect(await stockOf(two.id)).toEqual({ quantity: 1, reservedQuantity: 0 });
    await counterHolds(one.id, two.id);
  });

  it('a release past its time reports EXPIRED, with one release line', async () => {
    const shop = await seller('late-release');
    const one = await copy(shop.store.id, 1);
    const held = await holds.reserve(ask([[one.id, 1]]), t0);
    const id = held.ok ? held.reservations[0]!.id : '';
    expect(await holds.release(id, at(16))).toEqual({ ok: true, status: 'EXPIRED' });
    expect(await prisma.stockReservation.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'EXPIRED', endedAt: at(16) });
    expect(await holds.release(id, at(17))).toEqual({ ok: true, status: 'EXPIRED' });
    expect(await stockOf(one.id)).toEqual({ quantity: 1, reservedQuantity: 0 });
    expect(await linesOf(one.id)).toEqual([
      ['RESERVATION', 0, 1, 1],
      ['RESERVATION_RELEASE', 0, -1, 1],
    ]);
    await counterHolds(one.id);
  });

  it("a seller's correction expires the copy's overdue hold first, in its own transaction", async () => {
    const shop = await seller('lazy-correction');
    const one = await copy(shop.store.id, 1);
    // Held 20 minutes ago, over 5 minutes ago, never swept (the real sweep only runs each minute).
    const held = await holds.reserve(ask([[one.id, 1]]), at(-20));
    const id = held.ok ? held.reservations[0]!.id : '';
    // The seller sells the copy at the counter now: the hold no longer stands in the way.
    const done = await http()
      .post(`/v1/seller/listings/${one.id}/stock-movements`)
      .set('Cookie', shop.cookie)
      .send({ delta: -1, reason: 'SOLD_IN_SHOP', expectedQuantity: 1 })
      .expect(201);
    expect(done.body).toMatchObject({ listingId: one.id, quantity: 0 });
    const ended = await prisma.stockReservation.findUniqueOrThrow({ where: { id } });
    expect(ended.status).toBe('EXPIRED');
    expect(await stockOf(one.id)).toEqual({ quantity: 0, reservedQuantity: 0 });
    const lines = await movementsOf(one.id);
    expect(lines.map((m) => [m.type, m.delta, m.heldDelta, m.quantityAfter])).toEqual([
      ['RESERVATION', 0, 1, 1],
      ['RESERVATION_RELEASE', 0, -1, 1],
      [lines[2]!.type, -1, 0, 0],
    ]);
    expect(lines[2]!.reservationId).toBeNull();
    // In time order: held, over at its expiry, then the correction (dated when it ran).
    expect(lines.slice(0, 2).map((m) => m.createdAt)).toEqual([at(-20), at(-5)]);
    expect(lines[2]!.createdAt.getTime()).toBeGreaterThanOrEqual(t0.getTime());
    expect(ended.endedAt!.getTime()).toBe(lines[2]!.createdAt.getTime());
    await counterHolds(one.id);
  });

  it('the sweep ends many holds of many copies at once, each copy given back its own count', async () => {
    const shop = await seller('many');
    const a = await copy(shop.store.id, 5);
    const b = await copy(shop.store.id, 2);
    const ids: string[] = [];
    for (const [lines, made] of [
      [[[a.id, 1]], t0],
      [[[a.id, 2], [b.id, 1]], t0],
      [[[a.id, 1]], at(10)],
    ] as Array<[Array<[string, number]>, Date]>) {
      const held = await holds.reserve(ask(lines), made);
      for (const hold of held.ok ? held.reservations : []) ids.push(hold.id);
    }
    expect(await stockOf(a.id)).toEqual({ quantity: 5, reservedQuantity: 4 });
    // 10:16: the three holds made at 10:00 are over, the one made at 10:10 is not.
    expect(await holds.expireOverdue(at(16))).toBeGreaterThanOrEqual(3);
    expect(await stockOf(a.id)).toEqual({ quantity: 5, reservedQuantity: 1 });
    expect(await stockOf(b.id)).toEqual({ quantity: 2, reservedQuantity: 0 });
    const statuses = await prisma.stockReservation.findMany({ where: { id: { in: ids } }, select: { listingId: true, quantity: true, status: true }, orderBy: [{ listingId: 'asc' }, { createdAt: 'asc' }, { quantity: 'asc' }] });
    expect(statuses.filter((hold) => hold.status === 'ACTIVE')).toEqual([{ listingId: a.id, quantity: 1, status: 'ACTIVE' }]);
    expect((await linesOf(a.id)).filter(([type]) => type === 'RESERVATION_RELEASE').map(([, , held]) => held).sort()).toEqual([-1, -2]);
    expect((await linesOf(b.id)).filter(([type]) => type === 'RESERVATION_RELEASE')).toEqual([['RESERVATION_RELEASE', 0, -1, 2]]);
    await counterHolds(a.id, b.id);
  });
  it("reserveIn holds inside the caller's transaction: its commit keeps them, its rollback takes them back (story 07-01)", async () => {
    const shop = await seller('in-tx');
    const one = await copy(shop.store.id, 2);
    const two = await copy(shop.store.id, 1);

    // The caller's transaction fails after the holds: nothing stays, neither the holds, the count nor a movement.
    const failed = ask([
      [one.id, 1],
      [two.id, 1],
    ]);
    await expect(
      prisma.$transaction(async (tx) => {
        expect(await holds.reserveIn(tx, failed, t0)).toMatchObject({ ok: true });
        throw new Error('the order could not be written');
      }),
    ).rejects.toThrow('the order could not be written');
    expect(await prisma.stockReservation.count({ where: { holderRef: failed.holderRef } })).toBe(0);
    expect(await stockOf(one.id)).toEqual({ quantity: 2, reservedQuantity: 0 });
    expect(await linesOf(two.id)).toEqual([]);

    // Committed: held as `reserve` holds, and a repeat of the key in another transaction answers the same set.
    const kept = ask([[two.id, 1]]);
    const first = await prisma.$transaction((tx) => holds.reserveIn(tx, kept, t0));
    expect(first).toMatchObject({ ok: true, expiresAt: at(holds.minutes) });
    expect(await prisma.$transaction((tx) => holds.reserveIn(tx, kept, t0))).toEqual(first);
    expect(await stockOf(two.id)).toEqual({ quantity: 1, reservedQuantity: 1 });
    // A caller's mistake throws, as for `reserve`.
    await expect(prisma.$transaction((tx) => holds.reserveIn(tx, ask([]), t0))).rejects.toThrow(RangeError);
    await counterHolds(one.id, two.id);
  });
});
