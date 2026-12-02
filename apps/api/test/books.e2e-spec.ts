import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { BooksService } from '../src/catalog/books.service.js';
import { HOME_MAX_AGE_S } from '../src/catalog/home.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createWork } from './fixtures/works.js';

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
    const book = await createWork(prisma, { slug, title: 'Choix du stock', author: 'Test' });
    const soldOut = await prisma.store.create({ data: { slug: `${slug}-a`, name: 'Épuisée', district: 'Mvog-Ada' } });
    const inStock = await prisma.store.create({ data: { slug: `${slug}-b`, name: 'En stock', district: 'Essos' } });
    try {
      await prisma.listing.create({
        data: { bookId: book.id, editionId: book.editionId, storeId: soldOut.id, priceXaf: 5000, condition: 'GOOD', quantity: 0, createdAt: new Date('2026-01-01') },
      });
      await prisma.listing.create({
        data: { bookId: book.id, editionId: book.editionId, storeId: inStock.id, priceXaf: 6000, condition: 'NEW', quantity: 2, createdAt: new Date('2026-02-01') },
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
    type Edition = { publisher?: string; format?: 'BROCHE' | 'POCHE' | 'RELIE'; publishedYear?: number; isbn?: string; pages?: number };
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

    /**
     * A book in rayon RELIGION, its `editions` (one, empty, unless given) and its copies:
     * `[key, shop, price, quantity, edition?]` (the first edition when left out); a shop key repeated is one shop.
     */
    async function fixture(
      slug: string,
      copies: [key: string, shop: string, priceXaf: number, quantity: number, edition?: string][],
      editions: Record<string, Edition> = { only: {} },
    ): Promise<Fixture> {
      const prisma = app.get(PrismaService);
      const [[first, firstEdition], ...more] = Object.entries(editions) as [[string, Edition], ...[string, Edition][]];
      const book = await createWork(prisma, { slug, title: `Livre ${slug}`, author: 'Test', rayon: 'RELIGION' }, firstEdition);
      created.bookIds.push(book.id);
      const editionIds: Record<string, string> = { [first]: book.editionId };
      for (const [key, data] of more) editionIds[key] = (await prisma.bookEdition.create({ data: { bookId: book.id, ...data } })).id;
      const stores: Record<string, string> = {};
      const listings: Record<string, string> = {};
      let day = 1;
      for (const [key, shop, priceXaf, quantity, edition = first] of copies) {
        if (!stores[shop]) {
          const store = await prisma.store.create({ data: { slug: `${slug}-${shop}`, name: `Boutique ${shop}`, district: 'Bastos', city: 'DOUALA' } });
          created.storeIds.push(store.id);
          stores[shop] = store.id;
        }
        const listing = await prisma.listing.create({
          data: { bookId: book.id, editionId: editionIds[edition]!, storeId: stores[shop], priceXaf, condition: 'GOOD', quantity, createdAt: new Date(`2026-01-${String(day++).padStart(2, '0')}`) },
        });
        listings[key] = listing.id;
      }
      return { slug, listings, stores };
    }

    const get = (slug: string, query = '') => request(app.getHttpServer()).get(`/v1/books/${slug}${query}`).expect(200);

    const PRESENCE: Edition = { publisher: 'Présence Africaine', format: 'POCHE', publishedYear: 1971, isbn: '9782708701231', pages: 219 };
    const AFRICAINES: Edition = { publisher: 'Éditions Africaines', format: 'BROCHE', publishedYear: 1954 };

    it("names the copy's edition when the work has several", async () => {
      const f = await fixture(
        'e2e-editions-two',
        [['poche', 'a', 3500, 2, 'presence'], ['broche', 'b', 2500, 0, 'africaines'], ['other', 'c', 4000, 1, 'presence']],
        { presence: PRESENCE, africaines: AFRICAINES },
      );
      // The reference block reads the copy's edition, and the copy is labelled with it.
      const poche = await get(f.slug, `?listing=${f.listings.poche}`);
      expect(poche.body).toMatchObject({ isbn: '9782708701231', publisher: 'Présence Africaine', publishedYear: 1971, format: 'POCHE', pages: 219 });
      expect(poche.body.listing.edition).toEqual({ publisher: 'Présence Africaine', format: 'POCHE', publishedYear: 1971 });
      const broche = await get(f.slug, `?listing=${f.listings.broche}`);
      expect(broche.body).toMatchObject({ isbn: null, publisher: 'Éditions Africaines', publishedYear: 1954, format: 'BROCHE', pages: null });
      expect(broche.body.listing.edition).toEqual({ publisher: 'Éditions Africaines', format: 'BROCHE', publishedYear: 1954 });
      // Sold out at its shop: « D'autres boutiques l'ont » lists every edition's copies, each naming its edition.
      expect(broche.body.otherCopies).toEqual([
        expect.objectContaining({ listingId: f.listings.poche, edition: { publisher: 'Présence Africaine', format: 'POCHE', publishedYear: 1971 } }),
        expect.objectContaining({ listingId: f.listings.other, edition: { publisher: 'Présence Africaine', format: 'POCHE', publishedYear: 1971 } }),
      ]);
      // A work with one edition: its reference, and no edition label anywhere.
      const single = await fixture('e2e-editions-one', [['shown', 'a', 3000, 0], ['b', 'b', 2000, 1]], {
        only: { ...PRESENCE, isbn: '9782070360024' },
      });
      const one = await get(single.slug, `?listing=${single.listings.shown}`);
      expect(one.body).toMatchObject({ publisher: 'Présence Africaine', isbn: '9782070360024' });
      expect(one.body.listing).not.toHaveProperty('edition');
      expect(one.body.otherCopies[0]).not.toHaveProperty('edition');
      expect(JSON.stringify(one.body)).not.toMatch(/editionId|"edition"/);
    });

    it('two editions that would read alike are told apart by their ISBN', async () => {
      const f = await fixture(
        'e2e-editions-alike',
        [['first', 'a', 3500, 0, 'first'], ['second', 'b', 2500, 1, 'second'], ['third', 'c', 2800, 1, 'third']],
        {
          first: { ...PRESENCE, isbn: '9782708705550' },
          second: { ...PRESENCE, isbn: '9782708706663', pages: 240 },
          third: AFRICAINES,
        },
      );
      const res = await get(f.slug, `?listing=${f.listings.first}`);
      expect(res.body.listing.edition).toEqual({ publisher: 'Présence Africaine', format: 'POCHE', publishedYear: 1971, isbn: '9782708705550' });
      const byId = Object.fromEntries((res.body.otherCopies as { listingId: string; edition: unknown }[]).map((c) => [c.listingId, c.edition]));
      expect(byId[f.listings.second!]).toEqual({ publisher: 'Présence Africaine', format: 'POCHE', publishedYear: 1971, isbn: '9782708706663' });
      // An edition no other reads like keeps the short label.
      expect(byId[f.listings.third!]).toEqual({ publisher: 'Éditions Africaines', format: 'BROCHE', publishedYear: 1954 });
    });

    it('last copy counts other shops of every edition', async () => {
      const f = await fixture(
        'e2e-editions-last',
        [['shown', 'a', 3500, 1, 'presence'], ['elsewhere', 'b', 2500, 1, 'africaines']],
        { presence: PRESENCE, africaines: AFRICAINES },
      );
      const res = await get(f.slug, `?listing=${f.listings.shown}`);
      expect(res.body).toMatchObject({ lastCopy: true, otherShopsCount: 1 });
      expect(res.body).not.toHaveProperty('otherCopies');
      // The same shop's copy of another edition counts for the shop (P5 is about the work).
      const same = await fixture(
        'e2e-editions-same-shop',
        [['shown', 'a', 3500, 1, 'presence'], ['sameShop', 'a', 2500, 1, 'africaines']],
        { presence: { publisher: 'Clé' }, africaines: { publisher: 'Pocket' } },
      );
      expect((await get(same.slug, `?listing=${same.listings.shown}`)).body.lastCopy).toBe(false);
    });

    it('without a copy, the reference is the only edition, or none when there are several', async () => {
      const prisma = app.get(PrismaService);
      const one = await createWork(prisma, { slug: 'e2e-editions-no-copy', title: 'Sans copie', author: 'Test', rayon: 'RELIGION' }, PRESENCE);
      created.bookIds.push(one.id);
      expect((await get(one.slug)).body).toMatchObject({ listing: null, publisher: 'Présence Africaine', format: 'POCHE' });
      await prisma.bookEdition.create({ data: { bookId: one.id, ...AFRICAINES } });
      expect((await get(one.slug)).body).toMatchObject({ listing: null, isbn: null, publisher: null, publishedYear: null, format: null, pages: null });
    });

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
