import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { Prisma } from '../src/generated/prisma/client.js';
import type { ListingStatus, Role as UserRole } from '../src/generated/prisma/enums.js';
import { STOCK_STATE_SQL, stockState, type StockFacts } from '../src/inventory/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createWork } from './fixtures/works.js';
import { TERMS_VERSION } from '../src/identity/public/index.js';

/** Everything this file creates starts with this prefix and is deleted by it. */
const PREFIX = 'e2e-stock-alerts-';
const PASS = 'lecture8';
const PROOF = process.env.EDGE_PROXY_SECRET!;

let ipCount = 0;
/** One client address per test: the file stays under the 120 requests a minute of one client. */
const nextIp = () => `10.54.${Math.floor(++ipCount / 250)}.${ipCount % 250}`;

function cookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown;
  const all = Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  return all.map((c) => c.split(';')[0]).join('; ');
}

describe('« Stock bas », « Épuisés », « Réservés » (story 05-04)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ip = nextIp();
  const http = () => {
    const agent = request(app.getHttpServer());
    const at = <T extends request.Test>(test: T) => test.set('x-binah-client-ip', ip).set('x-binah-edge', PROOF);
    return { get: (url: string) => at(agent.get(url)), post: (url: string) => at(agent.post(url)), put: (url: string) => at(agent.put(url)) };
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
  });

  beforeEach(() => {
    ip = nextIp();
  });

  afterAll(async () => {
    const stores = await prisma.store.findMany({ where: { slug: { startsWith: PREFIX } }, select: { id: true } });
    const storeIds = stores.map((s) => s.id);
    const books = await prisma.book.findMany({ where: { slug: { startsWith: PREFIX } }, select: { id: true } });
    const bookIds = books.map((b) => b.id);
    await prisma.listing.deleteMany({ where: { OR: [{ storeId: { in: storeIds } }, { bookId: { in: bookIds } }] } });
    await prisma.bookEdition.deleteMany({ where: { bookId: { in: bookIds } } });
    await prisma.book.deleteMany({ where: { id: { in: bookIds } } });
    await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
    const users = await prisma.user.findMany({ where: { email: { startsWith: PREFIX, endsWith: '@example.com' } }, select: { id: true } });
    const userIds = users.map((u) => u.id);
    await prisma.auditEntry.deleteMany({ where: { actorId: { in: userIds } } });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  async function account(label: string, role: UserRole = 'READER') {
    const email = `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
    const res = await http().post('/v1/auth/register').send({ name: label, email, password: PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
    const user = await prisma.user.update({ where: { email }, data: { role }, select: { id: true } });
    return { id: user.id, cookie: cookieHeader(res) };
  }

  /** A SELLER account owning an approved shop. */
  async function seller(label: string) {
    const who = await account(label, 'SELLER');
    const store = await prisma.store.create({
      data: { slug: `${PREFIX}${label}-${randomUUID().slice(0, 8)}`, name: `Boutique ${label}`, district: 'Bastos', ownerId: who.id, status: 'APPROVED', reviewedAt: new Date(), reviewedById: who.id },
    });
    return { ...who, store };
  }

  /**
   * A copy of a new work in `storeId` with its stock as given (a fixture, outside `src/`: the API
   * itself writes stock only through `inventory`).
   */
  async function copy(storeId: string, quantity: number, options: { status?: ListingStatus; reservedQuantity?: number; lowStockThreshold?: number; priceXaf?: number } = {}) {
    const status = options.status ?? 'PUBLISHED';
    const book = await createWork(prisma, { slug: `${PREFIX}${randomUUID().slice(0, 8)}`, title: 'Petit Pays', author: 'Gaël Faye' });
    const listing = await prisma.listing.create({
      data: {
        bookId: book.id,
        editionId: book.editionId,
        storeId,
        condition: 'NEW',
        priceXaf: options.priceXaf ?? 5500,
        quantity,
        reservedQuantity: options.reservedQuantity ?? 0,
        ...(options.lowStockThreshold !== undefined && { lowStockThreshold: options.lowStockThreshold }),
        status,
        publishedAt: status === 'DRAFT' ? null : new Date(),
      },
    });
    return listing.id;
  }

  const summary = (cookie: string) => http().get('/v1/seller/stock/summary').set('Cookie', cookie);
  const putThreshold = (cookie: string, id: string, body: unknown) => http().put(`/v1/seller/listings/${id}/stock-threshold`).set('Cookie', cookie).send(body as object);

  it('low, sold out and reserved counts', async () => {
    const me = await seller('counts');
    const atOne = await copy(me.store.id, 1);
    await copy(me.store.id, 3);
    const atZero = await copy(me.store.id, 0);
    await copy(me.store.id, 1, { status: 'DRAFT' });
    const held = await copy(me.store.id, 2, { reservedQuantity: 2 });
    // Another shop's copies count for it only.
    const other = await seller('counts-other');
    await copy(other.store.id, 1);

    const res = await summary(me.cookie).expect(200);
    // The copy at 1 and the copy with nothing available; the copy at 0; the copy held.
    // The totals (story 05-05): the four published copies, 1 + 3 + 0 + 2 at 5 500 F; not the draft.
    expect(res.body).toEqual({ low: 2, soldOut: 1, reserved: 1, copies: 6, titles: 4, valueXaf: 33_000 });

    // « Mes livres » sends each row's state: the same definitions as the counts.
    const list = await http().get('/v1/seller/listings').set('Cookie', me.cookie).expect(200);
    const states = new Map((list.body.items as Array<{ id: string; stockState: string; lowStockThreshold: number }>).map((item) => [item.id, item]));
    expect(states.get(atOne)).toMatchObject({ stockState: 'LOW', lowStockThreshold: 1 });
    expect(states.get(held)).toMatchObject({ stockState: 'LOW' });
    expect(states.get(atZero)).toMatchObject({ stockState: 'SOLD_OUT' });
    const items = [...states.values()];
    expect(items.filter((item) => item.stockState === 'LOW')).toHaveLength(res.body.low);
    expect(items.filter((item) => item.stockState === 'SOLD_OUT')).toHaveLength(res.body.soldOut);
    expect(items.filter((item) => item.stockState === 'OFF_SALE')).toHaveLength(1);

    // A shop with no copy: all zero.
    const empty = await seller('counts-empty');
    expect((await summary(empty.cookie).expect(200)).body).toEqual({ low: 0, soldOut: 0, reserved: 0, copies: 0, titles: 0, valueXaf: 0 });
  });

  it('the eyebrow’s totals count the published copies only (story 05-05)', async () => {
    const me = await seller('totals');
    await copy(me.store.id, 3, { priceXaf: 7500 });
    await copy(me.store.id, 1, { priceXaf: 5500 });
    await copy(me.store.id, 2, { status: 'DRAFT', priceXaf: 9000 });
    await copy(me.store.id, 4, { status: 'WITHDRAWN', priceXaf: 9000 });
    // Another shop's copies are its own.
    const other = await seller('totals-other');
    await copy(other.store.id, 5, { priceXaf: 7500 });

    const res = await summary(me.cookie).expect(200);
    expect(res.body).toMatchObject({ copies: 4, titles: 2, valueXaf: 28_000 });

    // The value stays exact past a 32-bit integer: 999 copies at 500 000 F, nine times over.
    const big = await seller('totals-big');
    for (let i = 0; i < 9; i += 1) await copy(big.store.id, 999, { priceXaf: 500_000 });
    expect((await summary(big.cookie).expect(200)).body).toMatchObject({ copies: 8991, titles: 9, valueXaf: 4_495_500_000 });
  });

  it('the summary’s SQL and stockState agree over a table of cases', async () => {
    const cases: StockFacts[] = [];
    for (const status of ['DRAFT', 'PUBLISHED', 'WITHDRAWN'] as const)
      for (const quantity of [0, 1, 2, 4, 5, 6])
        for (const reservedQuantity of [0, 1, 2].filter((held) => held <= quantity))
          for (const lowStockThreshold of [0, 1, 5, 99]) cases.push({ status, quantity, reservedQuantity, lowStockThreshold });
    const values = Prisma.join(cases.map((c) => Prisma.sql`(${c.status}::text, ${c.quantity}::int, ${c.reservedQuantity}::int, ${c.lowStockThreshold}::int)`));
    const rows = await prisma.$queryRaw<Array<{ low: boolean; soldOut: boolean; reserved: boolean }>>(Prisma.sql`
      SELECT (${STOCK_STATE_SQL.low}) AS "low", (${STOCK_STATE_SQL.soldOut}) AS "soldOut", (${STOCK_STATE_SQL.reserved}) AS "reserved"
      FROM (VALUES ${values}) AS l("status", "quantity", "reservedQuantity", "lowStockThreshold")`);
    expect(rows).toHaveLength(cases.length);
    rows.forEach((row, i) => {
      const facts = cases[i]!;
      const state = stockState(facts);
      expect(row, JSON.stringify(facts)).toEqual({ low: state === 'LOW', soldOut: state === 'SOLD_OUT', reserved: facts.reservedQuantity > 0 });
    });
  });

  it('threshold bounds, other shops 404, roles', async () => {
    const me = await seller('bounds');
    const mine = await copy(me.store.id, 3);
    for (const threshold of [-1, 100, 2.5, '3', null]) {
      const res = await putThreshold(me.cookie, mine, { threshold }).expect(400);
      expect(res.body.error.code, String(threshold)).toBe('VALIDATION_FAILED');
    }
    await putThreshold(me.cookie, mine, {}).expect(400);
    await putThreshold(me.cookie, mine, { threshold: 2, quantity: 9 }).expect(400);
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: mine } })).lowStockThreshold).toBe(1);

    // The bounds themselves are kept.
    expect((await putThreshold(me.cookie, mine, { threshold: 0 }).expect(200)).body).toEqual({ listingId: mine, lowStockThreshold: 0, stockState: 'IN_STOCK' });
    expect((await putThreshold(me.cookie, mine, { threshold: 99 }).expect(200)).body).toEqual({ listingId: mine, lowStockThreshold: 99, stockState: 'LOW' });

    // Another shop's copy, an unknown one, a malformed id: unknown.
    const other = await seller('bounds-other');
    const theirs = await copy(other.store.id, 3);
    expect((await putThreshold(me.cookie, theirs, { threshold: 2 }).expect(404)).body.error.code).toBe('LISTING_NOT_FOUND');
    await putThreshold(me.cookie, randomUUID(), { threshold: 2 }).expect(404);
    await putThreshold(me.cookie, 'not-a-uuid', { threshold: 2 }).expect(404);
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: theirs } })).lowStockThreshold).toBe(1);

    // A reader: 403; signed out: 401; for both routes.
    const reader = await account('bounds-reader');
    await putThreshold(reader.cookie, mine, { threshold: 2 }).expect(403);
    await summary(reader.cookie).expect(403);
    await http().put(`/v1/seller/listings/${mine}/stock-threshold`).send({ threshold: 2 }).expect(401);
    await http().get('/v1/seller/stock/summary').expect(401);

    // A shop not approved (now) writes nothing.
    await prisma.store.update({ where: { id: me.store.id }, data: { status: 'CHANGES_REQUESTED' } });
    expect((await putThreshold(me.cookie, mine, { threshold: 2 }).expect(403)).body.error.code).toBe('SHOP_NOT_APPROVED');
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: mine } })).lowStockThreshold).toBe(99);
  });

  it('a threshold change writes no movement', async () => {
    const me = await seller('setting');
    const id = await copy(me.store.id, 3);
    const movements = await prisma.stockMovement.count({ where: { listingId: id } });
    expect((await summary(me.cookie).expect(200)).body.low).toBe(0);

    const res = await putThreshold(me.cookie, id, { threshold: 3 }).expect(200);
    expect(res.body).toEqual({ listingId: id, lowStockThreshold: 3, stockState: 'LOW' });
    // The state follows at once, in the list and in the counts; the stock did not move.
    const row = await http().get(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).expect(200);
    expect(row.body).toMatchObject({ quantity: 3, lowStockThreshold: 3, stockState: 'LOW' });
    expect((await summary(me.cookie).expect(200)).body.low).toBe(1);
    expect(await prisma.stockMovement.count({ where: { listingId: id } })).toBe(movements);

    // A draft keeps its threshold, and it applies once the copy is published.
    const draft = await copy(me.store.id, 4, { status: 'DRAFT' });
    expect((await putThreshold(me.cookie, draft, { threshold: 5 }).expect(200)).body).toMatchObject({ lowStockThreshold: 5, stockState: 'OFF_SALE' });
    await prisma.listing.update({ where: { id: draft }, data: { status: 'PUBLISHED', publishedAt: new Date() } });
    expect((await http().get(`/v1/seller/listings/${draft}`).set('Cookie', me.cookie).expect(200)).body.stockState).toBe('LOW');
    expect(await prisma.stockMovement.count({ where: { listingId: draft } })).toBe(0);
  });
});
