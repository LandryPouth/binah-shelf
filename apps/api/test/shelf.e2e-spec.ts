import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { type MailMessage, MailSender } from '../src/common/mail/mail-sender.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SHELF_MAX } from '../src/shelf/shelf.dto.js';
import { ShelfService } from '../src/shelf/shelf.service.js';
import { createWork } from './fixtures/works.js';
import { TERMS_VERSION } from '../src/identity/public/index.js';

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'shelf-';
const READER_PASS = 'lecture8';
const SLUG = `${PREFIX}e2e`;

/** No account email leaves the test (deleting an account tells the old address). */
class SilentMail extends MailSender {
  send(_message: MailMessage): Promise<void> {
    return Promise.resolve();
  }
}

function cookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown;
  const list = Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  return list.map((c) => c.split(';')[0]).join('; ');
}

describe('/v1/shelf (story 06-06): a reader keeps copies aside, their own only', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  let storeId: string;
  let bookId: string;
  let editionId: string;
  /** In stock, and sold out (quantity 0). */
  let inStock: string;
  let soldOut: string;
  /** A second shop, put back to PENDING by the test that needs it (story 03-01), and its copy in stock. */
  let hiddenStoreId: string;
  let hidden: string;
  /** Shops owned by a test account: removed before their owner (the owner FK is RESTRICT). */
  const ownedStoreIds: string[] = [];
  /** Accounts deleted here: anonymised, their email no longer carries the prefix. */
  const deletedIds: string[] = [];

  async function signedIn(label: string) {
    const email = `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
    const res = await http().post('/v1/auth/register').send({ name: `Aïcha ${label}`, email, password: READER_PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
    const user = await prisma.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    return { id: user.id, cookie: cookieHeader(res) };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailSender)
      .useValue(new SilentMail())
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    const store = await prisma.store.create({ data: { slug: SLUG, name: 'Étagère e2e', district: 'Akwa' } });
    const book = await createWork(prisma, { slug: SLUG, title: 'Le Vieux Nègre et la Médaille', author: 'Ferdinand Oyono' });
    storeId = store.id;
    bookId = book.id;
    editionId = book.editionId;
    const copy = (quantity: number, priceXaf: number) =>
      prisma.listing.create({ data: { bookId, editionId, storeId, priceXaf, condition: 'GOOD', quantity } });
    inStock = (await copy(2, 3500)).id;
    soldOut = (await copy(0, 2000)).id;
    hiddenStoreId = (await prisma.store.create({ data: { slug: `${PREFIX}cachee`, name: 'Librairie Cachée', district: 'Bastos' } })).id;
    hidden = (await prisma.listing.create({ data: { bookId, editionId, storeId: hiddenStoreId, priceXaf: 4200, condition: 'GOOD', quantity: 3 } })).id;
  });

  afterAll(async () => {
    const users = await prisma.user.findMany({ where: { email: { startsWith: PREFIX, endsWith: '@example.com' } }, select: { id: true } });
    const userIds = [...users.map((u) => u.id), ...deletedIds];
    await prisma.shelfItem.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.store.deleteMany({ where: { id: { in: ownedStoreIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.listing.deleteMany({ where: { storeId: { in: [storeId, hiddenStoreId] } } });
    await prisma.book.delete({ where: { id: bookId } });
    await prisma.store.deleteMany({ where: { id: { in: [storeId, hiddenStoreId] } } });
    await app.close();
  });

  it('the page no longer asks one copy: GET /v1/shelf/{listingId} is gone (story 04-09, one shelf read)', async () => {
    const reader = await signedIn('gone');
    await http().get(`/v1/shelf/${inStock}`).set('Cookie', reader.cookie).expect(404);
  });

  it('keep is idempotent and listed once: 201 then 200, one row, with its shop, price and inStock', async () => {
    const reader = await signedIn('idem');
    await http().put(`/v1/shelf/${inStock}`).set('Cookie', reader.cookie).expect(201);
    await http().put(`/v1/shelf/${inStock}`).set('Cookie', reader.cookie).expect(200);
    expect(await prisma.shelfItem.count({ where: { userId: reader.id } })).toBe(1);

    const res = await http().get('/v1/shelf').set('Cookie', reader.cookie).expect(200);
    expect(res.body).toEqual({
      items: [
        {
          listingId: inStock,
          book: { slug: SLUG, title: 'Le Vieux Nègre et la Médaille', author: 'Ferdinand Oyono' },
          store: { slug: SLUG, name: 'Étagère e2e', district: 'Akwa' },
          condition: 'GOOD',
          photoUrl: null,
          priceDropFromXaf: null,
          // The printing's language (story 15-15).
          language: 'fr',
          photoIsCover: false,
          priceXaf: 3500,
          inStock: true,
          withdrawn: false,
        },
      ],
    });
  });

  it('lists newest first, a sold-out copy stays with inStock false, and a removed one goes (204 twice)', async () => {
    const reader = await signedIn('order');
    await http().put(`/v1/shelf/${inStock}`).set('Cookie', reader.cookie).expect(201);
    await prisma.shelfItem.update({
      where: { userId_listingId: { userId: reader.id, listingId: inStock } },
      data: { createdAt: new Date(Date.now() - 60_000) },
    });
    await http().put(`/v1/shelf/${soldOut}`).set('Cookie', reader.cookie).expect(201);
    const listed = await http().get('/v1/shelf').set('Cookie', reader.cookie).expect(200);
    expect(listed.body.items.map((i: { listingId: string; inStock: boolean }) => [i.listingId, i.inStock])).toEqual([
      [soldOut, false],
      [inStock, true],
    ]);

    await http().delete(`/v1/shelf/${soldOut}`).set('Cookie', reader.cookie).expect(204);
    await http().delete(`/v1/shelf/${soldOut}`).set('Cookie', reader.cookie).expect(204);
    const after = await http().get('/v1/shelf').set('Cookie', reader.cookie).expect(200);
    expect(after.body.items.map((i: { listingId: string }) => i.listingId)).toEqual([inStock]);
  });

  it("reader B never sees or removes A's copy", async () => {
    const a = await signedIn('a');
    const b = await signedIn('b');
    await http().put(`/v1/shelf/${inStock}`).set('Cookie', a.cookie).expect(201);

    const seen = await http().get('/v1/shelf').set('Cookie', b.cookie).expect(200);
    expect(seen.body).toEqual({ items: [] });
    await http().delete(`/v1/shelf/${inStock}`).set('Cookie', b.cookie).expect(204);

    const kept = await prisma.shelfItem.findMany({ where: { listingId: inStock, userId: { in: [a.id, b.id] } } });
    expect(kept.map((row) => row.userId)).toEqual([a.id]);
    const own = await http().get('/v1/shelf').set('Cookie', a.cookie).expect(200);
    expect(own.body.items).toHaveLength(1);
  });

  it('401 without session, userId field refused', async () => {
    for (const call of [
      http().get('/v1/shelf'),
      http().put(`/v1/shelf/${inStock}`),
      http().delete(`/v1/shelf/${inStock}`),
    ]) {
      const res = await call.expect(401);
      expect(res.body.error.code).toBe('UNAUTHENTICATED');
    }

    const a = await signedIn('owner');
    const b = await signedIn('intruder');
    await http().put(`/v1/shelf/${inStock}`).set('Cookie', a.cookie).expect(201);
    const refused = [
      http().get(`/v1/shelf?userId=${a.id}`).set('Cookie', b.cookie),
      http().put(`/v1/shelf/${soldOut}?userId=${a.id}`).set('Cookie', b.cookie),
      http().put(`/v1/shelf/${soldOut}`).set('Cookie', b.cookie).send({ userId: a.id }),
      http().delete(`/v1/shelf/${inStock}`).set('Cookie', b.cookie).send({ userId: a.id }),
      http().delete(`/v1/shelf/${inStock}?userId=${a.id}`).set('Cookie', b.cookie),
    ];
    for (const call of refused) {
      const res = await call.expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
    expect(await prisma.shelfItem.findMany({ where: { userId: { in: [a.id, b.id] } }, select: { userId: true, listingId: true } })).toEqual([
      { userId: a.id, listingId: inStock },
    ]);
  });

  it('unknown listing 404, 501st copy 409', async () => {
    const reader = await signedIn('full');
    for (const id of [randomUUID(), 'not-a-uuid']) {
      const res = await http().put(`/v1/shelf/${id}`).set('Cookie', reader.cookie).expect(404);
      expect(res.body.error.code).toBe('LISTING_NOT_FOUND');
    }
    // The same pipe on every route: not a listing id, not a listing.
    for (const call of [http().delete('/v1/shelf/not-a-uuid')]) {
      const res = await call.set('Cookie', reader.cookie).expect(404);
      expect(res.body.error.code).toBe('LISTING_NOT_FOUND');
    }

    const extra = await prisma.listing.createManyAndReturn({
      data: Array.from({ length: SHELF_MAX }, (_, i) => ({ bookId, editionId, storeId, priceXaf: 1000 + i, condition: 'GOOD' as const, quantity: 1 })),
      select: { id: true },
    });
    await prisma.shelfItem.createMany({ data: extra.map((l) => ({ userId: reader.id, listingId: l.id, seenPriceXaf: 1000, seenInStock: true })) });

    const res = await http().put(`/v1/shelf/${inStock}`).set('Cookie', reader.cookie).expect(409);
    expect(res.body.error).toMatchObject({ code: 'SHELF_FULL' });
    expect(res.body.error.message).toMatch(/étagère est pleine/);
    // Already kept: still idempotent on a full shelf.
    await http().put(`/v1/shelf/${extra[0]!.id}`).set('Cookie', reader.cookie).expect(200);
    expect(await prisma.shelfItem.count({ where: { userId: reader.id } })).toBe(SHELF_MAX);

    // The copy deleted by its shop: its row goes with it (cascade).
    await prisma.listing.delete({ where: { id: extra[1]!.id } });
    expect(await prisma.shelfItem.count({ where: { userId: reader.id } })).toBe(SHELF_MAX - 1);
  });

  it("a shop not approved (03-01): its kept copy stays, not in stock and nameless; keeping it is 404 like an unknown copy", async () => {
    const reader = await signedIn('hidden');
    const other = await signedIn('hidden-other');
    await http().put(`/v1/shelf/${hidden}`).set('Cookie', reader.cookie).expect(201);
    await prisma.store.update({ where: { id: hiddenStoreId }, data: { status: 'PENDING' } });
    try {
      const listed = await http().get('/v1/shelf').set('Cookie', reader.cookie).expect(200);
      expect(listed.body.items).toEqual([
        {
          listingId: hidden,
          book: { slug: SLUG, title: 'Le Vieux Nègre et la Médaille', author: 'Ferdinand Oyono' },
          store: null,
          condition: 'GOOD',
          photoUrl: null,
          priceDropFromXaf: null,
          // The printing's language (story 15-15).
          language: 'fr',
          photoIsCover: false,
          priceXaf: 4200,
          inStock: false,
          withdrawn: false,
        },
      ]);
      expect(JSON.stringify(listed.body)).not.toMatch(/Cachée|cachee|Bastos/);

      // Keeping it answers exactly as for a copy that does not exist, kept already or not.
      // (Every answer has its own requestId: the rest of the body is compared.)
      const { requestId: _, ...unknown } = (await http().put(`/v1/shelf/${randomUUID()}`).set('Cookie', other.cookie).expect(404)).body.error;
      for (const who of [other, reader]) {
        const { requestId, ...error } = (await http().put(`/v1/shelf/${hidden}`).set('Cookie', who.cookie).expect(404)).body.error;
        expect(requestId).toEqual(expect.any(String));
        expect(error).toEqual(unknown);
      }
      expect(await prisma.shelfItem.count({ where: { userId: other.id } })).toBe(0);
      expect(await prisma.shelfItem.count({ where: { userId: reader.id } })).toBe(1);
    } finally {
      await prisma.store.update({ where: { id: hiddenStoreId }, data: { status: 'APPROVED' } });
    }

    // Approved again: the same row is back in stock, with its shop.
    const back = await http().get('/v1/shelf').set('Cookie', reader.cookie).expect(200);
    expect(back.body.items).toMatchObject([{ listingId: hidden, inStock: true, store: { slug: `${PREFIX}cachee`, name: 'Librairie Cachée', district: 'Bastos' } }]);
  });

  it('withdrawn copy shows plus disponible (story 04-06): kept, not in stock, its shop named; keeping it anew is 404', async () => {
    const reader = await signedIn('withdrawn');
    const other = await signedIn('withdrawn-other');
    await http().put(`/v1/shelf/${inStock}`).set('Cookie', reader.cookie).expect(201);
    await prisma.listing.update({ where: { id: inStock }, data: { status: 'WITHDRAWN' } });
    try {
      const listed = await http().get('/v1/shelf').set('Cookie', reader.cookie).expect(200);
      expect(listed.body.items).toEqual([
        {
          listingId: inStock,
          book: { slug: SLUG, title: 'Le Vieux Nègre et la Médaille', author: 'Ferdinand Oyono' },
          store: { slug: SLUG, name: 'Étagère e2e', district: 'Akwa' },
          condition: 'GOOD',
          photoUrl: null,
          priceDropFromXaf: null,
          // The printing's language (story 15-15).
          language: 'fr',
          photoIsCover: false,
          priceXaf: 3500,
          inStock: false,
          withdrawn: true,
        },
      ]);
      // Not newly kept, as an unknown copy; the reader who kept it still has it.
      await http().put(`/v1/shelf/${inStock}`).set('Cookie', other.cookie).expect(404);
      expect(await prisma.shelfItem.count({ where: { userId: other.id } })).toBe(0);
      expect(await prisma.shelfItem.count({ where: { userId: reader.id } })).toBe(1);
    } finally {
      await prisma.listing.update({ where: { id: inStock }, data: { status: 'PUBLISHED' } });
    }
    const back = await http().get('/v1/shelf').set('Cookie', reader.cookie).expect(200);
    expect(back.body.items).toMatchObject([{ listingId: inStock, inStock: true, withdrawn: false }]);
  });

  it('a kept copy fully held for a checkout reads not in stock, and back once given back (copiesWithStock, story 05-02)', async () => {
    const reader = await signedIn('held');
    await http().put(`/v1/shelf/${inStock}`).set('Cookie', reader.cookie).expect(201);
    // Both copies held (a fixture writes the counter as StockHolds would; inventory is its only writer in src/).
    await prisma.listing.update({ where: { id: inStock }, data: { reservedQuantity: 2 } });
    try {
      const listed = await http().get('/v1/shelf').set('Cookie', reader.cookie).expect(200);
      expect(listed.body.items).toMatchObject([{ listingId: inStock, inStock: false, withdrawn: false, store: { slug: SLUG } }]);
      // One of two held: one left, in stock.
      await prisma.listing.update({ where: { id: inStock }, data: { reservedQuantity: 1 } });
      expect((await http().get('/v1/shelf').set('Cookie', reader.cookie).expect(200)).body.items).toMatchObject([{ listingId: inStock, inStock: true }]);
    } finally {
      await prisma.listing.update({ where: { id: inStock }, data: { reservedQuantity: 0 } });
    }
  });

  it('deleting the account of a shop owner who kept copies: 204, anonymised, shelf emptied, the shop kept (owner FK RESTRICT)', async () => {
    const owner = await signedIn('owner');
    deletedIds.push(owner.id);
    const shop = await prisma.store.create({
      data: { slug: `${PREFIX}owner-${randomUUID().slice(0, 8)}`, name: 'Boutique du lecteur', district: 'Akwa', ownerId: owner.id, status: 'PENDING', submittedAt: new Date() },
    });
    ownedStoreIds.push(shop.id);
    for (const id of [inStock, soldOut]) await http().put(`/v1/shelf/${id}`).set('Cookie', owner.cookie).expect(201);

    await http().delete('/v1/me').set('Cookie', owner.cookie).send({ confirmation: 'SUPPRIMER', current: READER_PASS }).expect(204);

    expect(await prisma.user.findUnique({ where: { id: owner.id }, select: { deletedAt: true } })).toMatchObject({ deletedAt: expect.any(Date) });
    expect(await prisma.shelfItem.count({ where: { userId: owner.id } })).toBe(0);
    expect(await prisma.store.findUnique({ where: { id: shop.id }, select: { ownerId: true } })).toEqual({ ownerId: owner.id });
  });

  it('an upper-case id is the same copy on every route', async () => {
    const reader = await signedIn('case');
    const upper = inStock.toUpperCase();
    await http().put(`/v1/shelf/${upper}`).set('Cookie', reader.cookie).expect(201);
    await http().put(`/v1/shelf/${inStock}`).set('Cookie', reader.cookie).expect(200);
    expect((await http().get('/v1/shelf').set('Cookie', reader.cookie).expect(200)).body.items.map((i: { listingId: string }) => i.listingId)).toEqual([inStock]);
    await http().delete(`/v1/shelf/${upper}`).set('Cookie', reader.cookie).expect(204);
    expect(await prisma.shelfItem.count({ where: { userId: reader.id } })).toBe(0);
  });

  it('parallel keeps never pass 500, and the same copy kept at once is one row', async () => {
    const reader = await signedIn('race');
    const fill = await prisma.listing.createManyAndReturn({
      data: Array.from({ length: SHELF_MAX + 1 }, (_, i) => ({ bookId, editionId, storeId, priceXaf: 2000 + i, condition: 'GOOD' as const, quantity: 1 })),
      select: { id: true },
    });
    const [first, second, ...rest] = fill.map((l) => l.id);
    await prisma.shelfItem.createMany({ data: rest.slice(0, SHELF_MAX - 1).map((listingId) => ({ userId: reader.id, listingId, seenPriceXaf: 2000, seenInStock: true })) });

    // 499 kept: two different copies at once, only one fits.
    const statuses = (
      await Promise.all([first!, second!].map((id) => http().put(`/v1/shelf/${id}`).set('Cookie', reader.cookie)))
    ).map((res) => res.status);
    expect(statuses.sort((a, b) => a - b)).toEqual([201, 409]);
    expect(await prisma.shelfItem.count({ where: { userId: reader.id } })).toBe(SHELF_MAX);

    // Another reader, the same copy five times at once: one 201, four 200, one row.
    const other = await signedIn('race-same');
    const same = (
      await Promise.all(Array.from({ length: 5 }, () => http().put(`/v1/shelf/${inStock}`).set('Cookie', other.cookie)))
    ).map((res) => res.status);
    expect(same.sort((a, b) => a - b)).toEqual([200, 200, 200, 200, 201]);
    expect(await prisma.shelfItem.count({ where: { userId: other.id } })).toBe(1);
  });

  it('deleting the account leaves no kept copy, and touches no other reader (02-06 anonymises, no cascade)', async () => {
    const reader = await signedIn('gone');
    const other = await signedIn('stays');
    for (const id of [inStock, soldOut]) await http().put(`/v1/shelf/${id}`).set('Cookie', reader.cookie).expect(201);
    await http().put(`/v1/shelf/${inStock}`).set('Cookie', other.cookie).expect(201);
    deletedIds.push(reader.id);

    await http().delete('/v1/me').set('Cookie', reader.cookie).send({ confirmation: 'SUPPRIMER', current: READER_PASS }).expect(204);

    // The user row stays (anonymised), so only the shelf's own hook can have removed these.
    expect(await prisma.user.findUnique({ where: { id: reader.id }, select: { deletedAt: true } })).toMatchObject({ deletedAt: expect.any(Date) });
    expect(await prisma.shelfItem.count({ where: { userId: reader.id } })).toBe(0);
    expect(await prisma.shelfItem.count({ where: { userId: other.id } })).toBe(1);
  });
  it('a keep reaching the service after the account was deleted is refused (401) and writes nothing', async () => {
    const reader = await signedIn('late');
    deletedIds.push(reader.id);
    await http().delete('/v1/me').set('Cookie', reader.cookie).send({ confirmation: 'SUPPRIMER', current: READER_PASS }).expect(204);

    // The guard let it through before the deletion; the service runs after it.
    await expect(app.get(ShelfService).keep(reader.id, inStock)).rejects.toMatchObject({ status: 401 });
    expect(await prisma.shelfItem.count({ where: { userId: reader.id } })).toBe(0);
  });

  it('a keep and an account deletion at the same time: no row left behind, no deadlock', async () => {
    const reader = await signedIn('in-flight');
    deletedIds.push(reader.id);
    // Hold the reader's shelf lock so both requests are caught mid-way, then let them go together.
    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    let held!: () => void;
    const holding = new Promise<void>((resolve) => (held = resolve));
    const blocker = prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(606::int, hashtext(${reader.id}))`;
        held();
        await released;
      },
      { timeout: 20_000 },
    );
    await holding;

    const keep = http().put(`/v1/shelf/${inStock}`).set('Cookie', reader.cookie).then((res) => res.status);
    const deletion = http()
      .delete('/v1/me')
      .set('Cookie', reader.cookie)
      .send({ confirmation: 'SUPPRIMER', current: READER_PASS })
      .then((res) => res.status);
    // Wait until both are parked on a lock (at most 5 s), whichever got the account first:
    // otherwise this would only replay the sequential case above.
    let waiting = 0;
    for (let waited = 0; waited < 5_000 && waiting < 2; waited += 50) {
      const [row] = await prisma.$queryRaw<{ waiting: number }[]>`
        SELECT count(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock' AND pid <> pg_backend_pid()`;
      waiting = row?.waiting ?? 0;
      if (waiting < 2) await new Promise((resolve) => setTimeout(resolve, 50));
    }
    try {
      expect(waiting).toBeGreaterThanOrEqual(2);
    } finally {
      release();
      await blocker;
    }

    // Kept first (201, then removed by the deletion) or after it (401): never a row, never a 500.
    expect([201, 401]).toContain(await keep);
    expect(await deletion).toBe(204);
    expect(await prisma.shelfItem.count({ where: { userId: reader.id } })).toBe(0);
  });
});
