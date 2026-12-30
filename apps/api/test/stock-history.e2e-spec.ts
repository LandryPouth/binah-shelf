import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import type { Prisma } from '../src/generated/prisma/client.js';
import type { Role as UserRole, StoreStatus } from '../src/generated/prisma/enums.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createWork } from './fixtures/works.js';
import { TERMS_VERSION } from '../src/identity/public/index.js';

/** Everything this file creates starts with this prefix and is deleted by it. */
const PREFIX = 'e2e-stockhist-';
const PASS = 'lecture8';
const PROOF = process.env.EDGE_PROXY_SECRET!;

let ipCount = 0;
/** One client address per test: the file stays under the 120 requests a minute of one client. */
const nextIp = () => `10.53.${Math.floor(++ipCount / 250)}.${ipCount % 250}`;

function cookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown;
  const all = Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  return all.map((c) => c.split(';')[0]).join('; ');
}

type Line = {
  id: string;
  createdAt: string;
  listingId: string;
  type: string;
  reason: string | null;
  note: string | null;
  delta: number;
  heldDelta: number;
  quantityAfter: number;
  author: { deleted: boolean; name?: string } | null;
};
type Page = { items: Line[]; next: string | null };

describe('« Derniers mouvements »: GET /v1/seller/stock-movements and /v1/seller/listings/{id}/stock-movements (story 05-03)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ip = nextIp();
  const http = () => {
    const agent = request(app.getHttpServer());
    const at = <T extends request.Test>(test: T) => test.set('x-binah-client-ip', ip).set('x-binah-edge', PROOF);
    return { get: (url: string) => at(agent.get(url)), post: (url: string) => at(agent.post(url)), delete: (url: string) => at(agent.delete(url)) };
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

  /** Accounts whose email and name no longer carry the prefix (deleted, anonymised): deleted by id. */
  const extraUserIds: string[] = [];

  afterAll(async () => {
    const stores = await prisma.store.findMany({ where: { slug: { startsWith: PREFIX } }, select: { id: true } });
    const storeIds = stores.map((s) => s.id);
    const books = await prisma.book.findMany({ where: { slug: { startsWith: PREFIX } }, select: { id: true } });
    const bookIds = books.map((b) => b.id);
    // Movements go with their copies (cascade), before the accounts they name.
    await prisma.listing.deleteMany({ where: { OR: [{ storeId: { in: storeIds } }, { bookId: { in: bookIds } }] } });
    await prisma.bookEdition.deleteMany({ where: { bookId: { in: bookIds } } });
    await prisma.book.deleteMany({ where: { id: { in: bookIds } } });
    await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
    const users = await prisma.user.findMany({
      where: { OR: [{ email: { startsWith: PREFIX, endsWith: '@example.com' } }, { name: { startsWith: PREFIX } }] },
      select: { id: true },
    });
    const userIds = [...users.map((u) => u.id), ...extraUserIds];
    await prisma.auditEntry.deleteMany({ where: { actorId: { in: userIds } } });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  async function account(label: string, role: UserRole = 'READER') {
    const email = `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
    const name = `Awa ${label}`;
    const res = await http().post('/v1/auth/register').send({ name, email, password: PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
    const user = await prisma.user.update({ where: { email }, data: { role }, select: { id: true } });
    return { id: user.id, name, email, cookie: cookieHeader(res) };
  }

  /** A SELLER account owning a shop in `status` (APPROVED: reviewed, as CHECK Store_owned_approved_reviewed wants). */
  async function seller(label: string, status: StoreStatus = 'APPROVED') {
    const who = await account(label, 'SELLER');
    const store = await prisma.store.create({
      data: {
        slug: `${PREFIX}${label}-${randomUUID().slice(0, 8)}`,
        name: `Boutique ${label}`,
        district: 'Bastos',
        ownerId: who.id,
        status,
        ...(status !== 'PENDING' && status !== 'DRAFT' && { reviewedAt: new Date(), reviewedById: who.id }),
        ...(status === 'PENDING' && { submittedAt: new Date() }),
      },
    });
    return { ...who, store };
  }

  /** A copy of a new work in `storeId` (a fixture: the API opens a stock only through `inventory`). */
  async function copy(storeId: string, quantity: number, title = 'Petit Pays') {
    const book = await createWork(prisma, { slug: `${PREFIX}${randomUUID().slice(0, 8)}`, title, author: 'Gaël Faye' });
    const listing = await prisma.listing.create({
      data: { bookId: book.id, editionId: book.editionId, storeId, condition: 'NEW', priceXaf: 5500, quantity, status: 'PUBLISHED', publishedAt: new Date() },
    });
    return listing.id;
  }

  /**
   * Movements written as a fixture (this story never writes one; holds are story 05-02's), each
   * `at` its own time. A restock of 1 unless `data` says otherwise.
   */
  const insert = (storeId: string, rows: Array<{ listingId: string; at: Date } & Partial<Prisma.StockMovementUncheckedCreateInput>>) =>
    prisma.stockMovement.createMany({
      data: rows.map(({ at, ...row }, i) => ({ storeId, type: 'RESTOCK', reason: 'RESTOCK_RECEIVED', delta: 1, quantityAfter: i + 1, createdAt: at, ...row })),
    });

  const shopHistory = (cookie: string, cursor?: string) =>
    http()
      .get('/v1/seller/stock-movements')
      .query(cursor === undefined ? {} : { cursor })
      .set('Cookie', cookie);
  const bookHistory = (cookie: string, id: string, cursor?: string) =>
    http()
      .get(`/v1/seller/listings/${id}/stock-movements`)
      .query(cursor === undefined ? {} : { cursor })
      .set('Cookie', cookie);

  it('twenty lines then the next page: newest first, an opaque cursor over (createdAt, id), no line skipped or repeated', async () => {
    const me = await seller('pages');
    const books = [await copy(me.store.id, 0, 'Munyal'), await copy(me.store.id, 0, 'Les Impatientes'), await copy(me.store.id, 0, 'Petit Pays')];
    const start = Date.now() - 3_600_000;
    // 25 movements across 3 books; 5 of them share one millisecond across the page break (the id breaks the tie).
    const rows = Array.from({ length: 25 }, (_, i) => ({
      listingId: books[i % 3]!,
      at: new Date(start + (i >= 3 && i < 8 ? 2_500 : i * 1_000)),
      actorId: me.id,
    }));
    await insert(me.store.id, rows);
    // Another shop's movements never show here.
    const other = await seller('pages-autre');
    await insert(other.store.id, [{ listingId: await copy(other.store.id, 0), at: new Date() }]);

    const first = await shopHistory(me.cookie).expect(200);
    const page1 = first.body as Page;
    expect(page1.items).toHaveLength(20);
    expect(page1.next).toEqual(expect.any(String));
    const second = (await shopHistory(me.cookie, page1.next!).expect(200)).body as Page;
    expect(second.items).toHaveLength(5);
    expect(second.next).toBeNull();

    const all = [...page1.items, ...second.items];
    const expected = await prisma.stockMovement.findMany({ where: { storeId: me.store.id }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { id: true } });
    expect(all.map((line) => line.id)).toEqual(expected.map((row) => row.id));
    expect(new Set(all.map((line) => line.listingId))).toEqual(new Set(books));
    expect(all[0]).toEqual({
      id: expected[0]!.id,
      createdAt: expect.any(String),
      listingId: expect.any(String),
      type: 'RESTOCK',
      reason: 'RESTOCK_RECEIVED',
      note: null,
      delta: 1,
      heldDelta: 0,
      quantityAfter: expect.any(Number),
      author: { deleted: false, name: me.name },
    });
    // No title, no shop, no email: the web names the book from « Mes livres ».
    expect(JSON.stringify(first.body)).not.toContain(me.email);

    // A cursor that is not one of ours.
    for (const bad of ['nope', 'x'.repeat(300), Buffer.from('2026-12-01T00:00:00.000Z|pas-un-id').toString('base64url'), Buffer.from('demain|' + randomUUID()).toString('base64url')]) {
      const refused = await shopHistory(me.cookie, bad).expect(400);
      expect(refused.body.error.code, bad).toBe('INVALID_CURSOR');
    }
  });

  it("a book's lines only, other shops 404, roles 403, signed out 401", async () => {
    const me = await seller('livre');
    const munyal = await copy(me.store.id, 2, 'Munyal');
    const other = await copy(me.store.id, 1, 'Les Impatientes');
    const now = Date.now();
    await insert(me.store.id, [
      { listingId: munyal, at: new Date(now - 3_000), actorId: me.id },
      { listingId: other, at: new Date(now - 2_000), actorId: me.id },
      { listingId: munyal, at: new Date(now - 1_000), actorId: me.id },
    ]);
    // A correction made through 05-01's route shows too, with its note and author.
    await http()
      .post(`/v1/seller/listings/${munyal}/stock-movements`)
      .set('Cookie', me.cookie)
      .send({ delta: -1, reason: 'DAMAGED', note: 'couverture déchirée', expectedQuantity: 2 })
      .expect(201);

    const lines = (await bookHistory(me.cookie, munyal).expect(200)).body as Page;
    expect(lines.next).toBeNull();
    expect(lines.items).toHaveLength(3);
    expect(lines.items.every((line) => line.listingId === munyal)).toBe(true);
    expect(lines.items[0]).toMatchObject({ type: 'DAMAGE', reason: 'DAMAGED', note: 'couverture déchirée', delta: -1, quantityAfter: 1, author: { deleted: false, name: me.name } });

    // Another shop's copy, an unknown id, a malformed one: not found, its existence not said.
    const stranger = await seller('livre-autre');
    for (const id of [munyal, randomUUID()]) {
      const res = await bookHistory(stranger.cookie, id).expect(404);
      expect(res.body.error.code).toBe('LISTING_NOT_FOUND');
    }
    expect((await bookHistory(me.cookie, 'pas-un-id').expect(404)).body.error.code).toBe('LISTING_NOT_FOUND');

    // A reader, a pending shop's seller: 403, on both routes.
    const reader = await account('lecteur');
    const pending = await seller('attente', 'PENDING');
    for (const cookie of [reader.cookie, pending.cookie]) {
      await shopHistory(cookie).expect(403);
      await bookHistory(cookie, munyal).expect(403);
    }
    expect((await shopHistory(pending.cookie).expect(403)).body.error.code).toBe('SHOP_NOT_APPROVED');
    // Signed out: 401.
    await http().get('/v1/seller/stock-movements').expect(401);
    await http().get(`/v1/seller/listings/${munyal}/stock-movements`).expect(401);
  });

  it('a deleted account reads as deleted, no name; the backfill has no author; hold lines come as they are', async () => {
    const me = await seller('auteur');
    const book = await copy(me.store.id, 3);
    // An author that is not the owner (no staff yet: a fixture), who then deletes their account.
    const gone = await account('parti');
    extraUserIds.push(gone.id);
    const now = Date.now();
    // Two holds (story 05-02; a fixture, as `StockHolds` would write them): their lines point at them.
    const hold = (status: 'EXPIRED' | 'CONVERTED', created: number) =>
      prisma.stockReservation.create({
        data: { listingId: book, storeId: me.store.id, quantity: 1, status, holderRef: `checkout-${randomUUID()}`, idempotencyKey: randomUUID(), createdAt: new Date(created), expiresAt: new Date(created + 900_000), endedAt: new Date(now) },
      });
    const expired = await hold('EXPIRED', now - 3_000);
    const sold = await hold('CONVERTED', now - 1_000);
    await insert(me.store.id, [
      { listingId: book, at: new Date(now - 5_000), type: 'OPENING_BALANCE', reason: null, delta: 2, quantityAfter: 2, actorId: null },
      { listingId: book, at: new Date(now - 4_000), type: 'RESTOCK', reason: 'RESTOCK_RECEIVED', delta: 1, quantityAfter: 3, actorId: gone.id },
      // Holds (05-02) move what is held (`heldDelta`), not the on-hand quantity: `delta` 0.
      { listingId: book, at: new Date(now - 3_000), type: 'RESERVATION', reason: null, delta: 0, heldDelta: 1, quantityAfter: 3, actorId: null, reservationId: expired.id },
      { listingId: book, at: new Date(now - 2_000), type: 'RESERVATION_RELEASE', reason: null, delta: 0, heldDelta: -1, quantityAfter: 3, actorId: null, reservationId: expired.id },
    ]);
    // A hold or a sale names no one, even with an actor set: only a seller's correction and an opening balance are authored.
    await insert(me.store.id, [
      { listingId: book, at: new Date(now - 1_000), type: 'RESERVATION', reason: null, delta: 0, heldDelta: 1, quantityAfter: 3, actorId: me.id, reservationId: sold.id },
      { listingId: book, at: new Date(now - 500), type: 'SALE', reason: null, delta: -1, heldDelta: -1, quantityAfter: 2, actorId: me.id, reservationId: sold.id },
    ]);
    await http().delete('/v1/me').set('Cookie', gone.cookie).send({ confirmation: 'SUPPRIMER', current: PASS }).expect(204);

    for (const res of [await shopHistory(me.cookie).expect(200), await bookHistory(me.cookie, book).expect(200)]) {
      const { items } = res.body as Page;
      expect(items.map((line) => [line.type, line.delta, line.heldDelta, line.quantityAfter, line.author])).toEqual([
        ['SALE', -1, -1, 2, null],
        ['RESERVATION', 0, 1, 3, null],
        ['RESERVATION_RELEASE', 0, -1, 3, null],
        ['RESERVATION', 0, 1, 3, null],
        ['RESTOCK', 1, 0, 3, { deleted: true }],
        ['OPENING_BALANCE', 2, 0, 2, null],
      ]);
      const text = JSON.stringify(res.body);
      expect(text).not.toContain(gone.name);
      expect(text).not.toContain(gone.email);
      expect(text).not.toContain(gone.id);
      expect(text).not.toContain(me.name);
    }
  });

  it('a shop whose approval was withdrawn still reads its history; one never approved (no copy) is refused', async () => {
    // Approved once (it listed a copy and corrected it), then a change asked: « Mes livres » still lists it.
    const me = await seller('retrait', 'CHANGES_REQUESTED');
    const book = await copy(me.store.id, 2);
    const now = Date.now();
    await insert(me.store.id, [
      { listingId: book, at: new Date(now - 2_000), type: 'OPENING_BALANCE', reason: null, delta: 1, quantityAfter: 1, actorId: null },
      { listingId: book, at: new Date(now - 1_000), actorId: me.id, quantityAfter: 2 },
    ]);
    for (const res of [await shopHistory(me.cookie).expect(200), await bookHistory(me.cookie, book).expect(200)]) {
      const { items } = res.body as Page;
      expect(items.map((line) => [line.type, line.quantityAfter, line.author])).toEqual([
        ['RESTOCK', 2, { deleted: false, name: me.name }],
        ['OPENING_BALANCE', 1, null],
      ]);
    }
    // Asked for changes, refused, or still a draft before ever being approved: nothing listed, 403 on both routes.
    for (const status of ['CHANGES_REQUESTED', 'REFUSED', 'DRAFT'] as const) {
      const never = await seller(`jamais-${status.toLowerCase()}`, status);
      expect((await shopHistory(never.cookie).expect(403)).body.error.code).toBe('SHOP_NOT_APPROVED');
      expect((await bookHistory(never.cookie, book).expect(403)).body.error.code).toBe('SHOP_NOT_APPROVED');
    }
  });
});
