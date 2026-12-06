import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import pg from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { HomeService } from '../src/catalog/home.service.js';
import type { Role as UserRole, StoreStatus } from '../src/generated/prisma/enums.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { ownApprovedShop } from '../src/shops/public/index.js';
import { createWork } from './fixtures/works.js';
import { testDatabaseUrl } from './test-database-url.js';

/** Everything this file creates starts with this prefix and is deleted by it. */
const PREFIX = 'e2e-listings-';
/** A test account's password (the API's minimum: 8 characters, a digit). */
const READER_PASS = 'lecture8';
const PROOF = process.env.EDGE_PROXY_SECRET!;

let ipCount = 0;
/** One client address per test: the file stays under the 120 requests a minute of one client. */
const nextIp = () => `10.42.${Math.floor(++ipCount / 250)}.${ipCount % 250}`;

function cookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown;
  const all = Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  return all.map((c) => c.split(';')[0]).join('; ');
}

/** A good body: « Bon état », 2 500 F, quantity 1, published. */
const copy = (editionId: string, extra: Record<string, unknown> = {}) => ({
  editionId,
  condition: 'GOOD',
  priceXaf: 2500,
  quantity: 1,
  publish: true,
  ...extra,
});

describe('a seller lists a copy: /v1/seller/listings, /v1/seller/editions (story 04-02)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ip = nextIp();
  const http = () => {
    const agent = request(app.getHttpServer());
    const at = <T extends request.Test>(test: T) => test.set('x-binah-client-ip', ip).set('x-binah-edge', PROOF);
    return {
      get: (url: string) => at(agent.get(url)),
      post: (url: string) => at(agent.post(url)),
      put: (url: string) => at(agent.put(url)),
    };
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
    await prisma.photoUpload.deleteMany({ where: { storeId: { in: storeIds } } });
    await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
    await prisma.book.deleteMany({ where: { id: { in: bookIds } } });
    const users = await prisma.user.findMany({ where: { email: { startsWith: PREFIX, endsWith: '@example.com' } }, select: { id: true } });
    const userIds = users.map((u) => u.id);
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  /** A signed-in account with `role`, and its session's cookies. */
  async function account(label: string, role: UserRole = 'READER') {
    const email = `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
    const res = await http().post('/v1/auth/register').send({ name: label, email, password: READER_PASS }).expect(201);
    const user = await prisma.user.update({ where: { email }, data: { role }, select: { id: true } });
    return { id: user.id, cookie: cookieHeader(res) };
  }

  /** A SELLER account owning a shop in `status` (APPROVED: reviewed, as CHECK Store_owned_approved_reviewed wants). */
  async function seller(label: string, status: StoreStatus = 'APPROVED') {
    const who = await account(label, 'SELLER');
    const slug = `${PREFIX}${label}-${randomUUID().slice(0, 8)}`;
    const store = await prisma.store.create({
      data: {
        slug,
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

  /** A work no shop has a copy of, with its one edition (`edition` its reference). */
  async function work(label: string, title: string, edition: Parameters<typeof createWork>[2] = {}) {
    return createWork(prisma, { slug: `${PREFIX}${label}-${randomUUID().slice(0, 8)}`, title, author: 'Auteur Témoin' }, edition);
  }

  const listingsOf = (storeId: string) => prisma.listing.findMany({ where: { storeId } });

  /**
   * `body` with a ready photo of the shop `storeId` (story 04-03: a used copy is published with
   * at least one). The upload row stands for one the photo routes confirmed (listing-photos.e2e-spec.ts).
   */
  async function withPhoto(storeId: string, body: Record<string, unknown>) {
    const upload = await prisma.photoUpload.create({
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
    return { ...body, photoUploadIds: [upload.id] };
  }

  it('a published copy is found by readers', async () => {
    const me = await seller('publie');
    const book = await work('publie', 'Zephyrine Publiee');
    const res = await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(await withPhoto(me.store.id, copy(book.editionId, { sellerRef: 'RAYON-B3' }))).expect(201);
    expect(res.body).toMatchObject({
      status: 'PUBLISHED',
      condition: 'GOOD',
      priceXaf: 2500,
      quantity: 1,
      description: null,
      sellerRef: 'RAYON-B3',
      book: { slug: book.slug, title: 'Zephyrine Publiee' },
    });
    expect(Date.parse(res.body.publishedAt)).not.toBeNaN();

    const [row] = await listingsOf(me.store.id);
    expect(row).toMatchObject({ id: res.body.id, status: 'PUBLISHED', bookId: book.id, editionId: book.editionId, storeId: me.store.id });

    const found = await http().get('/v1/search').query({ q: 'zephyrine publiee' }).expect(200);
    expect(found.body.items).toEqual([
      expect.objectContaining({ listingId: res.body.id, priceXaf: 2500, condition: 'GOOD', store: expect.objectContaining({ slug: me.store.slug }) }),
    ]);
    const page = await http().get(`/v1/books/${book.slug}`).expect(200);
    expect(page.body.offers).toMatchObject([{ listingId: res.body.id, store: { slug: me.store.slug } }]);
    // The seller's reference stays theirs (DTO allowlist): in no reader answer.
    for (const body of [found.body, page.body]) expect(JSON.stringify(body)).not.toMatch(/RAYON-B3|sellerRef/);
  });

  it('a draft is in no reader answer', async () => {
    const me = await seller('brouillon');
    const book = await work('brouillon', 'Zephyrine Brouillon');
    const res = await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book.editionId, { publish: false })).expect(201);
    expect(res.body).toMatchObject({ status: 'DRAFT', publishedAt: null });
    const [row] = await listingsOf(me.store.id);
    expect(row).toMatchObject({ status: 'DRAFT', publishedAt: null, quantity: 1 });

    // Search, book page, home, shop counts, shelf: none shows it.
    expect((await http().get('/v1/search').query({ q: 'zephyrine brouillon' }).expect(200)).body.items).toEqual([]);
    expect((await http().get('/v1/books/' + book.slug).expect(200)).body.offers).toEqual([]);
    const home = await app.get(HomeService).home();
    expect(JSON.stringify(home)).not.toContain(res.body.id);
    const shop = await http().get(`/v1/stores/${me.store.slug}`).expect(200);
    expect(shop.body).toMatchObject({ inStock: 0, usedInStock: 0 });
    // The list of shops with a used copy in stock: not this one.
    const shops = await http().get('/v1/stores').query({ condition: 'USED' }).expect(200);
    expect(JSON.stringify(shops.body)).not.toContain(me.store.slug);
    const reader = await account('lectrice-brouillon');
    await http().put(`/v1/shelf/${res.body.id}`).set('Cookie', reader.cookie).expect(404);

    // A withdrawn copy (story 04-06) is no more public, in stock or not.
    await prisma.listing.update({ where: { id: res.body.id }, data: { status: 'WITHDRAWN', publishedAt: new Date() } });
    expect((await http().get('/v1/search').query({ q: 'zephyrine brouillon' }).expect(200)).body.items).toEqual([]);
    expect((await http().get('/v1/books/' + book.slug).expect(200)).body.offers).toEqual([]);
    // Published again: public again, the same copy.
    await prisma.listing.update({ where: { id: res.body.id }, data: { status: 'PUBLISHED' } });
    expect((await http().get('/v1/search').query({ q: 'zephyrine brouillon' }).expect(200)).body.items).toHaveLength(1);
  });

  it('pending shop, reader and visitor are refused', async () => {
    const book = await work('acces', 'Zephyrine Acces');
    const pending = await seller('attente', 'PENDING');
    const refused = await seller('refusee', 'REFUSED');
    const noShop = await account('sans-boutique', 'SELLER');
    const reader = await account('lecteur');
    const admin = await account('admin', 'ADMIN');
    await prisma.user.update({ where: { id: admin.id }, data: { emailVerifiedAt: new Date() } });

    for (const who of [pending, refused, noShop]) {
      const res = await http().post('/v1/seller/listings').set('Cookie', who.cookie).send(copy(book.editionId)).expect(403);
      expect(res.body.error.code).toBe('SHOP_NOT_APPROVED');
      const search = await http().get('/v1/seller/editions').query({ q: 'zephyrine' }).set('Cookie', who.cookie).expect(403);
      expect(search.body.error.code).toBe('SHOP_NOT_APPROVED');
      expect((await http().get('/v1/seller/listings/shop').set('Cookie', who.cookie).expect(403)).body.error.code).toBe('SHOP_NOT_APPROVED');
    }
    for (const who of [reader, admin]) {
      const res = await http().post('/v1/seller/listings').set('Cookie', who.cookie).send(copy(book.editionId)).expect(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
      await http().get('/v1/seller/editions').query({ q: 'zephyrine' }).set('Cookie', who.cookie).expect(403);
    }
    expect((await http().post('/v1/seller/listings').send(copy(book.editionId)).expect(401)).body.error.code).toBe('UNAUTHENTICATED');
    await http().get('/v1/seller/editions').query({ q: 'zephyrine' }).expect(401);
    await http().get('/v1/seller/listings/shop').expect(401);
    expect(await prisma.listing.count({ where: { bookId: book.id } })).toBe(0);

    // A shop that loses its approval: its seller is refused from the next request.
    const me = await seller('revoquee');
    await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(await withPhoto(me.store.id, copy(book.editionId))).expect(201);
    await prisma.store.update({ where: { id: me.store.id }, data: { status: 'REFUSED' } });
    await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book.editionId)).expect(403);
    expect(await prisma.listing.count({ where: { bookId: book.id } })).toBe(1);
  });

  it('an approval taken away meanwhile waits for the write it gates (FOR SHARE)', async () => {
    const me = await seller('verrou');
    // Another connection, as an admin's decision would come: it may wait 300 ms for a lock.
    const other = new pg.Client({ connectionString: testDatabaseUrl() });
    await other.connect();
    const refuse = async () => {
      await other.query('BEGIN');
      try {
        await other.query(`SET LOCAL lock_timeout = '300ms'`);
        await other.query(`UPDATE "Store" SET "status" = 'REFUSED' WHERE "id" = $1`, [me.store.id]);
        await other.query('COMMIT');
        return 'refused';
      } catch (error) {
        await other.query('ROLLBACK');
        return (error as { code?: string }).code;
      }
    };
    try {
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      let gated!: () => void;
      const gate = new Promise<void>((resolve) => (gated = resolve));
      const write = prisma.$transaction(async (tx) => {
        await ownApprovedShop(tx, me.id);
        gated();
        await held; // the copy's insert would run here
      });
      await gate;
      // While the write's transaction holds the shop, the decision cannot land: lock_not_available.
      expect(await refuse()).toBe('55P03');
      release();
      await write;
      // Once it committed, the decision goes through, and the next write is refused.
      expect(await refuse()).toBe('refused');
      await http().get('/v1/seller/listings/shop').set('Cookie', me.cookie).expect(403);
    } finally {
      await other.end();
    }
  });

  it('answers the caller’s approved shop for the form', async () => {
    const me = await seller('vitrine');
    const res = await http().get('/v1/seller/listings/shop').set('Cookie', me.cookie).expect(200);
    expect(res.body).toEqual({ slug: me.store.slug, name: me.store.name });
  });

  it('price, quantity, defects and reference rules', async () => {
    const me = await seller('regles');
    const book = await work('regles', 'Zephyrine Regles');
    const refusals: Array<[string, Record<string, unknown>, string]> = [
      ['price 99', { priceXaf: 99 }, 'priceXaf'],
      ['price 500 001', { priceXaf: 500_001 }, 'priceXaf'],
      ['price 2 500.5', { priceXaf: 2500.5 }, 'priceXaf'],
      ['price as text', { priceXaf: '2500' }, 'priceXaf'],
      ['quantity 0', { quantity: 0 }, 'quantity'],
      ['quantity 100', { quantity: 100 }, 'quantity'],
      ['quantity 1.5', { quantity: 1.5 }, 'quantity'],
      ['ACCEPTABLE without defects', { condition: 'ACCEPTABLE' }, 'description'],
      ['ACCEPTABLE with blank defects', { condition: 'ACCEPTABLE', description: '   ' }, 'description'],
      ['defects over 500', { description: 'é'.repeat(501) }, 'description'],
      ['defects over 500 by code points', { description: '📚'.repeat(501) }, 'description'],
      ['defects with a hidden character', { description: 'Coin​corné' }, 'description'],
      ['reference over 40', { sellerRef: 'R'.repeat(41) }, 'sellerRef'],
      ['reference with a control character', { sellerRef: 'RAYON\u0000B3' }, 'sellerRef'],
      ['unknown condition', { condition: 'FAIR' }, 'condition'],
      ['publish missing', { publish: undefined }, 'publish'],
      ['publish as text', { publish: 'true' }, 'publish'],
      ['edition not a UUID', { editionId: 'ville-cruelle' }, 'editionId'],
      ['description null', { description: null }, 'description'],
    ];
    for (const [label, change, field] of refusals) {
      const res = await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book.editionId, change));
      expect(res.status, label).toBe(400);
      expect(res.body.error.code, label).toBe('VALIDATION_FAILED');
      expect(res.body.error.details.map((d: { field: string }) => d.field), label).toContain(field);
    }
    expect(await listingsOf(me.store.id)).toEqual([]);

    // An unknown edition: nothing written.
    const unknown = await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(randomUUID())).expect(404);
    expect(unknown.body.error.code).toBe('EDITION_NOT_FOUND');
    expect(await listingsOf(me.store.id)).toEqual([]);

    // The bounds themselves pass, texts tidied (an empty reference is none).
    const accepted: Array<Record<string, unknown>> = [
      { priceXaf: 100, quantity: 99 },
      { priceXaf: 500_000 },
      { condition: 'ACCEPTABLE', description: `  ${'📚'.repeat(498)}  x  ` },
      { sellerRef: 'R'.repeat(40), description: '' },
      { sellerRef: '   ' },
    ];
    for (const change of accepted)
      await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(await withPhoto(me.store.id, copy(book.editionId, change))).expect(201);
    const rows = await prisma.listing.findMany({ where: { storeId: me.store.id }, orderBy: { createdAt: 'asc' } });
    expect(rows.map((r) => [r.priceXaf, r.quantity, r.condition])).toEqual([
      [100, 99, 'GOOD'],
      [500_000, 1, 'GOOD'],
      [2500, 1, 'ACCEPTABLE'],
      [2500, 1, 'GOOD'],
      [2500, 1, 'GOOD'],
    ]);
    expect(rows[2]!.description).toBe(`${'📚'.repeat(498)} x`);
    expect(rows[3]).toMatchObject({ sellerRef: 'R'.repeat(40), description: null });
    expect(rows[4]!.sellerRef).toBeNull();

    // The database holds the same rules, whatever writes.
    const base = { bookId: book.id, editionId: book.editionId, storeId: me.store.id, condition: 'GOOD' as const };
    const refusedByDb: Array<[string, Record<string, unknown>]> = [
      ['Listing_priceXaf_range', { priceXaf: 99, quantity: 1 }],
      ['Listing_priceXaf_range', { priceXaf: 500_001, quantity: 1 }],
      ['Listing_quantity_max', { priceXaf: 2500, quantity: 100 }],
      ['Listing_description_length', { priceXaf: 2500, quantity: 1, description: '📚'.repeat(501) }],
      ['Listing_description_length', { priceXaf: 2500, quantity: 1, description: '' }],
      ['Listing_sellerRef_length', { priceXaf: 2500, quantity: 1, sellerRef: 'R'.repeat(41) }],
      ['Listing_published_dated', { priceXaf: 2500, quantity: 1, status: 'PUBLISHED', publishedAt: null }],
    ];
    for (const [constraint, data] of refusedByDb)
      await expect(prisma.listing.create({ data: { ...base, ...data } as never }), constraint).rejects.toThrow(new RegExp(`${constraint}|check constraint`));
  });

  it('the shop is always the caller’s', async () => {
    const me = await seller('mienne');
    const other = await seller('autre');
    const book = await work('mienne', 'Zephyrine Mienne');
    for (const extra of [{ storeId: other.store.id }, { status: 'PUBLISHED' }, { shopId: other.store.id }, { bookId: book.id }, { publishedAt: '2020-01-01T00:00:00Z' }]) {
      const res = await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book.editionId, extra)).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
    expect(await prisma.listing.count({ where: { bookId: book.id } })).toBe(0);
    await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(await withPhoto(me.store.id, copy(book.editionId))).expect(201);
    expect(await listingsOf(me.store.id)).toHaveLength(1);
    expect(await listingsOf(other.store.id)).toHaveLength(0);
  });

  it('sellers find approved editions out of stock too', async () => {
    const me = await seller('editions');
    const title = `Zephyrine Ville ${randomUUID().slice(0, 4)}`;
    const isbn = `979${String(Math.floor(Math.random() * 1e10)).padStart(10, '0')}`;
    const book = await work('editions', title, { publisher: 'Présence Africaine', format: 'POCHE', publishedYear: 1971, isbn });
    const second = await prisma.bookEdition.create({ data: { bookId: book.id, publisher: 'Éditions Africaines', format: 'BROCHE', publishedYear: 1954 } });

    // No copy anywhere: readers find nothing, the seller finds both editions.
    expect((await http().get('/v1/search').query({ q: title }).expect(200)).body.items).toEqual([]);
    const res = await http().get('/v1/seller/editions').query({ q: title.toLowerCase() }).set('Cookie', me.cookie).expect(200);
    expect(res.body.items).toEqual(
      expect.arrayContaining([
        // workId and status: story 04-04 (« Une autre édition de ce livre », a pending reference).
        { id: book.editionId, workId: book.id, title, author: 'Auteur Témoin', publisher: 'Présence Africaine', format: 'POCHE', publishedYear: 1971, isbn, status: 'APPROVED' },
        { id: second.id, workId: book.id, title, author: 'Auteur Témoin', publisher: 'Éditions Africaines', format: 'BROCHE', publishedYear: 1954, isbn: null, status: 'APPROVED' },
      ]),
    );
    expect(res.body.items).toHaveLength(2);
    // Accents and case do not matter (06-01's normalisation); an ISBN names its edition first.
    const accented = await http().get('/v1/seller/editions').query({ q: title.replace('Zephyrine', 'ZÉPHYRINE') }).set('Cookie', me.cookie).expect(200);
    expect(accented.body.items).toHaveLength(2);
    const byIsbn = await http().get('/v1/seller/editions').query({ q: `${isbn.slice(0, 3)}-${isbn.slice(3)}` }).set('Cookie', me.cookie).expect(200);
    expect(byIsbn.body.items[0].id).toBe(book.editionId);

    // A copy of the second edition published: still both, nothing of a shop in the answer.
    await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(await withPhoto(me.store.id, copy(second.id))).expect(201);
    const after = await http().get('/v1/seller/editions').query({ q: title }).set('Cookie', me.cookie).expect(200);
    expect(after.body.items).toHaveLength(2);
    expect(JSON.stringify(after.body)).not.toMatch(/store|price|listing/i);

    // At most 10.
    const many = await Promise.all(Array.from({ length: 12 }, (_, i) => work(`nombreuses-${i}`, `Zephyrine Nombreuses ${i}`)));
    expect(many).toHaveLength(12);
    const capped = await http().get('/v1/seller/editions').query({ q: 'zephyrine nombreuses' }).set('Cookie', me.cookie).expect(200);
    expect(capped.body.items).toHaveLength(10);

    for (const q of ['', ' ', 'x'.repeat(101), 'a\u0000b']) {
      const bad = await http().get('/v1/seller/editions').query({ q }).set('Cookie', me.cookie).expect(400);
      expect(bad.body.error.code).toBe('INVALID_QUERY');
    }
    expect((await http().get('/v1/seller/editions').set('Cookie', me.cookie).expect(400)).body.error.code).toBe('INVALID_QUERY');
  });
});
