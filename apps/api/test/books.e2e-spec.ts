import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { BooksService } from '../src/catalog/books.service.js';
import { HOME_MAX_AGE_S } from '../src/catalog/home.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('GET /v1/books/:slug', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('seed exists: the seeded book is in the database with its listing', async () => {
    const prisma = app.get(PrismaService);
    const book = await prisma.book.findUnique({
      where: { slug: 'les-impatientes' },
      include: { listings: { include: { store: true } } },
    });
    expect(book?.title).toBe('Les Impatientes');
    expect(book?.listings).toHaveLength(1);
    expect(book?.listings[0]?.store.name).toBe('Page 237');
  });

  it('returns the seeded book with its listing', async () => {
    const res = await request(app.getHttpServer()).get('/v1/books/les-impatientes').expect(200);
    expect(res.body).toMatchObject({
      slug: 'les-impatientes',
      title: 'Les Impatientes',
      author: 'Djaïli Amadou Amal',
      isbn: null,
      rayon: 'ROMANS',
      language: 'fr',
      publisher: 'Emmanuelle Collas',
      publishedYear: 2020,
      format: 'BROCHE',
      pages: null,
      listing: {
        store: { slug: 'page-237', name: 'Page 237', district: 'Bastos', city: 'YAOUNDE' },
        priceXaf: 7500,
        condition: 'NEW',
        quantity: 3,
        photoUrl: null,
      },
      lastCopy: false,
    });
    expect(res.body.listing.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.body).not.toHaveProperty('otherShopsCount');
    expect(res.body).not.toHaveProperty('otherCopies');
  });

  it('prefers a listing with stock over an older sold-out one', async () => {
    const prisma = app.get(PrismaService);
    const slug = 'e2e-stock-choice';
    const book = await prisma.book.create({ data: { slug, title: 'Choix du stock', author: 'Test' } });
    const soldOut = await prisma.store.create({ data: { slug: `${slug}-a`, name: 'Épuisée', district: 'Mvog-Ada' } });
    const inStock = await prisma.store.create({ data: { slug: `${slug}-b`, name: 'En stock', district: 'Essos' } });
    try {
      await prisma.listing.create({
        data: { bookId: book.id, storeId: soldOut.id, priceXaf: 5000, condition: 'GOOD', quantity: 0, createdAt: new Date('2026-01-01') },
      });
      await prisma.listing.create({
        data: { bookId: book.id, storeId: inStock.id, priceXaf: 6000, condition: 'NEW', quantity: 2, createdAt: new Date('2026-02-01') },
      });
      const res = await request(app.getHttpServer()).get(`/v1/books/${slug}`).expect(200);
      expect(res.body.listing.store.name).toBe('En stock');
      expect(res.body.listing.quantity).toBe(2);
    } finally {
      await prisma.listing.deleteMany({ where: { bookId: book.id } });
      await prisma.book.delete({ where: { id: book.id } });
      await prisma.store.deleteMany({ where: { id: { in: [soldOut.id, inStock.id] } } });
    }
  });

  it('404 on unknown slug', async () => {
    const res = await request(app.getHttpServer()).get('/v1/books/nope').expect(404);
    expect(res.body.error).toMatchObject({ code: 'BOOK_NOT_FOUND', message: 'Ce livre est introuvable.' });
  });

  it('exposes no internal id but the copies\' own', async () => {
    const res = await request(app.getHttpServer()).get('/v1/books/une-vie-de-boy').expect(200);
    const text = JSON.stringify(res.body);
    expect(text).not.toMatch(/bookId|storeId|createdAt|updatedAt/);
    // The only `id` is the copy shown (the page's address names it); others are `listingId`.
    expect(text.match(/"id"/g)).toHaveLength(1);
  });

  describe('rule P5: what the page may say of other shops', () => {
    type Fixture = { slug: string; listings: Record<string, string>; stores: Record<string, string> };
    let created: { bookIds: string[]; storeIds: string[] };

    beforeEach(() => {
      created = { bookIds: [], storeIds: [] };
      // Each test reads its own fixtures' rail: no rail kept from the one before.
      const books = app.get(BooksService);
      books.railMaxAgeMs = 0;
      (books as unknown as { rails: Map<unknown, unknown> }).rails.clear();
    });

    afterEach(async () => {
      app.get(BooksService).railMaxAgeMs = HOME_MAX_AGE_S * 1000;
      const prisma = app.get(PrismaService);
      await prisma.listing.deleteMany({ where: { bookId: { in: created.bookIds } } });
      await prisma.book.deleteMany({ where: { id: { in: created.bookIds } } });
      await prisma.store.deleteMany({ where: { id: { in: created.storeIds } } });
    });

    /** A book in rayon RELIGION and its copies: `[key, shop, price, quantity]`; a shop key repeated is one shop. */
    async function fixture(slug: string, copies: [key: string, shop: string, priceXaf: number, quantity: number][]): Promise<Fixture> {
      const prisma = app.get(PrismaService);
      const book = await prisma.book.create({ data: { slug, title: `Livre ${slug}`, author: 'Test', rayon: 'RELIGION' } });
      created.bookIds.push(book.id);
      const stores: Record<string, string> = {};
      const listings: Record<string, string> = {};
      let day = 1;
      for (const [key, shop, priceXaf, quantity] of copies) {
        if (!stores[shop]) {
          const store = await prisma.store.create({ data: { slug: `${slug}-${shop}`, name: `Boutique ${shop}`, district: 'Bastos', city: 'DOUALA' } });
          created.storeIds.push(store.id);
          stores[shop] = store.id;
        }
        const listing = await prisma.listing.create({
          data: { bookId: book.id, storeId: stores[shop], priceXaf, condition: 'GOOD', quantity, createdAt: new Date(`2026-01-${String(day++).padStart(2, '0')}`) },
        });
        listings[key] = listing.id;
      }
      return { slug, listings, stores };
    }

    const get = (slug: string, query = '') => request(app.getHttpServer()).get(`/v1/books/${slug}${query}`).expect(200);

    it('no other shop with stock 3', async () => {
      const f = await fixture('e2e-p5-three', [['shown', 'a', 5000, 3], ['b', 'b', 4000, 2], ['c', 'c', 3000, 1]]);
      const res = await get(f.slug, `?listing=${f.listings.shown}`);
      expect(res.body.listing.id).toBe(f.listings.shown);
      expect(res.body.lastCopy).toBe(false);
      expect(res.body).not.toHaveProperty('otherShopsCount');
      expect(res.body).not.toHaveProperty('otherCopies');
      expect(JSON.stringify(res.body)).not.toContain('Boutique b');
      expect(JSON.stringify(res.body)).not.toContain('Boutique c');
    });

    it('last copy counts the other shops, lists none', async () => {
      const f = await fixture('e2e-p5-last', [
        ['shown', 'a', 5000, 1],
        ['sameShopOut', 'a', 9000, 0],
        ['b', 'b', 4000, 2],
        ['c', 'c', 3000, 1],
        ['soldOut', 'd', 3000, 0],
      ]);
      const res = await get(f.slug, `?listing=${f.listings.shown}`);
      expect(res.body).toMatchObject({ lastCopy: true, otherShopsCount: 2 });
      expect(res.body).not.toHaveProperty('otherCopies');
      expect(JSON.stringify(res.body)).not.toContain('Boutique b');
    });

    it("sold out lists the other shops' copies, cheapest first", async () => {
      const f = await fixture('e2e-p5-out', [
        ['shown', 'a', 5000, 0],
        ['sameShopOut', 'a', 1000, 0],
        ['dear', 'b', 7800, 2],
        ['cheap', 'c', 3800, 1],
        ['middle', 'd', 4500, 1],
      ]);
      const res = await get(f.slug, `?listing=${f.listings.shown}`);
      expect(res.body.listing).toMatchObject({ id: f.listings.shown, quantity: 0 });
      expect(res.body.lastCopy).toBe(false);
      expect(res.body).not.toHaveProperty('otherShopsCount');
      expect(res.body.otherCopies).toEqual([
        { listingId: f.listings.cheap, store: { slug: `${f.slug}-c`, name: 'Boutique c', district: 'Bastos', city: 'DOUALA' }, condition: 'GOOD', priceXaf: 3800 },
        { listingId: f.listings.middle, store: { slug: `${f.slug}-d`, name: 'Boutique d', district: 'Bastos', city: 'DOUALA' }, condition: 'GOOD', priceXaf: 4500 },
        { listingId: f.listings.dear, store: { slug: `${f.slug}-b`, name: 'Boutique b', district: 'Bastos', city: 'DOUALA' }, condition: 'GOOD', priceXaf: 7800 },
      ]);
    });

    it('P5 is per shop: a copy at 1 beside the same shop\'s other copy in stock is not the last one', async () => {
      const f = await fixture('e2e-p5-shop-last', [['shown', 'a', 5000, 1], ['sameShop', 'a', 9000, 4], ['b', 'b', 4000, 2]]);
      const res = await get(f.slug, `?listing=${f.listings.shown}`);
      expect(res.body.lastCopy).toBe(false);
      expect(res.body).not.toHaveProperty('otherShopsCount');
      expect(res.body).not.toHaveProperty('otherCopies');
      expect(res.body).not.toHaveProperty('sameShopCopy');
    });

    it('P5 is per shop: a sold-out copy points to its shop\'s copy in stock, never to other shops', async () => {
      const f = await fixture('e2e-p5-shop-out', [
        ['shown', 'a', 5000, 0],
        ['dear', 'a', 9000, 3],
        ['cheap', 'a', 6000, 1],
        ['b', 'b', 1000, 2],
      ]);
      const res = await get(f.slug, `?listing=${f.listings.shown}`);
      expect(res.body.listing).toMatchObject({ id: f.listings.shown, quantity: 0 });
      expect(res.body.lastCopy).toBe(false);
      expect(res.body.sameShopCopy).toEqual({ listingId: f.listings.cheap, condition: 'GOOD', priceXaf: 6000 });
      expect(res.body).not.toHaveProperty('otherShopsCount');
      expect(res.body).not.toHaveProperty('otherCopies');
      expect(JSON.stringify(res.body)).not.toContain('Boutique b');
    });

    it('sold out with none left anywhere: an empty list', async () => {
      const f = await fixture('e2e-p5-none', [['shown', 'a', 5000, 0], ['b', 'b', 4000, 0]]);
      const res = await get(f.slug, `?listing=${f.listings.shown}`);
      expect(res.body.otherCopies).toEqual([]);
    });

    it('no or foreign listing gives the default copy', async () => {
      const f = await fixture('e2e-p5-default', [['dear', 'a', 6000, 2], ['cheapOut', 'b', 1000, 0], ['cheap', 'c', 4000, 3], ['cheapLater', 'd', 4000, 1]]);
      const other = await fixture('e2e-p5-foreign', [['x', 'x', 2000, 1]]);
      for (const query of ['', `?listing=${other.listings.x}`, '?listing=not-a-uuid', '?listing=00000000-0000-4000-8000-000000000000', `?listing=${f.listings.cheap}&listing=${f.listings.dear}`]) {
        const res = await get(f.slug, query);
        expect(res.body.listing.id, query).toBe(f.listings.cheap);
      }
    });

    it('same rayon: other books, one copy each, naming its shop', async () => {
      const f = await fixture('e2e-p5-rayon', [['shown', 'a', 5000, 2]]);
      const g = await fixture('e2e-p5-rayon-g', [['dear', 'a', 6000, 2], ['cheap', 'b', 3000, 1], ['out', 'c', 1000, 0]]);
      const res = await get(f.slug);
      const items = res.body.sameRayon as { listingId: string; book: { slug: string }; store: { name: string } }[];
      expect(items.length).toBeLessThanOrEqual(8);
      expect(items.some((i) => i.book.slug === f.slug)).toBe(false);
      const ofG = items.filter((i) => i.book.slug === g.slug);
      expect(ofG).toHaveLength(1);
      expect(ofG[0]).toMatchObject({ listingId: g.listings.cheap, store: { name: 'Boutique b' }, priceXaf: 3000 });
      expect(new Set(items.map((i) => i.book.slug)).size).toBe(items.length);
    });

    it('the rail is read once per rayon for 60 s, whatever the book', async () => {
      const books = app.get(BooksService);
      books.railMaxAgeMs = HOME_MAX_AGE_S * 1000;
      const f = await fixture('e2e-p5-rail-a', [['x', 'a', 5000, 2]]);
      const g = await fixture('e2e-p5-rail-b', [['y', 'b', 4000, 2]]);
      const read = vi.spyOn(books as unknown as { readRail: () => unknown }, 'readRail');
      try {
        const first = await get(f.slug);
        const second = await get(g.slug);
        expect(read).toHaveBeenCalledOnce();
        // The same rail, each page leaving its own book out.
        expect(first.body.sameRayon.some((i: { book: { slug: string } }) => i.book.slug === g.slug)).toBe(true);
        expect(second.body.sameRayon.some((i: { book: { slug: string } }) => i.book.slug === f.slug)).toBe(true);
        expect(second.body.sameRayon.some((i: { book: { slug: string } }) => i.book.slug === g.slug)).toBe(false);
      } finally {
        read.mockRestore();
      }
    });

    it('a rail stopped at its time limit is left out; the page still answers', async () => {
      const books = app.get(BooksService);
      const prisma = app.get(PrismaService);
      const f = await fixture('e2e-p5-rail-slow', [['x', 'a', 5000, 2]]);
      const rail = books as unknown as { railQuery: () => unknown };
      const slow = vi.spyOn(rail, 'railQuery').mockImplementation(() => prisma.$queryRaw`SELECT 1 AS "one" FROM pg_sleep(5)`);
      const limit = books.statementTimeoutMs;
      books.statementTimeoutMs = 200;
      const started = performance.now();
      try {
        const res = await get(f.slug);
        expect(res.body.sameRayon).toEqual([]);
        expect(res.body.listing.id).toBe(f.listings.x);
        expect(performance.now() - started).toBeLessThan(2500);
        // Remembered briefly: the next page of the rayon does not wait for the limit again.
        const again = performance.now();
        await get(f.slug);
        expect(slow).toHaveBeenCalledOnce();
        expect(performance.now() - again).toBeLessThan(150);
      } finally {
        slow.mockRestore();
        books.statementTimeoutMs = limit;
      }
    });

    it('any other rail failure leaves the rail out; the page still answers', async () => {
      const books = app.get(BooksService);
      const f = await fixture('e2e-p5-rail-broken', [['x', 'a', 5000, 2]]);
      const rail = books as unknown as { readRail: () => Promise<unknown> };
      const broken = vi.spyOn(rail, 'readRail').mockRejectedValue(new Error('connection lost'));
      try {
        const res = await get(f.slug);
        expect(res.body.sameRayon).toEqual([]);
        expect(res.body.listing.id).toBe(f.listings.x);
      } finally {
        broken.mockRestore();
      }
    });
  });
});
