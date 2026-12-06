import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import type { Prisma } from '../src/generated/prisma/client.js';
import type { ListingStatus, Role as UserRole, StoreStatus } from '../src/generated/prisma/enums.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createWork } from './fixtures/works.js';

/** Everything this file creates starts with this prefix and is deleted by it. */
const PREFIX = 'e2e-stock-';
const PASS = 'lecture8';
const PROOF = process.env.EDGE_PROXY_SECRET!;

let ipCount = 0;
/** One client address per test: the file stays under the 120 requests a minute of one client. */
const nextIp = () => `10.51.${Math.floor(++ipCount / 250)}.${ipCount % 250}`;

function cookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown;
  const all = Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  return all.map((c) => c.split(';')[0]).join('; ');
}

/** A word no other row holds, so a search for it finds only this file's book (the test database keeps rows across runs). */
const uniqueWord = () => `Q${randomUUID().replace(/-/g, '')}`;

describe('« Corriger un stock »: POST /v1/seller/listings/{id}/stock-movements (story 05-01)', () => {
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

  afterAll(async () => {
    const stores = await prisma.store.findMany({ where: { slug: { startsWith: PREFIX } }, select: { id: true } });
    const storeIds = stores.map((s) => s.id);
    const books = await prisma.book.findMany({ where: { slug: { startsWith: PREFIX } }, select: { id: true } });
    const bookIds = books.map((b) => b.id);
    // Movements go with their copies (cascade).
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
    const res = await http().post('/v1/auth/register').send({ name: label, email, password: PASS }).expect(201);
    const user = await prisma.user.update({ where: { email }, data: { role }, select: { id: true } });
    return { id: user.id, cookie: cookieHeader(res) };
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
        ...(status === 'APPROVED' && { reviewedAt: new Date(), reviewedById: who.id }),
        ...(status === 'PENDING' && { submittedAt: new Date() }),
      },
    });
    return { ...who, store };
  }

  /**
   * A copy of a new work in `storeId`, written as the database had it before epic 05 (a fixture,
   * outside `src/`: the API itself opens a stock only through `inventory`).
   */
  async function copy(storeId: string, quantity: number, status: ListingStatus = 'PUBLISHED') {
    const word = uniqueWord();
    const book = await createWork(prisma, { slug: `${PREFIX}${randomUUID().slice(0, 8)}`, title: `Petit Pays ${word}`, author: 'Gaël Faye' });
    const listing = await prisma.listing.create({
      data: { bookId: book.id, editionId: book.editionId, storeId, condition: 'NEW', priceXaf: 5500, quantity, status, publishedAt: status === 'DRAFT' ? null : new Date() },
    });
    return { id: listing.id, word };
  }

  const move = (cookie: string, id: string, body: Record<string, unknown>) => http().post(`/v1/seller/listings/${id}/stock-movements`).set('Cookie', cookie).send(body);
  const quantityOf = async (id: string) => (await prisma.listing.findUniqueOrThrow({ where: { id } })).quantity;
  const movementsOf = (listingId: string) => prisma.stockMovement.findMany({ where: { listingId }, orderBy: { createdAt: 'asc' } });
  /** Resolves once a session of the test database waits on a lock in an `UPDATE "Listing"`, or `done()` is true. */
  async function waitingOnListingUpdate(done: () => boolean) {
    await vi.waitFor(
      async () => {
        if (done()) return;
        const [row] = await prisma.$queryRaw<{ n: number }[]>`
          SELECT count(*)::int AS n FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE '%UPDATE "Listing"%' AND pid <> pg_backend_pid()`;
        expect(row!.n).toBeGreaterThanOrEqual(1);
      },
      { timeout: 10_000, interval: 50 },
    );
  }

  /** A transaction of the test that runs `hold` (taking its locks) and stays open until `release`. */
  function holdOpen(hold: (tx: Prisma.TransactionClient) => Promise<unknown>) {
    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    let held!: (tx: Prisma.TransactionClient) => void;
    const ready = new Promise<Prisma.TransactionClient>((resolve) => (held = resolve));
    const done = prisma.$transaction(
      async (tx) => {
        await hold(tx);
        held(tx);
        await released;
      },
      { timeout: 30_000 },
    );
    return { ready, release, done };
  }

  /** A request started now, and whether it answered yet. */
  function started(test: request.Test) {
    const call = { settled: false, response: Promise.resolve(test).finally(() => (call.settled = true)) };
    return call;
  }

  const searchCount = async (word: string) => ((await http().get('/v1/search').query({ q: word }).expect(200)).body.items as unknown[]).length;

  it('a sale in the shop takes the copy out of the search', async () => {
    const me = await seller('vente');
    const petitPays = await copy(me.store.id, 1);
    expect(await searchCount(petitPays.word)).toBe(1);

    const res = await move(me.cookie, petitPays.id, { delta: -1, reason: 'SOLD_IN_SHOP', note: '  Vendu au   comptoir ', expectedQuantity: 1 }).expect(201);
    expect(res.body).toMatchObject({
      listingId: petitPays.id,
      quantity: 0,
      movement: { type: 'MANUAL_ADJUSTMENT', reason: 'SOLD_IN_SHOP', delta: -1, quantityAfter: 0, note: 'Vendu au comptoir' },
    });
    expect(await quantityOf(petitPays.id)).toBe(0);
    const movements = await movementsOf(petitPays.id);
    expect(movements).toHaveLength(1);
    expect(movements[0]).toMatchObject({
      storeId: me.store.id,
      type: 'MANUAL_ADJUSTMENT',
      reason: 'SOLD_IN_SHOP',
      delta: -1,
      quantityAfter: 0,
      note: 'Vendu au comptoir',
      actorId: me.id,
    });
    // A reader's search no longer finds it; the status is untouched (« Épuisé » is shown from the quantity).
    expect(await searchCount(petitPays.word)).toBe(0);
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: petitPays.id } })).status).toBe('PUBLISHED');
  });

  it('a restock is a RESTOCK; a reason of the wrong sign is refused', async () => {
    const me = await seller('reassort');
    const munyal = await copy(me.store.id, 2);
    const res = await move(me.cookie, munyal.id, { delta: 4, reason: 'RESTOCK_RECEIVED', expectedQuantity: 2 }).expect(201);
    expect(res.body).toMatchObject({ quantity: 6, movement: { type: 'RESTOCK', reason: 'RESTOCK_RECEIVED', delta: 4, quantityAfter: 6, note: null } });
    expect(await quantityOf(munyal.id)).toBe(6);

    for (const body of [
      { delta: -1, reason: 'RESTOCK_RECEIVED', expectedQuantity: 6 },
      { delta: 1, reason: 'LOST', expectedQuantity: 6 },
      { delta: 1, reason: 'DAMAGED', expectedQuantity: 6 },
      { delta: 1, reason: 'SOLD_IN_SHOP', expectedQuantity: 6 },
    ]) {
      const refused = await move(me.cookie, munyal.id, body).expect(400);
      expect(refused.body.error.code, JSON.stringify(body)).toBe('VALIDATION_FAILED');
      expect(refused.body.error.details.map((d: { field: string }) => d.field), JSON.stringify(body)).toContain('reason');
    }
    // « Erreur de comptage » goes both ways.
    await move(me.cookie, munyal.id, { delta: -2, reason: 'COUNT_ERROR', expectedQuantity: 6 }).expect(201);
    await move(me.cookie, munyal.id, { delta: 1, reason: 'COUNT_ERROR', expectedQuantity: 4 }).expect(201);
    expect(await quantityOf(munyal.id)).toBe(5);
    expect((await movementsOf(munyal.id)).map((m) => [m.type, m.delta, m.quantityAfter])).toEqual([
      ['RESTOCK', 4, 6],
      ['MANUAL_ADJUSTMENT', -2, 4],
      ['MANUAL_ADJUSTMENT', 1, 5],
    ]);
  });

  it('below 0, above 999 and a long note are refused', async () => {
    const me = await seller('bornes');
    const one = await copy(me.store.id, 1);
    const refusals: Array<[string, Record<string, unknown>, string]> = [
      ['−2 on 1', { delta: -2, reason: 'SOLD_IN_SHOP', expectedQuantity: 1 }, 'delta'],
      ['+999 on 1', { delta: 999, reason: 'RESTOCK_RECEIVED', expectedQuantity: 1 }, 'delta'],
      ['a note of 201 characters', { delta: -1, reason: 'SOLD_IN_SHOP', note: 'n'.repeat(201), expectedQuantity: 1 }, 'note'],
      ['a note of 201 characters by code points', { delta: -1, reason: 'SOLD_IN_SHOP', note: '📚'.repeat(201), expectedQuantity: 1 }, 'note'],
      ['a note with a hidden character', { delta: -1, reason: 'SOLD_IN_SHOP', note: 'zéro​largeur', expectedQuantity: 1 }, 'note'],
      ['a null note', { delta: -1, reason: 'SOLD_IN_SHOP', note: null, expectedQuantity: 1 }, 'note'],
      ['delta 0', { delta: 0, reason: 'COUNT_ERROR', expectedQuantity: 1 }, 'delta'],
      ['delta 1.5', { delta: 1.5, reason: 'COUNT_ERROR', expectedQuantity: 1 }, 'delta'],
      ['delta as text', { delta: '-1', reason: 'SOLD_IN_SHOP', expectedQuantity: 1 }, 'delta'],
      ['no reason', { delta: -1, expectedQuantity: 1 }, 'reason'],
      ['an unknown reason', { delta: -1, reason: 'STOLEN', expectedQuantity: 1 }, 'reason'],
      ['no expected quantity', { delta: -1, reason: 'SOLD_IN_SHOP' }, 'expectedQuantity'],
      ['an unknown field', { delta: -1, reason: 'SOLD_IN_SHOP', expectedQuantity: 1, type: 'ADMIN_CORRECTION' }, 'type'],
    ];
    for (const [label, body, field] of refusals) {
      const res = await move(me.cookie, one.id, body);
      expect(res.status, label).toBe(400);
      expect(res.body.error.code, label).toBe('VALIDATION_FAILED');
      expect(res.body.error.details.map((d: { field: string }) => d.field), label).toContain(field);
    }
    expect(await quantityOf(one.id)).toBe(1);
    expect(await movementsOf(one.id)).toEqual([]);

    // The bounds themselves pass: 1 → 999 → 0, a note of 200 characters.
    await move(me.cookie, one.id, { delta: 998, reason: 'RESTOCK_RECEIVED', note: '📚'.repeat(200), expectedQuantity: 1 }).expect(201);
    await move(me.cookie, one.id, { delta: -999, reason: 'COUNT_ERROR', expectedQuantity: 999 }).expect(201);
    expect(await quantityOf(one.id)).toBe(0);
    // At 0, « − » has nothing to take.
    await move(me.cookie, one.id, { delta: -1, reason: 'LOST', expectedQuantity: 0 }).expect(400);

    // The database holds the same bounds, whatever writes.
    await expect(prisma.listing.update({ where: { id: one.id }, data: { quantity: 1000 } })).rejects.toThrow(/Listing_quantity_max|check constraint/);
    const base = { listingId: one.id, storeId: me.store.id };
    const refusedByDb: Array<[string, Record<string, unknown>]> = [
      ['StockMovement_note_length', { type: 'MANUAL_ADJUSTMENT', reason: 'COUNT_ERROR', delta: 1, quantityAfter: 1, note: 'n'.repeat(201) }],
      ['StockMovement_note_length', { type: 'MANUAL_ADJUSTMENT', reason: 'COUNT_ERROR', delta: 1, quantityAfter: 1, note: '' }],
      ['StockMovement_quantity_after', { type: 'MANUAL_ADJUSTMENT', reason: 'COUNT_ERROR', delta: 1, quantityAfter: 1000 }],
      ['StockMovement_delta_not_zero', { type: 'MANUAL_ADJUSTMENT', reason: 'COUNT_ERROR', delta: 0, quantityAfter: 1 }],
      ['StockMovement_reason_type', { type: 'RESTOCK', reason: 'RESTOCK_RECEIVED', delta: -1, quantityAfter: 1 }],
      ['StockMovement_reason_type', { type: 'MANUAL_ADJUSTMENT', reason: 'LOST', delta: -1, quantityAfter: 1 }],
      ['StockMovement_correction_reason', { type: 'DAMAGE', delta: -1, quantityAfter: 1 }],
      ['StockMovement_opening', { type: 'OPENING_BALANCE', delta: 2, quantityAfter: 3 }],
    ];
    for (const [constraint, data] of refusedByDb)
      await expect(prisma.stockMovement.create({ data: { ...base, ...data } as never }), constraint).rejects.toThrow(new RegExp(`${constraint}|check constraint`));
  });

  it('two identical corrections move the stock once', async () => {
    const me = await seller('double');
    const three = await copy(me.store.id, 3);
    const body = { delta: -1, reason: 'SOLD_IN_SHOP', expectedQuantity: 3 };
    const answers = await Promise.all([move(me.cookie, three.id, body), move(me.cookie, three.id, body)]);
    expect(answers.map((res) => res.status).sort((a, b) => a - b)).toEqual([201, 409]);
    const conflict = answers.find((res) => res.status === 409)!;
    expect(conflict.body.error).toMatchObject({ code: 'STOCK_CHANGED', message: 'Le stock de ce livre vient de changer.' });
    expect(await quantityOf(three.id)).toBe(2);
    expect(await movementsOf(three.id)).toHaveLength(1);

    // A stale screen (it still shows 3) is refused the same way, and nothing moves.
    const stale = await move(me.cookie, three.id, { delta: 1, reason: 'RESTOCK_RECEIVED', expectedQuantity: 3 }).expect(409);
    expect(stale.body.error.code).toBe('STOCK_CHANGED');
    expect(await quantityOf(three.id)).toBe(2);
    expect(await movementsOf(three.id)).toHaveLength(1);
  });

  it('another shop is 404, other roles 403, signed out 401', async () => {
    const me = await seller('acces');
    const other = await seller('voisin');
    const theirs = await copy(other.store.id, 2);
    const body = { delta: -1, reason: 'SOLD_IN_SHOP', expectedQuantity: 2 };

    const notFound = await move(me.cookie, theirs.id, body).expect(404);
    expect(notFound.body.error.code).toBe('LISTING_NOT_FOUND');
    // Unknown, or not a UUID: the same answer.
    expect((await move(me.cookie, randomUUID(), body).expect(404)).body.error.code).toBe('LISTING_NOT_FOUND');
    expect((await move(me.cookie, 'petit-pays', body).expect(404)).body.error.code).toBe('LISTING_NOT_FOUND');

    const reader = await account('lecteur');
    await move(reader.cookie, theirs.id, body).expect(403);
    const admin = await account('admin', 'ADMIN');
    await prisma.user.update({ where: { id: admin.id }, data: { emailVerifiedAt: new Date() } });
    await move(admin.cookie, theirs.id, body).expect(403);
    // The owner of the copy, whose shop waits for its review (or had its approval taken away): 403 SHOP_NOT_APPROVED.
    await prisma.store.update({ where: { id: other.store.id }, data: { status: 'PENDING', submittedAt: new Date(), reviewedAt: null, reviewedById: null } });
    const pending = await move(other.cookie, theirs.id, body).expect(403);
    expect(pending.body.error.code).toBe('SHOP_NOT_APPROVED');
    await http().post(`/v1/seller/listings/${theirs.id}/stock-movements`).send(body).expect(401);

    expect(await quantityOf(theirs.id)).toBe(2);
    expect(await movementsOf(theirs.id)).toEqual([]);
  });

  it('a draft and a withdrawn copy are corrected and keep their status', async () => {
    const me = await seller('statuts');
    const draft = await copy(me.store.id, 2, 'DRAFT');
    const withdrawn = await copy(me.store.id, 1, 'WITHDRAWN');
    await move(me.cookie, draft.id, { delta: 3, reason: 'RESTOCK_RECEIVED', expectedQuantity: 2 }).expect(201);
    await move(me.cookie, withdrawn.id, { delta: -1, reason: 'DAMAGED', note: 'Couverture déchirée', expectedQuantity: 1 }).expect(201);
    expect(await prisma.listing.findUniqueOrThrow({ where: { id: draft.id } })).toMatchObject({ status: 'DRAFT', quantity: 5 });
    expect(await prisma.listing.findUniqueOrThrow({ where: { id: withdrawn.id } })).toMatchObject({ status: 'WITHDRAWN', quantity: 0 });
    expect((await movementsOf(draft.id)).map((m) => m.type)).toEqual(['RESTOCK']);
    expect((await movementsOf(withdrawn.id)).map((m) => [m.type, m.reason, m.note])).toEqual([['DAMAGE', 'DAMAGED', 'Couverture déchirée']]);
    // Neither is public: a correction never publishes.
    expect(await searchCount(draft.word)).toBe(0);
  });

  it('a stock changed while the correction waits on the row is 409, nothing written (review P3-5)', async () => {
    const me = await seller('attente');
    const three = await copy(me.store.id, 3);
    // Another write holds the copy's row (a second tap, a sale): the correction waits for it.
    const other = holdOpen((tx) => tx.$queryRaw`SELECT "id" FROM "Listing" WHERE "id" = ${three.id}::uuid FOR UPDATE`);
    const tx = await other.ready;
    const call = started(move(me.cookie, three.id, { delta: -1, reason: 'SOLD_IN_SHOP', expectedQuantity: 3 }));
    await waitingOnListingUpdate(() => call.settled);
    expect(call.settled).toBe(false);
    // It changes the stock and commits (a fixture: the API itself writes it only through inventory).
    await tx.$executeRaw`UPDATE "Listing" SET "quantity" = 2 WHERE "id" = ${three.id}::uuid`;
    other.release();
    await other.done;

    const res = await call.response;
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('STOCK_CHANGED');
    expect(await quantityOf(three.id)).toBe(2);
    expect(await movementsOf(three.id)).toEqual([]);
  });

  it('a corrected copy is never deleted: its history is kept (review P2-1)', async () => {
    const me = await seller('historique');
    const book = await copy(me.store.id, 3);
    const listingRow = async (id: string) =>
      ((await http().get('/v1/seller/listings').set('Cookie', me.cookie).expect(200)).body.items as Array<{ id: string; deletable: boolean }>).find((row) => row.id === id);

    // Published, corrected −2, withdrawn, then the desk refuses its reference (04-05): deletable before epic 05.
    await move(me.cookie, book.id, { delta: -2, reason: 'DAMAGED', expectedQuantity: 3 }).expect(201);
    await http().post(`/v1/seller/listings/${book.id}/withdraw`).set('Cookie', me.cookie).expect(200);
    const { bookId, editionId } = await prisma.listing.findUniqueOrThrow({ where: { id: book.id }, select: { bookId: true, editionId: true } });
    await prisma.bookEdition.update({ where: { id: editionId }, data: { status: 'REFUSED', reviewNote: 'Fiche illisible, à refaire.', reviewedAt: new Date() } });
    await prisma.book.update({ where: { id: bookId }, data: { status: 'REFUSED' } });

    expect(await listingRow(book.id)).toMatchObject({ state: 'REFUSED', deletable: false });
    const refused = await http().delete(`/v1/seller/listings/${book.id}`).set('Cookie', me.cookie).expect(409);
    expect(refused.body.error).toMatchObject({
      code: 'STOCK_HISTORY_KEPT',
      message: 'Le stock de ce livre a déjà été corrigé : son historique est gardé, ce livre ne peut plus être supprimé.',
    });
    expect(await prisma.listing.count({ where: { id: book.id } })).toBe(1);
    expect((await movementsOf(book.id)).map((m) => [m.type, m.delta, m.quantityAfter])).toEqual([['DAMAGE', -2, 1]]);

    // Whatever made it deletable: a draft never published, once corrected, is kept too.
    const corrected = await copy(me.store.id, 1, 'DRAFT');
    await move(me.cookie, corrected.id, { delta: 1, reason: 'RESTOCK_RECEIVED', expectedQuantity: 1 }).expect(201);
    expect(await listingRow(corrected.id)).toMatchObject({ deletable: false });
    expect((await http().delete(`/v1/seller/listings/${corrected.id}`).set('Cookie', me.cookie).expect(409)).body.error.code).toBe('STOCK_HISTORY_KEPT');
    expect(await movementsOf(corrected.id)).toHaveLength(1);

    // A draft with its opening balance only still goes, its movement with it.
    const draft = await copy(me.store.id, 2, 'DRAFT');
    await prisma.stockMovement.create({ data: { listingId: draft.id, storeId: me.store.id, type: 'OPENING_BALANCE', delta: 2, quantityAfter: 2, actorId: me.id } });
    expect(await listingRow(draft.id)).toMatchObject({ deletable: true });
    await http().delete(`/v1/seller/listings/${draft.id}`).set('Cookie', me.cookie).expect(204);
    expect(await prisma.listing.count({ where: { id: draft.id } })).toBe(0);
    expect(await movementsOf(draft.id)).toEqual([]);
  });
});
