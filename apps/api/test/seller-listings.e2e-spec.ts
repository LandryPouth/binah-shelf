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
import { TERMS_VERSION } from '../src/identity/public/index.js';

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

/** What « Le livre » sends of a book: its title and author (story 04-07). */
type Typed = { title: string; author: string };

/** A good body for the book `book` (typed: title and author): « Bon état », 2 500 F, published; no quantity (1). */
const copy = (book: Typed, extra: Record<string, unknown> = {}) => ({
  book: { title: book.title, author: book.author },
  condition: 'GOOD',
  priceXaf: 2500,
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
    // Books first: an edition a shop created names it (BookEdition_proposedByStoreId_fkey, story 04-07).
    await prisma.book.deleteMany({ where: { id: { in: bookIds } } });
    await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
    const users = await prisma.user.findMany({ where: { email: { startsWith: PREFIX, endsWith: '@example.com' } }, select: { id: true } });
    const userIds = users.map((u) => u.id);
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  /** A signed-in account with `role`, and its session's cookies. */
  async function account(label: string, role: UserRole = 'READER') {
    const email = `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
    const res = await http().post('/v1/auth/register').send({ name: label, email, password: READER_PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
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
    const res = await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(await withPhoto(me.store.id, copy(book, { sellerRef: 'RAYON-B3' }))).expect(201);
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
    // The search: one card for its book (story 04-10); the shop's page: the copy itself.
    expect(found.body.items).toEqual([expect.objectContaining({ slug: book.slug, minPriceXaf: 2500, shopsCount: 1 })]);
    const shelf = await http().get('/v1/search/copies').query({ q: 'zephyrine publiee', store: me.store.slug }).expect(200);
    expect(shelf.body.items).toEqual([
      expect.objectContaining({ listingId: res.body.id, priceXaf: 2500, condition: 'GOOD', store: expect.objectContaining({ slug: me.store.slug }) }),
    ]);
    const page = await http().get(`/v1/books/${book.slug}`).expect(200);
    expect(page.body.offers).toMatchObject([{ listingId: res.body.id, store: { slug: me.store.slug } }]);
    // The seller's reference stays theirs (DTO allowlist): in no reader answer.
    for (const body of [found.body, page.body]) expect(JSON.stringify(body)).not.toMatch(/RAYON-B3|sellerRef/);
  });

  it('a copy of 120 opens its stock', async () => {
    // Story 05-01: the copy is written at 0, then inventory/public opens it, in one transaction.
    const me = await seller('ouverture');
    const book = await work('ouverture', 'Zephyrine Ouverture');
    const res = await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(await withPhoto(me.store.id, copy(book, { quantity: 120 }))).expect(201);
    expect(res.body.quantity).toBe(120);
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: res.body.id } })).quantity).toBe(120);
    const movements = await prisma.stockMovement.findMany({ where: { listingId: res.body.id } });
    expect(movements).toEqual([
      expect.objectContaining({ storeId: me.store.id, type: 'OPENING_BALANCE', reason: null, delta: 120, quantityAfter: 120, note: null, actorId: me.id }),
    ]);
    // A draft opens its stock too; left out, the quantity is 1.
    const draft = await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { publish: false, condition: 'NEW' })).expect(201);
    expect(draft.body.quantity).toBe(1);
    expect(await prisma.stockMovement.findMany({ where: { listingId: draft.body.id }, select: { type: true, delta: true, quantityAfter: true } })).toEqual([
      { type: 'OPENING_BALANCE', delta: 1, quantityAfter: 1 },
    ]);
    // A refused creation (an unknown photo) leaves neither a copy nor a movement.
    await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { quantity: 3, photoUploadIds: [randomUUID()] })).expect(400);
    expect(await prisma.listing.count({ where: { storeId: me.store.id } })).toBe(2);
    expect(await prisma.stockMovement.count({ where: { storeId: me.store.id } })).toBe(2);
  });

  it('a creation failing after its stock opened leaves neither the copy nor its movement (review P3-4)', async () => {
    // The opening balance is written in the creation's transaction: the photo row, written after it, fails here.
    const me = await seller('rollback');
    const book = await work('rollback', 'Zephyrine Rollback');
    const body = await withPhoto(me.store.id, copy(book, { quantity: 4 }));
    const [uploadId] = body.photoUploadIds as string[];
    const constraint = `e2e_stock_fails_${uploadId!.replace(/-/g, '')}`;
    // A constraint only this upload breaks (NOT VALID: the rows already there are not checked).
    await prisma.$executeRawUnsafe(`ALTER TABLE "ListingPhoto" ADD CONSTRAINT "${constraint}" CHECK ("uploadId" <> '${uploadId}'::uuid) NOT VALID`);
    try {
      const res = await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(body);
      expect(res.status).toBe(500);
    } finally {
      await prisma.$executeRawUnsafe(`ALTER TABLE "ListingPhoto" DROP CONSTRAINT "${constraint}"`);
    }
    expect(await prisma.listing.count({ where: { storeId: me.store.id } })).toBe(0);
    expect(await prisma.stockMovement.count({ where: { storeId: me.store.id } })).toBe(0);
    // The same creation, the constraint gone, opens its stock.
    const created = await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(body).expect(201);
    expect(await prisma.stockMovement.findMany({ where: { listingId: created.body.id }, select: { type: true, delta: true } })).toEqual([{ type: 'OPENING_BALANCE', delta: 4 }]);
  });

  it('a draft is in no reader answer', async () => {
    const me = await seller('brouillon');
    const book = await work('brouillon', 'Zephyrine Brouillon');
    const res = await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { publish: false })).expect(201);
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
      const res = await http().post('/v1/seller/listings').set('Cookie', who.cookie).send(copy(book)).expect(403);
      expect(res.body.error.code).toBe('SHOP_NOT_APPROVED');
      const search = await http().get('/v1/seller/editions').query({ q: 'zephyrine' }).set('Cookie', who.cookie).expect(403);
      expect(search.body.error.code).toBe('SHOP_NOT_APPROVED');
      expect((await http().get('/v1/seller/listings/shop').set('Cookie', who.cookie).expect(403)).body.error.code).toBe('SHOP_NOT_APPROVED');
    }
    for (const who of [reader, admin]) {
      const res = await http().post('/v1/seller/listings').set('Cookie', who.cookie).send(copy(book)).expect(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
      await http().get('/v1/seller/editions').query({ q: 'zephyrine' }).set('Cookie', who.cookie).expect(403);
    }
    expect((await http().post('/v1/seller/listings').send(copy(book)).expect(401)).body.error.code).toBe('UNAUTHENTICATED');
    await http().get('/v1/seller/editions').query({ q: 'zephyrine' }).expect(401);
    await http().get('/v1/seller/listings/shop').expect(401);
    expect(await prisma.listing.count({ where: { bookId: book.id } })).toBe(0);

    // A shop that loses its approval: its seller is refused from the next request.
    const me = await seller('revoquee');
    await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(await withPhoto(me.store.id, copy(book))).expect(201);
    await prisma.store.update({ where: { id: me.store.id }, data: { status: 'REFUSED' } });
    await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book)).expect(403);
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
      ['quantity 1 000 (ceiling 999, story 05-01)', { quantity: 1000 }, 'quantity'],
      ['quantity 1.5', { quantity: 1.5 }, 'quantity'],
      ['defects over 500', { description: 'é'.repeat(501) }, 'description'],
      ['defects over 500 by code points', { description: '📚'.repeat(501) }, 'description'],
      ['defects with a hidden character', { description: 'Coin​corné' }, 'description'],
      ['reference over 40', { sellerRef: 'R'.repeat(41) }, 'sellerRef'],
      ['reference with a control character', { sellerRef: 'RAYON\u0000B3' }, 'sellerRef'],
      ['unknown condition', { condition: 'FAIR' }, 'condition'],
      ['publish missing', { publish: undefined }, 'publish'],
      ['publish as text', { publish: 'true' }, 'publish'],
      ['suggestion not a UUID', { fromEditionId: 'ville-cruelle' }, 'fromEditionId'],
      ['an edition id instead of a book (story 04-07)', { editionId: book.editionId }, 'editionId'],
      ['description null', { description: null }, 'description'],
    ];
    for (const [label, change, field] of refusals) {
      const res = await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, change));
      expect(res.status, label).toBe(400);
      expect(res.body.error.code, label).toBe('VALIDATION_FAILED');
      expect(res.body.error.details.map((d: { field: string }) => d.field), label).toContain(field);
    }
    expect(await listingsOf(me.store.id)).toEqual([]);

    // The web says a refused text by its rule and bounds (review 12-02 round 1, P1-2): the real answer carries them.
    const long = await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { description: 'é'.repeat(501), sellerRef: 'R'.repeat(41) }));
    expect(long.body.error.details).toEqual(
      expect.arrayContaining([
        { field: 'description', rules: ['listingText'], limits: { min: 1, max: 500 } },
        { field: 'sellerRef', rules: ['listingText'], limits: { min: 1, max: 40 } },
      ]),
    );

    // The bounds themselves pass, texts tidied (an empty reference is none).
    const accepted: Array<Record<string, unknown>> = [
      { priceXaf: 100, quantity: 999 },
      { priceXaf: 500_000 },
      { condition: 'ACCEPTABLE', description: `  ${'📚'.repeat(498)}  x  ` },
      // « Acceptable » with no description: optional for every condition (story 04-07).
      { sellerRef: 'R'.repeat(40), description: '' },
      { sellerRef: '   ', condition: 'ACCEPTABLE' },
    ];
    for (const change of accepted)
      await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(await withPhoto(me.store.id, copy(book, change))).expect(201);
    const rows = await prisma.listing.findMany({ where: { storeId: me.store.id }, orderBy: { createdAt: 'asc' } });
    expect(rows.map((r) => [r.priceXaf, r.quantity, r.condition])).toEqual([
      [100, 999, 'GOOD'],
      [500_000, 1, 'GOOD'],
      [2500, 1, 'ACCEPTABLE'],
      [2500, 1, 'GOOD'],
      [2500, 1, 'ACCEPTABLE'],
    ]);
    expect(rows[2]!.description).toBe(`${'📚'.repeat(498)} x`);
    expect(rows[3]).toMatchObject({ sellerRef: 'R'.repeat(40), description: null });
    expect(rows[4]).toMatchObject({ sellerRef: null, description: null });
    // Every copy on the one work and edition the fixture made: typed title and author join it.
    expect(new Set(rows.map((r) => r.editionId))).toEqual(new Set([book.editionId]));

    // The database holds the same rules, whatever writes.
    const base = { bookId: book.id, editionId: book.editionId, storeId: me.store.id, condition: 'GOOD' as const };
    const refusedByDb: Array<[string, Record<string, unknown>]> = [
      ['Listing_priceXaf_range', { priceXaf: 99, quantity: 1 }],
      ['Listing_priceXaf_range', { priceXaf: 500_001, quantity: 1 }],
      ['Listing_quantity_max', { priceXaf: 2500, quantity: 1000 }],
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
      const res = await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, extra)).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
    expect(await prisma.listing.count({ where: { bookId: book.id } })).toBe(0);
    await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(await withPhoto(me.store.id, copy(book))).expect(201);
    expect(await listingsOf(me.store.id)).toHaveLength(1);
    expect(await listingsOf(other.store.id)).toHaveLength(0);
  });

  it('sellers find every edition out of stock too', async () => {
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
        // workId: story 04-04; language, rayon and pages: what a tap fills (story 04-07); no status (story 04-08).
        { id: book.editionId, workId: book.id, title, author: 'Auteur Témoin', publisher: 'Présence Africaine', format: 'POCHE', publishedYear: 1971, isbn, language: 'fr', rayon: 'ROMANS', pages: null },
        { id: second.id, workId: book.id, title, author: 'Auteur Témoin', publisher: 'Éditions Africaines', format: 'BROCHE', publishedYear: 1954, isbn: null, language: 'fr', rayon: 'ROMANS', pages: null },
      ]),
    );
    expect(res.body.items).toHaveLength(2);
    // Accents and case do not matter (06-01's normalisation); an ISBN names its edition first.
    const accented = await http().get('/v1/seller/editions').query({ q: title.replace('Zephyrine', 'ZÉPHYRINE') }).set('Cookie', me.cookie).expect(200);
    expect(accented.body.items).toHaveLength(2);
    const byIsbn = await http().get('/v1/seller/editions').query({ q: `${isbn.slice(0, 3)}-${isbn.slice(3)}` }).set('Cookie', me.cookie).expect(200);
    expect(byIsbn.body.items[0].id).toBe(book.editionId);

    // A copy of the second edition published: still both, nothing of a shop in the answer.
    const tapped = { fromEditionId: second.id, book: { title, author: 'Auteur Témoin', publisher: 'Éditions Africaines', publishedYear: 1954 } };
    await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(await withPhoto(me.store.id, copy(book, tapped))).expect(201);
    expect((await listingsOf(me.store.id)).map((l) => l.editionId)).toEqual([second.id]);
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

  describe('one form: the book typed or tapped (story 04-07)', () => {
    /** A valid ISBN-13 no test reuses: 979 + 9 random digits + its check digit. */
    const freshIsbn = () => {
      const first12 = `979${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
      let sum = 0;
      for (let i = 0; i < 12; i++) sum += Number(first12[i]) * (i % 2 === 0 ? 1 : 3);
      return `${first12}${(10 - (sum % 10)) % 10}`;
    };
    const unique = () => randomUUID().slice(0, 6);
    const worksTitled = (title: string) => prisma.book.findMany({ where: { title: { equals: title, mode: 'insensitive' } }, include: { editions: true } });
    /** Works this file made under a title the test typed (no slug prefix: the API writes its own slug). */
    const created: string[] = [];
    afterAll(async () => {
      const books = await prisma.book.findMany({ where: { title: { in: created } }, select: { id: true } });
      await prisma.listing.deleteMany({ where: { bookId: { in: books.map((b) => b.id) } } });
      await prisma.book.deleteMany({ where: { id: { in: books.map((b) => b.id) } } });
    });

    it('an unchanged suggestion publishes on its edition at once, public, « En ligne » in « Mes livres »', async () => {
      const me = await seller('suggestion');
      const title = `Ville Zéphyr ${unique()}`;
      const isbn = freshIsbn();
      const book = await work('suggestion', title, { publisher: 'Présence Africaine', publishedYear: 1954, isbn, pages: 220 });
      await prisma.book.update({ where: { id: book.id }, data: { rayon: 'ESSAIS', language: 'fr' } });
      const [suggestion] = (await http().get('/v1/seller/editions').query({ q: title.slice(0, 8) }).set('Cookie', me.cookie).expect(200)).body.items.filter(
        (e: { id: string }) => e.id === book.editionId,
      );
      expect(suggestion).toMatchObject({ title, author: 'Auteur Témoin', publisher: 'Présence Africaine', publishedYear: 1954, isbn, language: 'fr', rayon: 'ESSAIS', pages: 220 });
      const { title: t, author, publisher, publishedYear, language, rayon, pages } = suggestion;
      const body = { book: { title: t, author, publisher, publishedYear, isbn: suggestion.isbn, language, rayon, pages }, fromEditionId: suggestion.id, condition: 'GOOD', priceXaf: 2500, publish: true };
      const res = await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(await withPhoto(me.store.id, body)).expect(201);
      expect(res.body).toMatchObject({ status: 'PUBLISHED', quantity: 1, book: { slug: book.slug, title } });
      expect(res.body).not.toHaveProperty('waitingReview');
      expect(await listingsOf(me.store.id)).toEqual([expect.objectContaining({ editionId: book.editionId, bookId: book.id })]);
      expect((await http().get('/v1/search').query({ q: title }).expect(200)).body.items.map((i: { slug: string }) => i.slug)).toEqual([book.slug]);
      expect((await http().get(`/v1/books/${book.slug}`).expect(200)).body.offers.map((o: { listingId: string }) => o.listingId)).toEqual([res.body.id]);
      const mine = (await http().get('/v1/seller/listings').set('Cookie', me.cookie).expect(200)).body.items;
      expect(mine).toEqual([expect.objectContaining({ id: res.body.id, state: 'ONLINE' })]);
      // Nothing new in the catalogue.
      expect(await worksTitled(title)).toHaveLength(1);
    });

    it('a new book is created and public at once; its page shows no publisher, year, pages, language or genre', async () => {
      const me = await seller('nouveau');
      const title = `Zéphyrine Inédite ${unique()}`;
      created.push(title);
      const res = await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(await withPhoto(me.store.id, copy({ title, author: 'Plume Inconnue' }))).expect(201);
      const works = await worksTitled(title);
      expect(works).toHaveLength(1);
      expect(works[0]).toMatchObject({ rayon: null, language: null, author: 'Plume Inconnue' });
      expect(works[0]!.editions).toEqual([
        expect.objectContaining({ isbn: null, publisher: null, publishedYear: null, pages: null, proposedByStoreId: me.store.id }),
      ]);
      // The slug is the API's own, from the title.
      expect(res.body.book.slug).toBe(works[0]!.slug);
      expect(works[0]!.slug).toMatch(/^zephyrine-inedite-/);
      const page = (await http().get(`/v1/books/${works[0]!.slug}`).expect(200)).body;
      expect(page).toMatchObject({ title, publisher: null, publishedYear: null, pages: null, language: null, rayon: null, sameRayon: [] });
      expect(page.offers.map((o: { listingId: string }) => o.listingId)).toEqual([res.body.id]);
      expect((await http().get('/v1/search').query({ q: title }).expect(200)).body.items).toHaveLength(1);
      // Never shown: the creating shop.
      expect(JSON.stringify(page)).not.toMatch(/proposedBy/);
    });

    it("another shop's new book is a suggestion (story 04-08: no review, every reference is every seller's)", async () => {
      const creator = await seller('cree-par-a');
      const me = await seller('cherche-b');
      const title = `Zéphyrine Partagée ${unique()}`;
      created.push(title);
      // A draft is enough: the book exists from its first copy, published or not.
      await http().post('/v1/seller/listings').set('Cookie', creator.cookie).send(copy({ title, author: 'Plume Partagée' }, { publish: false })).expect(201);
      const [work] = await worksTitled(title);
      const found = (await http().get('/v1/seller/editions').query({ q: title.slice(0, 18) }).set('Cookie', me.cookie).expect(200)).body.items;
      expect(found).toEqual(expect.arrayContaining([expect.objectContaining({ id: work!.editions[0]!.id, workId: work!.id, title, author: 'Plume Partagée' })]));
      // Tapped, it is the copy's book: no second work.
      await http()
        .post('/v1/seller/listings')
        .set('Cookie', me.cookie)
        .send(await withPhoto(me.store.id, copy({ title, author: 'Plume Partagée' }, { fromEditionId: work!.editions[0]!.id })))
        .expect(201);
      expect(await worksTitled(title)).toHaveLength(1);
      expect((await listingsOf(me.store.id)).map((l) => l.editionId)).toEqual([work!.editions[0]!.id]);
    });

    it('same title and author, typed with other accents, case and spaces, join the work: no second one', async () => {
      const me = await seller('rejoint');
      const title = `Ville Cruelle ${unique()}`;
      const book = await work('rejoint', title);
      await prisma.book.update({ where: { id: book.id }, data: { author: 'Mongo Béti' } });
      const typed = { title: `  ${title.toLowerCase().replace(' ', '  ').replace('e', 'é')} `, author: 'MONGO  beti' };
      await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(await withPhoto(me.store.id, copy(typed))).expect(201);
      expect(await worksTitled(title)).toHaveLength(1);
      expect(await listingsOf(me.store.id)).toEqual([expect.objectContaining({ bookId: book.id, editionId: book.editionId })]);
      // Another edition typed (a publisher the work has not): the same work, a new edition.
      await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(await withPhoto(me.store.id, copy({ title, author: 'Mongo Beti' }, { book: { title, author: 'Mongo Beti', publisher: 'Clé' } }))).expect(201);
      const [only] = await worksTitled(title);
      expect(only!.editions.map((e) => e.publisher).sort()).toEqual(['Clé', null]);
      // An edited author: another book.
      created.push(title);
      await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(await withPhoto(me.store.id, copy({ title, author: 'Mongo Beti Junior' }))).expect(201);
      expect(await worksTitled(title)).toHaveLength(2);
    });

    it('required fields and one photo for every condition', async () => {
      const me = await seller('requis');
      const title = `Zéphyrine Requise ${unique()}`;
      const good = copy({ title, author: 'Auteur Requis' });
      const refusals: Array<[string, Record<string, unknown>, string]> = [
        ['no book', { book: undefined }, 'book'],
        ['no title', { book: { author: 'Auteur Requis' } }, 'book.title'],
        ['blank title', { book: { title: '   ', author: 'Auteur Requis' } }, 'book.title'],
        ['title with a control character', { book: { title: 'Ville\u0000cruelle', author: 'Auteur Requis' } }, 'book.title'],
        ['title over 200', { book: { title: 'T'.repeat(201), author: 'Auteur Requis' } }, 'book.title'],
        ['no author', { book: { title } }, 'book.author'],
        ['author of zero-width characters', { book: { title, author: '​​' } }, 'book.author'],
        ['no price', { priceXaf: undefined }, 'priceXaf'],
        ['no condition', { condition: undefined }, 'condition'],
        ['unknown genre', { book: { title, author: 'Auteur Requis', rayon: 'POESIE' } }, 'book.rayon'],
        ['language not ISO 639-1', { book: { title, author: 'Auteur Requis', language: 'fra' } }, 'book.language'],
        ['year 1449', { book: { title, author: 'Auteur Requis', publishedYear: 1449 } }, 'book.publishedYear'],
        ['pages 0', { book: { title, author: 'Auteur Requis', pages: 0 } }, 'book.pages'],
        ['a field the book has not', { book: { title, author: 'Auteur Requis', slug: 'a-moi' } }, 'book.slug'],
      ];
      for (const [label, change, field] of refusals) {
        const res = await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(await withPhoto(me.store.id, { ...good, ...change }));
        expect(res.status, label).toBe(400);
        expect(res.body.error.code, label).toBe('VALIDATION_FAILED');
        expect(res.body.error.details.map((d: { field: string }) => d.field), label).toContain(field);
      }
      const bad = await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(await withPhoto(me.store.id, copy({ title, author: 'A' }, { book: { title, author: 'A', isbn: '978-2-7087-0123-1' } }))).expect(400);
      expect(bad.body.error).toMatchObject({ code: 'ISBN_INVALID', details: [{ field: 'book.isbn', rules: ['isbn'] }] });
      for (const condition of ['NEW', 'LIKE_NEW', 'VERY_GOOD', 'GOOD', 'ACCEPTABLE']) {
        const res = await http().post('/v1/seller/listings').set('Cookie', me.cookie).send({ ...good, condition }).expect(400);
        expect(res.body.error.code, condition).toBe('PHOTO_REQUIRED');
      }
      // Nothing written: no copy, no book.
      expect(await listingsOf(me.store.id)).toEqual([]);
      expect(await worksTitled(title)).toEqual([]);
      // A draft needs no photo (A2).
      created.push(title);
      await http().post('/v1/seller/listings').set('Cookie', me.cookie).send({ ...good, condition: 'NEW', publish: false }).expect(201);
    });

    it('a known ISBN with another title is 409 ISBN_OTHER_BOOK naming that book, nothing written; with its own title it joins', async () => {
      const me = await seller('isbn');
      const isbn = freshIsbn();
      const title = `Le Pauvre Christ ${unique()}`;
      const book = await work('isbn', title, { isbn, publisher: 'Présence Africaine', publishedYear: 1956 });
      const typo = `Ville Cruelle ${unique()}`;
      const res = await http()
        .post('/v1/seller/listings')
        .set('Cookie', me.cookie)
        .send(await withPhoto(me.store.id, copy({ title: typo, author: 'Mongo Beti' }, { book: { title: typo, author: 'Mongo Beti', isbn: `${isbn.slice(0, 3)}-${isbn.slice(3)}` } })))
        .expect(409);
      expect(res.body.error).toMatchObject({
        code: 'ISBN_OTHER_BOOK',
        message: `Cet ISBN est celui de « ${title} » de Auteur Témoin.`,
        details: { edition: { id: book.editionId, workId: book.id, title, author: 'Auteur Témoin', publisher: 'Présence Africaine', publishedYear: 1956, isbn, language: 'fr', rayon: 'ROMANS' } },
      });
      expect(await listingsOf(me.store.id)).toEqual([]);
      expect(await worksTitled(typo)).toEqual([]);
      // « C'est ce livre »: its own title and author (any case), the ISBN joins that edition, whatever the typed publisher.
      await http()
        .post('/v1/seller/listings')
        .set('Cookie', me.cookie)
        .send(await withPhoto(me.store.id, copy({ title, author: 'Auteur Témoin' }, { book: { title: title.toUpperCase(), author: 'auteur temoin', isbn, publisher: 'Autre' } })))
        .expect(201);
      expect(await listingsOf(me.store.id)).toEqual([expect.objectContaining({ editionId: book.editionId })]);
      // The shared publisher is not replaced.
      expect((await prisma.bookEdition.findUniqueOrThrow({ where: { id: book.editionId } })).publisher).toBe('Présence Africaine');
    });

    it('fills blanks only: a shared work keeps its language, gains a genre it had not', async () => {
      const first = await seller('blancs-un');
      const second = await seller('blancs-deux');
      const title = `Zéphyrine Partagée ${unique()}`;
      created.push(title);
      const book = await work('blancs', title, { publisher: 'Clé' });
      await prisma.book.update({ where: { id: book.id }, data: { language: 'fr', rayon: null } });
      await http().post('/v1/seller/listings').set('Cookie', first.cookie).send(await withPhoto(first.store.id, copy(book, { book: { title, author: 'Auteur Témoin', publisher: 'Clé' } }))).expect(201);
      await http()
        .post('/v1/seller/listings')
        .set('Cookie', second.cookie)
        .send(await withPhoto(second.store.id, copy(book, { book: { title, author: 'Auteur Témoin', publisher: 'Clé', language: 'fr', rayon: 'ESSAIS', pages: 180, publishedYear: 1990 } })))
        .expect(201);
      expect(await prisma.book.findUniqueOrThrow({ where: { id: book.id } })).toMatchObject({ language: 'fr', rayon: 'ESSAIS' });
      // A year and pages typed make another edition (they differ from the empty ones): the shared one is untouched.
      expect(await prisma.bookEdition.findUniqueOrThrow({ where: { id: book.editionId } })).toMatchObject({ publisher: 'Clé', publishedYear: null, pages: null });
      expect((await prisma.listing.findMany({ where: { bookId: book.id } })).map((l) => l.editionId).filter((id) => id === book.editionId)).toHaveLength(1);
      // A third shop typing « fr » again changes nothing.
      const third = await seller('blancs-trois');
      await http().post('/v1/seller/listings').set('Cookie', third.cookie).send(await withPhoto(third.store.id, copy(book, { book: { title, author: 'Auteur Témoin', rayon: 'JEUNESSE' } }))).expect(201);
      expect(await prisma.book.findUniqueOrThrow({ where: { id: book.id } })).toMatchObject({ language: 'fr', rayon: 'ESSAIS' });
      // Another language is another printing (story 15-13): the French one is untouched.
      const fourth = await seller('blancs-quatre');
      const english = await http().post('/v1/seller/listings').set('Cookie', fourth.cookie).send(await withPhoto(fourth.store.id, copy(book, { book: { title, author: 'Auteur Témoin', language: 'en', rayon: 'JEUNESSE' } }))).expect(201);
      const { bookId } = await prisma.listing.findUniqueOrThrow({ where: { id: english.body.id } });
      expect(bookId).not.toBe(book.id);
      expect(await prisma.book.findUniqueOrThrow({ where: { id: bookId } })).toMatchObject({ language: 'en' });
      expect(await prisma.book.findUniqueOrThrow({ where: { id: book.id } })).toMatchObject({ language: 'fr', rayon: 'ESSAIS' });
    });

    describe('which printing a copy joins (story 15-13)', () => {
      type Seller = Awaited<ReturnType<typeof seller>>;
      /** A printing of the title, made by the catalogue (its edition names no shop), created after the ones before it. */
      const printing = async (title: string, language: string | null, author = 'Cal Newport') =>
        createWork(prisma, { slug: `${PREFIX}tirage-${randomUUID()}`, title, author, language });
      const titled = () => {
        const title = `Zéphyrine Tirage ${unique()}`;
        created.push(title);
        return title;
      };
      /** `POST /v1/seller/listings` of the book typed; answers the printing the copy is on. */
      async function lists(me: Seller, book: Record<string, unknown>, extra: Record<string, unknown> = {}) {
        const res = await http()
          .post('/v1/seller/listings')
          .set('Cookie', me.cookie)
          .send(await withPhoto(me.store.id, { book, condition: 'GOOD', priceXaf: 2500, publish: true, ...extra }))
          .expect(201);
        const row = await prisma.listing.findUniqueOrThrow({ where: { id: res.body.id } });
        return prisma.book.findUniqueOrThrow({ where: { id: row.bookId } });
      }
      const printingsOf = (title: string) => prisma.book.findMany({ where: { title }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
      const found = async (q: string) => (await http().get('/v1/search').query({ q, lang: 'fr' }).expect(200)).body.items as Array<{ slug: string; languages: string[] }>;

      it('a language typed: the oldest printing in it', async () => {
        const me = await seller('table-fr');
        const title = titled();
        await printing(title, 'en');
        const older = await printing(title, 'fr');
        await printing(title, 'fr');
        await printing(title, null);
        expect((await lists(me, { title, author: 'Cal Newport', language: 'fr' })).id).toBe(older.id);
        expect(await printingsOf(title)).toHaveLength(4);
      });

      it('a language no printing has, one with none: that one, which takes it', async () => {
        const me = await seller('table-blanc');
        const title = titled();
        const en = await printing(title, 'en');
        const blank = await printing(title, null);
        expect(await lists(me, { title, author: 'Cal Newport', language: 'fr' })).toMatchObject({ id: blank.id, language: 'fr' });
        expect(await printingsOf(title)).toHaveLength(2);
        expect(await prisma.book.findUniqueOrThrow({ where: { id: en.id } })).toMatchObject({ language: 'en' });
      });

      it('criterion 2: only other languages: a new printing, grouped, the other unchanged; the next shop joins it', async () => {
        const [me, other] = await Promise.all([seller('table-neuf'), seller('table-neuf-2')]);
        const title = titled();
        const en = await printing(title, 'en');
        // An English copy on sale, so that the search counts both languages.
        await lists(other, { title, author: 'Cal Newport', language: 'en' });
        const before = await prisma.book.findUniqueOrThrow({ where: { id: en.id } });
        const fr = await lists(me, { title, author: 'Newport, Cal', language: 'fr' });
        expect(fr.id).not.toBe(en.id);
        expect(fr).toMatchObject({ language: 'fr', author: 'Newport, Cal' });
        expect(await found(title)).toEqual([expect.objectContaining({ languages: ['fr', 'en'] })]);
        expect(await prisma.book.findUniqueOrThrow({ where: { id: en.id } })).toMatchObject({ title: before.title, author: before.author, language: 'en', slug: before.slug });
        const third = await seller('table-neuf-3');
        expect((await lists(third, { title, author: 'Cal Newport', language: 'fr' })).id).toBe(fr.id);
        expect(await printingsOf(title)).toHaveLength(2);
      });

      it('no language, one printing: that one', async () => {
        const me = await seller('table-sans');
        const title = titled();
        const en = await printing(title, 'en');
        expect(await lists(me, { title, author: 'Newport, Cal' })).toMatchObject({ id: en.id, language: 'en' });
        expect(await printingsOf(title)).toHaveLength(1);
      });

      it('no language, several printings: the oldest with none, made when there is none; never a guess', async () => {
        const me = await seller('table-choix');
        const title = titled();
        const fr = await printing(title, 'fr');
        const en = await printing(title, 'en');
        const made = await lists(me, { title, author: 'Cal Newport' });
        expect([fr.id, en.id]).not.toContain(made.id);
        expect(made.language).toBeNull();
        expect((await lists(me, { title, author: 'Cal Newport' })).id).toBe(made.id);
        await printing(title, null);
        expect((await lists(me, { title, author: 'Cal Newport' })).id).toBe(made.id);
        expect(await printingsOf(title)).toHaveLength(4);
      });

      it('criterion 1: « Collectif »: the same language joins it, one result; another language is another book, two results', async () => {
        const [one, two, three] = await Promise.all([seller('collectif-un'), seller('collectif-deux'), seller('collectif-trois')]);
        const title = `Mathématiques ${unique()}`;
        created.push(title);
        const first = await lists(one, { title, author: 'Collectif', language: 'fr' });
        expect((await lists(two, { title, author: 'Collectif', language: 'fr' })).id).toBe(first.id);
        expect(await found(title)).toHaveLength(1);
        const english = await lists(three, { title, author: 'Collectif', language: 'en' });
        expect(english.id).not.toBe(first.id);
        expect(english.language).toBe('en');
        expect(await found(title)).toHaveLength(2);
        // No language, two printings of that title and author: a third, never one of them.
        const unknown = await lists(one, { title, author: 'Collectif' });
        expect([first.id, english.id]).not.toContain(unknown.id);
        expect(unknown.language).toBeNull();
      });

      it('the candidates are the printings of the typed title, never of the whole work: story 15-12 puts two titles in one', async () => {
        const me = await seller('paire');
        const [title, paired] = [titled(), titled()];
        const en = await printing(title, 'en');
        const fr = await printing(paired, 'fr');
        // As a pair will: one work, two compared titles. No write of 15-13 makes one.
        await prisma.$executeRaw`UPDATE "Book" SET "workId" = ${en.id}::uuid WHERE "id" = ${fr.id}::uuid`;
        const made = await lists(me, { title, author: 'Cal Newport', language: 'fr' });
        expect(made).toMatchObject({ title, language: 'fr' });
        expect(made.id).not.toBe(fr.id);
      });

      it('a suggestion tapped then changed of language is not left unchanged', async () => {
        const me = await seller('suggestion-langue');
        const title = titled();
        const en = await printing(title, 'en');
        const fr = await lists(me, { title, author: 'Cal Newport', language: 'fr' }, { fromEditionId: en.editionId });
        expect(fr.id).not.toBe(en.id);
        expect(fr.language).toBe('fr');
        // Without a language it is the suggestion as it has it.
        expect((await lists(me, { title, author: 'Cal Newport' }, { fromEditionId: en.editionId })).id).toBe(en.id);
      });

      it('an ISBN Binah knows wins over the language typed', async () => {
        const me = await seller('isbn-langue');
        const title = titled();
        const isbn = freshIsbn();
        await printing(title, 'fr');
        const en = await createWork(prisma, { slug: `${PREFIX}isbn-${randomUUID()}`, title, author: 'Cal Newport', language: 'en' }, { isbn });
        expect(await lists(me, { title, author: 'Cal Newport', language: 'fr', isbn })).toMatchObject({ id: en.id, language: 'en' });
        expect(await printingsOf(title)).toHaveLength(2);
      });
    });

    it('a suggestion id is a hint: unknown, another book or edited, the typed book decides', async () => {
      const me = await seller('indice');
      const other = await seller('indice-autre');
      const title = `Zéphyrine Indice ${unique()}`;
      const book = await work('indice', title, { publisher: 'Clé' });
      // Another shop's book of another title: never the copy's, whatever the id says.
      const hidden = await prisma.book.create({
        data: { slug: `${PREFIX}cache-${unique()}`, title: `Cachée ${unique()}`, author: 'X', editions: { create: { proposedByStoreId: other.store.id } } },
        include: { editions: true },
      });
      for (const fromEditionId of [randomUUID(), hidden.editions[0]!.id]) {
        await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(await withPhoto(me.store.id, copy(book, { fromEditionId, book: { title, author: 'Auteur Témoin', publisher: 'Clé' } }))).expect(201);
      }
      expect((await listingsOf(me.store.id)).map((l) => l.editionId)).toEqual([book.editionId, book.editionId]);
      // The suggestion tapped, then its publisher edited: rule 3, a new edition of the same work.
      await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(await withPhoto(me.store.id, copy(book, { fromEditionId: book.editionId, book: { title, author: 'Auteur Témoin', publisher: 'Clé Poche' } }))).expect(201);
      const editions = await prisma.bookEdition.findMany({ where: { bookId: book.id } });
      expect(editions.map((e) => e.publisher).sort()).toEqual(['Clé', 'Clé Poche']);
      await prisma.listing.deleteMany({ where: { bookId: hidden.id } });
      await prisma.book.delete({ where: { id: hidden.id } });
    });

    it('two shops creating one new ISBN at the same instant: one edition, both copies on it', async () => {
      const a = await seller('course-a');
      const b = await seller('course-b');
      const title = `Zéphyrine Course ${unique()}`;
      created.push(title);
      const isbn = freshIsbn();
      const send = async (who: { cookie: string; store: { id: string } }) =>
        http().post('/v1/seller/listings').set('Cookie', who.cookie).send(await withPhoto(who.store.id, copy({ title, author: 'Auteur Course' }, { book: { title, author: 'Auteur Course', isbn } })));
      const [ra, rb] = await Promise.all([send(a), send(b)]);
      expect([ra.status, rb.status]).toEqual([201, 201]);
      const editions = await prisma.bookEdition.findMany({ where: { isbn } });
      expect(editions).toHaveLength(1);
      expect(await prisma.listing.count({ where: { editionId: editions[0]!.id } })).toBe(2);
    });
  });
});
