import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { MailSender } from '../src/common/mail/mail-sender.js';
import { type Prisma, PrismaClient } from '../src/generated/prisma/client.js';
import type { BookCondition, City, StoreStatus } from '../src/generated/prisma/enums.js';
import { StockHolds, type ReserveRequest } from '../src/inventory/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createWork } from './fixtures/works.js';
import { prismaRun, recomputedSummary, storedSummary, type SummaryState } from './fixtures/stock-summary.js';
import { FakeMailSender } from './identity/account-email-helpers.js';

/**
 * Story 05-06: the per-book stock summary (`BookStockSummary`, `BookOfferSummary`) equals its
 * recomputation from "Listing" and "Store" after every writer, inside the writer's own transaction
 * (criterion 2), once it commits (criterion 4), and under concurrency (criterion 7). The writers are
 * the real ones: the API's routes (corrections, listings, shop review, storefront) and
 * `inventory/public`'s holds; the recomputation is the test's own SQL (`fixtures/stock-summary.ts`).
 *
 * The app runs on a database client whose interactive transactions call `inside` (when a test sets
 * it) after the service's work and before the commit: what it reads there is the write's own
 * transaction, and what it throws rolls the write back.
 */
const PREFIX = 'e2e-summary-';
const PASS = 'lecture8';
const PROOF = process.env.EDGE_PROXY_SECRET!;
const MINUTE = 60_000;

let ipCount = 0;
const nextIp = () => `10.56.${Math.floor(++ipCount / 250)}.${ipCount % 250}`;

function cookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown;
  const all = Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  return all.map((c) => c.split(';')[0]).join('; ');
}

type Inside = (tx: Prisma.TransactionClient) => Promise<void>;
type Work = (tx: Prisma.TransactionClient) => Promise<unknown>;

/** `db`, whose interactive transactions run `inside()` (when set) after the caller's work, before the commit. */
function observed<T extends PrismaClient>(db: T, inside: () => Inside | null): T {
  return new Proxy(db, {
    get(target, key) {
      const value = Reflect.get(target, key) as unknown;
      if (key === '$transaction')
        return (work: unknown, options?: unknown) => {
          const transaction = value as (w: unknown, o?: unknown) => Promise<unknown>;
          if (typeof work !== 'function') return transaction.call(target, work, options);
          return transaction.call(
            target,
            async (tx: Prisma.TransactionClient) => {
              const result = await (work as Work)(tx);
              await inside()?.(tx);
              return result;
            },
            options,
          );
        };
      return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(target) : value;
    },
  });
}

describe('the per-book stock summary follows every write (story 05-06)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let inside: Inside | null = null;
  let ip = nextIp();
  const http = () => {
    const agent = request(app.getHttpServer());
    const at = <T extends request.Test>(test: T) => test.set('x-binah-client-ip', ip).set('x-binah-edge', PROOF);
    return {
      post: (url: string) => at(agent.post(url)),
      patch: (url: string) => at(agent.patch(url)),
      put: (url: string) => at(agent.put(url)),
      delete: (url: string) => at(agent.delete(url)),
    };
  };
  const owners: string[] = [];

  beforeAll(async () => {
    const client = observed(new PrismaService(), () => inside);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(client)
      .overrideProvider(MailSender)
      .useValue(new FakeMailSender())
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
  });

  beforeEach(() => {
    ip = nextIp();
    inside = null;
  });

  afterAll(async () => {
    inside = null;
    const stores = await prisma.store.findMany({ where: { slug: { startsWith: PREFIX } }, select: { id: true } });
    const storeIds = stores.map((s) => s.id);
    const books = await prisma.book.findMany({ where: { slug: { startsWith: PREFIX } }, select: { id: true } });
    const bookIds = books.map((b) => b.id);
    await prisma.listing.deleteMany({ where: { OR: [{ storeId: { in: storeIds } }, { bookId: { in: bookIds } }] } });
    await prisma.photoUpload.deleteMany({ where: { storeId: { in: storeIds } } });
    await prisma.bookEdition.deleteMany({ where: { bookId: { in: bookIds } } });
    await prisma.book.deleteMany({ where: { id: { in: bookIds } } });
    const users = await prisma.user.findMany({ where: { id: { in: owners } }, select: { id: true } });
    const userIds = users.map((u) => u.id);
    await prisma.auditEntry.deleteMany({ where: { OR: [{ actorId: { in: userIds } }, { subjectId: { in: storeIds } }] } });
    await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  /** An account in `role`, signed in (its own client address: the file registers many). */
  async function account(label: string, role: 'SELLER' | 'ADMIN' | 'READER' = 'SELLER') {
    const email = `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
    ip = nextIp();
    const res = await http().post('/v1/auth/register').send({ name: label, email, password: PASS }).expect(201);
    const user = await prisma.user.update({ where: { email }, data: { role, emailVerifiedAt: new Date() }, select: { id: true } });
    owners.push(user.id);
    return { id: user.id, cookie: cookieHeader(res) };
  }

  /** A shop in `status` and `city` owned by a new account (APPROVED: reviewed, as the CHECK wants). */
  async function shop(label: string, status: StoreStatus = 'APPROVED', city: City = 'YAOUNDE') {
    const owner = await account(label, status === 'APPROVED' ? 'SELLER' : 'READER');
    const store = await prisma.store.create({
      data: {
        slug: `${PREFIX}${label}-${randomUUID().slice(0, 8)}`,
        name: `Boutique ${label}`,
        district: 'Bastos',
        city,
        ownerId: owner.id,
        status,
        ...(status === 'APPROVED' && { reviewedAt: new Date(), reviewedById: owner.id }),
        ...(status === 'PENDING' && { submittedAt: new Date() }),
      },
    });
    return { ...owner, store };
  }

  const work = (label: string) =>
    createWork(prisma, { slug: `${PREFIX}${label}-${randomUUID().slice(0, 8)}`, title: `Livre ${label} ${randomUUID().slice(0, 6)}`, author: 'Auteur Témoin' });

  /** A copy written directly (a fixture), public unless told otherwise. */
  const copy = (
    book: { id: string; editionId: string },
    storeId: string,
    data: { quantity?: number; priceXaf?: number; condition?: BookCondition; id?: string } = {},
  ) => prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId, condition: 'GOOD', priceXaf: 2500, quantity: 1, ...data } });

  const run = (db: PrismaClient | Prisma.TransactionClient) => prismaRun(db as unknown as Parameters<typeof prismaRun>[0]);
  const stored = (bookIds: string[], db: PrismaClient | Prisma.TransactionClient = prisma) => storedSummary(run(db), bookIds);
  /** The summary of `bookIds` equals its recomputation; answers it. */
  async function right(bookIds: string[], db: PrismaClient | Prisma.TransactionClient = prisma, label = ''): Promise<SummaryState> {
    const state = await stored(bookIds, db);
    expect(state, `summary ${label}`).toEqual(await recomputedSummary(run(db), bookIds));
    return state;
  }
  const inSummary = async (bookId: string) => (await stored([bookId])).books.length === 1;

  /** From now on, every write's transaction checks the summary of `bookIds` before its commit; answers what it saw. */
  function watch(bookIds: string[]): SummaryState[] {
    const seen: SummaryState[] = [];
    inside = async (tx) => void seen.push(await right(bookIds, tx, 'inside the write'));
    return seen;
  }

  const correct = (seller: { cookie: string }, listingId: string, delta: number, expectedQuantity: number, reason: string, status = 201) =>
    http().post(`/v1/seller/listings/${listingId}/stock-movements`).set('Cookie', seller.cookie).send({ delta, expectedQuantity, reason }).expect(status);

  const ask = (lines: Array<[string, number]>): ReserveRequest => ({
    holderRef: `checkout-${randomUUID()}`,
    idempotencyKey: randomUUID(),
    lines: lines.map(([listingId, quantity]) => ({ listingId, quantity })),
  });
  const holdId = (answer: Awaited<ReturnType<StockHolds['reserve']>>) => (answer as { reservations: Array<{ id: string }> }).reservations[0]!.id;

  it('stock writes keep the summary in their transaction: correction, hold of the last copy, release, expiry, sweep, sale', async () => {
    const seller = await shop('stock');
    const book = await work('stock');
    const last = await copy(book, seller.store.id, { quantity: 1 });
    const other = await shop('stock-other', 'APPROVED', 'DOUALA');
    const lone = await work('stock-lone');
    const only = await copy(lone, other.store.id, { quantity: 1 });
    await right([book.id, lone.id]);
    const holds = new StockHolds(prisma);
    const seen = watch([book.id]);

    // A correction to 0: the book leaves the summary inside the correction's transaction, then comes back.
    await correct(seller, last.id, -1, 1, 'SOLD_IN_SHOP');
    expect(seen.at(-1)!.books).toEqual([]);
    await correct(seller, last.id, 1, 0, 'COUNT_ERROR');
    expect(seen.at(-1)!.books).toHaveLength(1);

    // A hold that takes the last copy, then its release.
    const now = new Date();
    const held = await holds.reserve(ask([[last.id, 1]]), now);
    expect(held.ok).toBe(true);
    expect(seen.at(-1)!.books).toEqual([]);
    expect(await inSummary(book.id)).toBe(false);
    await holds.release(holdId(held), now);
    expect(seen.at(-1)!.books).toHaveLength(1);
    await right([book.id]);

    // Its expiry by the next touch: a hold made 20 minutes ago is overdue; the correction expires it first.
    const ago = (minutes: number) => new Date(Date.now() - minutes * MINUTE);
    await holds.reserve(ask([[last.id, 1]]), ago(20));
    expect(await inSummary(book.id)).toBe(false);
    await correct(seller, last.id, 1, 1, 'RESTOCK_RECEIVED');
    expect(seen.at(-1)!.books).toHaveLength(1);
    await correct(seller, last.id, -1, 2, 'COUNT_ERROR');
    await right([book.id]);

    // … and by the sweep.
    await holds.reserve(ask([[last.id, 1]]), ago(20));
    expect(await inSummary(book.id)).toBe(false);
    expect(await holds.expireOverdue(new Date())).toBeGreaterThanOrEqual(1);
    expect(seen.at(-1)!.books).toHaveLength(1);
    await right([book.id]);

    // A sale of the last copy.
    const sold = await holds.reserve(ask([[last.id, 1]]), new Date());
    await holds.convertToSale(holdId(sold), new Date());
    expect(seen.at(-1)!.books).toEqual([]);
    expect(await prisma.listing.findUniqueOrThrow({ where: { id: last.id }, select: { quantity: true } })).toEqual({ quantity: 0 });
    await right([book.id, lone.id]);

    // A hold that leaves stock available changes nothing the summary holds.
    await correct(seller, last.id, 2, 0, 'RESTOCK_RECEIVED');
    const before = await right([book.id]);
    await holds.reserve(ask([[last.id, 1]]), new Date());
    expect(await stored([book.id])).toEqual(before);

    // A rolled-back write leaves the summary as it was: the correction to 0 is seen inside, then undone.
    const kept = await right([lone.id]);
    inside = async (tx) => {
      expect((await stored([lone.id], tx)).books).toEqual([]);
      throw new Error('rolled back on purpose');
    };
    await correct(other, only.id, -1, 1, 'LOST', 500);
    inside = null;
    expect(await stored([lone.id])).toEqual(kept);
    expect(kept.books).toHaveLength(1);
    expect(await prisma.listing.findUniqueOrThrow({ where: { id: only.id }, select: { quantity: true } })).toEqual({ quantity: 1 });
  });

  /** A ready upload of the shop, as the photo routes leave it (listing-photos.e2e-spec.ts). */
  const upload = (storeId: string) =>
    prisma.photoUpload.create({
      data: {
        storeId,
        publicId: `${process.env.CLOUDINARY_FOLDER}/listings/${randomUUID()}`,
        status: 'READY',
        bytes: 1000,
        format: 'jpg',
        width: 1500,
        height: 2000,
        version: 1796411361n,
        readyAt: new Date(),
      },
    });

  it('listing and shop writes keep the summary: create, edit, withdraw, publish, move, delete; approve, refuse, send back, move city', async () => {
    const seller = await shop('listings');
    const book = await work('listings');
    const sibling = await copy(book, seller.store.id, { condition: 'NEW', priceXaf: 4000 });

    // Created and published with an opening balance (04-02, 05-01).
    const photo = await upload(seller.store.id);
    const created = await http()
      .post('/v1/seller/listings')
      .set('Cookie', seller.cookie)
      .send({ book: { title: book.title, author: book.author }, fromEditionId: book.editionId, condition: 'GOOD', priceXaf: 2500, quantity: 2, publish: true, photoUploadIds: [photo.id] })
      .expect(201);
    const id = created.body.id as string;
    let state = await right([book.id]);
    expect(state.offers).toHaveLength(2);
    expect(state.books).toMatchObject([{ minPriceXaf: 2500, maxPriceXaf: 4000, coverListingId: id }]);

    // Repriced, re-conditioned (04-06).
    await http().patch(`/v1/seller/listings/${id}`).set('Cookie', seller.cookie).send({ priceXaf: 5000 }).expect(200);
    state = await right([book.id]);
    expect(state.books).toMatchObject([{ minPriceXaf: 4000, maxPriceXaf: 5000, coverListingId: sibling.id }]);
    await http().patch(`/v1/seller/listings/${id}`).set('Cookie', seller.cookie).send({ condition: 'NEW' }).expect(200);
    state = await right([book.id]);
    expect(state.offers).toHaveLength(1);
    // Its publication date (no route writes it: a direct write).
    await prisma.listing.update({ where: { id: sibling.id }, data: { createdAt: new Date(Date.UTC(2025, 0, 1)) } });
    await right([book.id]);

    // Withdrawn, published again (04-06).
    await http().post(`/v1/seller/listings/${id}/withdraw`).set('Cookie', seller.cookie).expect(200);
    state = await right([book.id]);
    expect(state.offers).toEqual([expect.objectContaining({ coverListingId: sibling.id })]);
    await http().post(`/v1/seller/listings/${id}/publish`).set('Cookie', seller.cookie).expect(200);
    await right([book.id]);

    // Moved to another book (04-07): both books refreshed.
    const elsewhere = await work('listings-elsewhere');
    await http()
      .patch(`/v1/seller/listings/${id}`)
      .set('Cookie', seller.cookie)
      .send({ book: { title: elsewhere.title, author: elsewhere.author }, fromEditionId: elsewhere.editionId })
      .expect(200);
    expect((await prisma.listing.findUniqueOrThrow({ where: { id }, select: { bookId: true } })).bookId).toBe(elsewhere.id);
    state = await right([book.id, elsewhere.id]);
    expect(state.books).toHaveLength(2);

    // A draft never published: deleted (04-06), never in the summary; a public copy deleted (a direct write).
    const draft = await http()
      .post('/v1/seller/listings')
      .set('Cookie', seller.cookie)
      .send({ book: { title: book.title, author: book.author }, fromEditionId: book.editionId, condition: 'GOOD', priceXaf: 100, publish: false })
      .expect(201);
    await right([book.id]);
    await http().delete(`/v1/seller/listings/${draft.body.id}`).set('Cookie', seller.cookie).expect(204);
    await prisma.listing.delete({ where: { id: sibling.id } });
    state = await right([book.id, elsewhere.id]);
    expect(state.books.map((b) => (b as { bookId: string }).bookId)).toEqual([elsewhere.id]);

    // Shops (03-01, 03-04): a pending shop's copies are in no row; approved, they are; refused or
    // sent back, they are not. From APPROVED back to another status only a direct write does it today.
    const admin = await account('admin', 'ADMIN');
    const desk = (shopId: string, decision: string, body: object) =>
      http().post(`/v1/admin/shop-applications/${shopId}/${decision}`).set('Cookie', admin.cookie).send(body).expect(200);
    const pending = await shop('pending', 'PENDING');
    const pendingBook = await work('pending');
    await copy(pendingBook, pending.store.id);
    await right([pendingBook.id]);
    expect(await inSummary(pendingBook.id)).toBe(false);
    await desk(pending.store.id, 'approve', {});
    expect(await inSummary(pendingBook.id)).toBe(true);
    await right([pendingBook.id]);

    const refused = await shop('refused', 'PENDING');
    const refusedBook = await work('refused');
    await copy(refusedBook, refused.store.id);
    await desk(refused.store.id, 'refuse', { reason: 'Pas une librairie, raison écrite.' });
    await right([refusedBook.id]);
    expect(await inSummary(refusedBook.id)).toBe(false);
    const back = await shop('back', 'PENDING');
    const backBook = await work('back');
    await copy(backBook, back.store.id);
    await desk(back.store.id, 'request-changes', { note: 'Une photo de la devanture, svp.' });
    expect(await inSummary(backBook.id)).toBe(false);
    for (const status of ['CHANGES_REQUESTED', 'APPROVED', 'REFUSED', 'APPROVED'] as const) {
      await prisma.store.update({ where: { id: pending.store.id }, data: { status } });
      expect(await inSummary(pendingBook.id), status).toBe(status === 'APPROVED');
      await right([pendingBook.id]);
    }

    // Moved to another city (06-02, the storefront).
    await http().patch('/v1/seller/store').set('Cookie', seller.cookie).send({ changes: { city: 'KRIBI' } }).expect(200);
    state = await right([elsewhere.id]);
    expect(state.offers).toEqual([expect.objectContaining({ bookId: elsewhere.id, city: 'KRIBI' })]);

    // Writes that change nothing it holds (a threshold, a description) leave it untouched.
    const quiet = await right([elsewhere.id]);
    await http().put(`/v1/seller/listings/${id}/stock-threshold`).set('Cookie', seller.cookie).send({ threshold: 3 }).expect(200);
    await prisma.listing.update({ where: { id }, data: { description: 'Coin corné' } });
    expect(await stored([elsewhere.id])).toEqual(quiet);
  });

  describe('concurrency', () => {
    const clients: PrismaClient[] = [];
    const client = () => {
      const made = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL!, max: 1 }) });
      clients.push(made);
      return made;
    };
    afterAll(async () => {
      await Promise.all(clients.map((made) => made.$disconnect()));
    });

    it('last copy race: twenty holds, one wins, the summary is right', async () => {
      const seller = await shop('race');
      const book = await work('race');
      const last = await copy(book, seller.store.id, { quantity: 1 });
      const callers = Array.from({ length: 20 }, client);
      await Promise.all(callers.map((c) => c.$queryRaw`SELECT 1`));
      const answers = await Promise.all(callers.map((c) => new StockHolds(c).reserve(ask([[last.id, 1]]))));
      expect(answers.filter((a) => a.ok)).toHaveLength(1);
      expect(await inSummary(book.id)).toBe(false);
      await right([book.id]);
    });

    it('opposite carts: the last copies of two books, held in opposite book order, never deadlock', async () => {
      const a = client();
      const b = client();
      const [s1, s2] = await Promise.all([shop('cart-a'), shop('cart-b')]);
      // Ten rounds as they are, then ten where each cart first expires an overdue hold of its own
      // first copy (a hold made 30 minutes earlier): the expiry refreshes one book before the new holds.
      for (let round = 0; round < 20; round++) {
        const overdue = round >= 10;
        const [x, y] = await Promise.all([work(`cart-x-${round}`), work(`cart-y-${round}`)]);
        // Ids chosen so cart A's lines (id order) take book X then Y, and cart B's take Y then X.
        const [ax, ay, by, bx] = Array.from({ length: 4 }, () => randomUUID()).sort() as [string, string, string, string];
        await Promise.all([copy(x, s1.store.id, { id: ax }), copy(y, s1.store.id, { id: ay }), copy(y, s2.store.id, { id: by }), copy(x, s2.store.id, { id: bx })]);
        const now = new Date();
        if (overdue) {
          const earlier = new Date(now.getTime() - 30 * MINUTE);
          expect((await new StockHolds(prisma).reserve(ask([[ax, 1]]), earlier)).ok).toBe(true);
          expect((await new StockHolds(prisma).reserve(ask([[by, 1]]), earlier)).ok).toBe(true);
        }
        const answers = await Promise.allSettled([new StockHolds(a).reserve(ask([[ax, 1], [ay, 1]]), now), new StockHolds(b).reserve(ask([[by, 1], [bx, 1]]), now)]);
        expect(answers.map((answer) => (answer.status === 'fulfilled' ? answer.value.ok : String(answer.reason))), `round ${round}`).toEqual([true, true]);
        expect((await right([x.id, y.id])).books).toEqual([]);
      }
    });

    it('two shops of one book corrected at once: no lost update', async () => {
      const [s1, s2] = await Promise.all([shop('two-a'), shop('two-b')]);
      for (let round = 0; round < 20; round++) {
        const book = await work(`two-${round}`);
        const [c1, c2] = await Promise.all([copy(book, s1.store.id), copy(book, s2.store.id)]);
        await Promise.all([correct(s1, c1.id, -1, 1, 'LOST'), correct(s2, c2.id, -1, 1, 'LOST')]);
        expect((await right([book.id])).books, `round ${round}, both out`).toEqual([]);
        await Promise.all([correct(s1, c1.id, 1, 0, 'RESTOCK_RECEIVED'), correct(s2, c2.id, 1, 0, 'RESTOCK_RECEIVED')]);
        expect((await right([book.id])).books, `round ${round}, both back`).toMatchObject([{ shopsCount: 2 }]);
      }
    });
  });
});
