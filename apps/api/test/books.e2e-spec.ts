import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { BooksService } from '../src/catalog/books.service.js';
import { HOME_MAX_AGE_S } from '../src/catalog/home.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createWork } from './fixtures/works.js';
import { pairWorld } from './fixtures/pair.js';

describe('GET /v1/books/:slug', () => {
  let app: INestApplication;
  let switchWas: boolean;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    // Story 12-05: translation is off until the owner turns it on. The offers below read the
    // description as a localised field (12-04), so this file reads it on, whatever an earlier
    // run left in the shared row, and restores it after.
    const prisma = app.get(PrismaService);
    // The table holds one row (CHECK): no id needed, so no import of translation's internals.
    switchWas = (await prisma.translationSwitch.findFirstOrThrow()).enabled;
    await prisma.translationSwitch.updateMany({ data: { enabled: true } });
  });

  afterAll(async () => {
    await app.get(PrismaService).translationSwitch.updateMany({ data: { enabled: switchWas } });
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

  it('returns the seeded book with its offer', async () => {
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
      offers: [
        {
          store: { slug: 'page-237', name: 'Page 237', district: 'Bastos', city: 'YAOUNDE' },
          priceXaf: 7500,
          condition: 'NEW',
          quantity: 3,
          photos: [],
          coverIncluded: false,
          description: null,
        },
      ],
      shopsCount: 1,
      minPriceXaf: 7500,
    });
    expect(res.body.offers[0].listingId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('story 15-16: `joinable` on a French or English title whose author names somebody, and nowhere else', async () => {
    const prisma = app.get(PrismaService);
    const made: string[] = [];
    try {
      for (const [language, author, joinable] of [
        ['fr', 'Ferdinand Oyono joinable', true],
        ['en', 'Ferdinand Oyono joinable', true],
        ['de', 'Ferdinand Oyono joinable', false],
        [null, 'Ferdinand Oyono joinable', false],
        ['fr', 'Collectif', false],
      ] as const) {
        const book = await createWork(prisma, { slug: `e2e-joinable-${made.length}`, title: `Titre joignable ${made.length}`, author, language });
        made.push(book.id);
        const res = await request(app.getHttpServer()).get(`/v1/books/${book.slug}`).expect(200);
        expect([language, author, res.body.joinable]).toEqual([language, author, joinable]);
      }
    } finally {
      await prisma.book.deleteMany({ where: { id: { in: made } } });
    }
  });

  it('404 on unknown slug', async () => {
    const res = await request(app.getHttpServer()).get('/v1/books/nope').expect(404);
    expect(res.body.error).toMatchObject({ code: 'BOOK_NOT_FOUND', message: 'Ce livre est introuvable.' });
  });

  it("exposes no internal id but the copies' own", async () => {
    const res = await request(app.getHttpServer()).get('/v1/books/une-vie-de-boy').expect(200);
    const text = JSON.stringify(res.body);
    expect(text).not.toMatch(/bookId|storeId|editionId|createdAt|updatedAt|sellerRef|"id"/);
  });

  describe('every offer of the book (story 04-09, rule P5 rewritten)', () => {
    type Fixture = { slug: string; bookId: string; listings: Record<string, string>; stores: Record<string, string> };
    type Edition = { publisher?: string; format?: 'BROCHE' | 'POCHE' | 'RELIE'; publishedYear?: number; isbn?: string; pages?: number };
    /** `[key, shop, price, quantity, edition?, extra?]`: the first edition when left out; a shop key repeated is one shop. */
    type Copy = [key: string, shop: string, priceXaf: number, quantity: number, edition?: string, extra?: Record<string, unknown>];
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

    /** A book in rayon RELIGION, its `editions` (one, empty, unless given) and its copies, created a day apart in order. */
    async function fixture(slug: string, copies: Copy[], editions: Record<string, Edition> = { only: {} }, shopStatus: Record<string, 'PENDING'> = {}): Promise<Fixture> {
      const prisma = app.get(PrismaService);
      const [[first, firstEdition], ...more] = Object.entries(editions) as [[string, Edition], ...[string, Edition][]];
      const book = await createWork(prisma, { slug, title: `Livre ${slug}`, author: 'Test', rayon: 'RELIGION' }, firstEdition);
      created.bookIds.push(book.id);
      const editionIds: Record<string, string> = { [first]: book.editionId };
      for (const [key, data] of more) editionIds[key] = (await prisma.bookEdition.create({ data: { bookId: book.id, ...data } })).id;
      const stores: Record<string, string> = {};
      const listings: Record<string, string> = {};
      let day = 1;
      for (const [key, shop, priceXaf, quantity, edition = first, extra = {}] of copies) {
        if (!stores[shop]) {
          const store = await prisma.store.create({
            data: { slug: `${slug}-${shop}`, name: `Boutique ${shop}`, district: 'Bastos', city: 'DOUALA', status: shopStatus[shop] ?? 'APPROVED' },
          });
          created.storeIds.push(store.id);
          stores[shop] = store.id;
        }
        const listing = await prisma.listing.create({
          data: {
            bookId: book.id,
            editionId: editionIds[edition]!,
            storeId: stores[shop],
            priceXaf,
            condition: 'GOOD',
            quantity,
            createdAt: new Date(`2026-01-${String(day++).padStart(2, '0')}`),
            ...extra,
          },
        });
        listings[key] = listing.id;
      }
      return { slug, bookId: book.id, listings, stores };
    }

    const get = (slug: string, query = '') => request(app.getHttpServer()).get(`/v1/books/${slug}${query}`).expect(200);
    const ids = (body: { offers: { listingId: string }[] }) => body.offers.map((o) => o.listingId);

    const PRESENCE: Edition = { publisher: 'Présence Africaine', format: 'POCHE', publishedYear: 1971, isbn: '9782708701231', pages: 219 };
    const AFRICAINES: Edition = { publisher: 'Éditions Africaines', format: 'BROCHE', publishedYear: 1954 };

    it("lists every shop's offer cheapest first", async () => {
      const f = await fixture('e2e-offers-all', [
        ['dear', 'a', 7800, 2, undefined, { condition: 'NEW', description: 'Sous film.' }],
        ['cheap', 'b', 3800, 1, undefined, { description: 'Coin corné.\nToutes les pages.' }],
        ['twinOld', 'c', 4500, 1],
        ['twinNew', 'c', 4500, 3, undefined, { condition: 'VERY_GOOD' }],
      ]);
      const res = await get(f.slug);
      // Cheapest first, then the oldest: the shop with two copies has two rows.
      expect(ids(res.body)).toEqual([f.listings.cheap, f.listings.twinOld, f.listings.twinNew, f.listings.dear]);
      expect(res.body.offers[0]).toEqual({
        listingId: f.listings.cheap,
        store: { slug: `${f.slug}-b`, name: 'Boutique b', district: 'Bastos', city: 'DOUALA' },
        priceXaf: 3800,
        condition: 'GOOD',
        quantity: 1,
        photos: [],
        coverIncluded: false,
        language: 'fr',
        // Story 11-05: no table-of-contents photo.
        tableOfContentsUrl: null,
        title: null,
        // A French page shows the shop's own words (story 12-04: the description is a localised field).
        description: expect.objectContaining({ value: 'Coin corné.\nToutes les pages.', original: 'Coin corné.\nToutes les pages.', lang: 'fr' }),
        // A shop with no delivery zone (story 07-03): pickup only, orders open.
        handover: { deliveryFromXaf: null, pickup: true, zones: [], grid: { districts: [], rests: [] }, pickupAddress: null, pickupNote: null, pausedUntil: null },
      });
      expect(res.body.offers[3]).toMatchObject({ condition: 'NEW', quantity: 2, description: { value: 'Sous film.', original: 'Sous film.' } });
      expect(res.body).toMatchObject({ shopsCount: 3, minPriceXaf: 3800, maxPriceXaf: 7800 });
      // Rule P5 of 06-03 is gone with its fields.
      for (const gone of ['listing', 'lastCopy', 'otherShopsCount', 'otherCopies', 'sameShopCopy']) expect(res.body).not.toHaveProperty(gone);
    });

    it('offer handover carries the district grid, no carrier', async () => {
      const f = await fixture('e2e-offers-grid', [['only', 'a', 5000, 1]]);
      const prisma = app.get(PrismaService);
      // « Bastos, Nlongkak · Demain · 1 000 F » and « Reste de Yaoundé · Sous 48 h · 2 000 F » (story 07-08).
      await prisma.deliveryZone.createMany({
        data: [
          { storeId: f.stores.a!, position: 0, districts: ['Nlongkak', 'Bastos'], restOfCity: false, city: 'YAOUNDE', delay: 'NEXT_DAY', feeXaf: 1000 },
          { storeId: f.stores.a!, position: 1, districts: [], restOfCity: true, city: 'YAOUNDE', delay: 'WITHIN_48H', feeXaf: 2000 },
        ],
      });
      const handover = (await get(f.slug)).body.offers[0].handover;
      expect(handover.deliveryFromXaf).toBe(1000);
      expect(handover.grid).toEqual({
        districts: [
          { district: 'Bastos', city: 'YAOUNDE', delay: 'NEXT_DAY', feeXaf: 1000 },
          { district: 'Nlongkak', city: 'YAOUNDE', delay: 'NEXT_DAY', feeXaf: 1000 },
        ],
        rests: [{ city: 'YAOUNDE', delay: 'WITHIN_48H', feeXaf: 2000 }],
      });
      expect(JSON.stringify(handover)).not.toMatch(/carrier|partner|zoneId/i);
    });

    it('drafts, withdrawn, sold-out and pending shops are not offers', async () => {
      const f = await fixture(
        'e2e-offers-public',
        [
          ['public', 'a', 5000, 2],
          ['draft', 'b', 1000, 2, undefined, { status: 'DRAFT', publishedAt: null }],
          ['withdrawn', 'c', 1100, 2, undefined, { status: 'WITHDRAWN' }],
          ['soldOut', 'd', 1200, 0],
          ['pending', 'e', 1300, 2],
        ],
        undefined,
        { e: 'PENDING' },
      );
      const res = await get(f.slug);
      expect(ids(res.body)).toEqual([f.listings.public]);
      expect(res.body).toMatchObject({ shopsCount: 1, minPriceXaf: 5000, maxPriceXaf: 5000 });
      for (const hidden of ['draft', 'withdrawn', 'soldOut', 'pending']) expect(JSON.stringify(res.body)).not.toContain(f.listings[hidden]!);
      expect(JSON.stringify(res.body)).not.toMatch(/Boutique [bcde]/);
    });

    it('no offer: an empty list, no count, no price', async () => {
      const f = await fixture('e2e-offers-none', [['soldOut', 'a', 5000, 0]]);
      const res = await get(f.slug);
      expect(res.body).toMatchObject({ offers: [], shopsCount: 0, minPriceXaf: null, maxPriceXaf: null });
    });

    it("each offer's photos: a copy listed before photos had places shows its one; another cloud's never", async () => {
      // The ordered photos of an uploaded copy are proven in listing-photos.e2e-spec.ts (« the copy's photos in order »).
      const f = await fixture('e2e-offers-photos', [
        ['legacy', 'a', 4000, 1, undefined, { photoUrl: '/seed/listings/legacy-copy.webp' }],
        ['foreign', 'b', 5000, 1, undefined, { photoUrl: 'https://res.cloudinary.com/another-cloud/image/upload/x.jpg' }],
      ]);
      const res = await get(f.slug);
      const photos = Object.fromEntries((res.body.offers as { listingId: string; photos: string[] }[]).map((o) => [o.listingId, o.photos]));
      expect(photos[f.listings.legacy!]).toEqual(['/seed/listings/legacy-copy.webp']);
      expect(photos[f.listings.foreign!]).toEqual([]);
    });

    it('two editions label each offer', async () => {
      const f = await fixture(
        'e2e-offers-editions',
        [['poche', 'a', 3500, 2, 'presence'], ['broche', 'b', 2500, 1, 'africaines'], ['other', 'c', 4000, 1, 'presence']],
        { presence: PRESENCE, africaines: AFRICAINES },
      );
      const res = await get(f.slug);
      expect(res.body.offers.map((o: { listingId: string; edition: unknown }) => [o.listingId, o.edition])).toEqual([
        [f.listings.broche, { publisher: 'Éditions Africaines', format: 'BROCHE', publishedYear: 1954 }],
        [f.listings.poche, { publisher: 'Présence Africaine', format: 'POCHE', publishedYear: 1971 }],
        [f.listings.other, { publisher: 'Présence Africaine', format: 'POCHE', publishedYear: 1971 }],
      ]);
      // The details list holds only the work's fields: no edition's.
      expect(res.body).toMatchObject({ isbn: null, publisher: null, publishedYear: null, format: null, pages: null });
    });

    it("one edition among the offers: its details, and no label", async () => {
      // The work has two editions, but every copy in stock is of one (the other's copy is sold out).
      const f = await fixture(
        'e2e-offers-one-edition',
        [['poche', 'a', 3500, 2, 'presence'], ['broche', 'b', 2500, 0, 'africaines']],
        { presence: PRESENCE, africaines: AFRICAINES },
      );
      const res = await get(f.slug);
      expect(res.body).toMatchObject({ isbn: '9782708701231', publisher: 'Présence Africaine', publishedYear: 1971, format: 'POCHE', pages: 219 });
      expect(res.body.offers[0]).not.toHaveProperty('edition');
      expect(JSON.stringify(res.body)).not.toMatch(/"edition"/);
    });

    it('two editions that would read alike are told apart by their ISBN', async () => {
      const f = await fixture(
        'e2e-offers-alike',
        [['first', 'a', 3500, 1, 'first'], ['second', 'b', 2500, 1, 'second'], ['third', 'c', 2800, 1, 'third']],
        {
          first: { ...PRESENCE, isbn: '9782708705550' },
          second: { ...PRESENCE, isbn: '9782708706663', pages: 240 },
          third: AFRICAINES,
        },
      );
      const res = await get(f.slug);
      const byId = Object.fromEntries((res.body.offers as { listingId: string; edition: unknown }[]).map((c) => [c.listingId, c.edition]));
      expect(byId[f.listings.first!]).toEqual({ publisher: 'Présence Africaine', format: 'POCHE', publishedYear: 1971, isbn: '9782708705550' });
      expect(byId[f.listings.second!]).toEqual({ publisher: 'Présence Africaine', format: 'POCHE', publishedYear: 1971, isbn: '9782708706663' });
      expect(byId[f.listings.third!]).toEqual({ publisher: 'Éditions Africaines', format: 'BROCHE', publishedYear: 1954 });
    });

    it('without an offer, the details are the only edition, or none when there are several', async () => {
      const prisma = app.get(PrismaService);
      const one = await createWork(prisma, { slug: 'e2e-offers-no-copy', title: 'Sans copie', author: 'Test', rayon: 'RELIGION' }, PRESENCE);
      created.bookIds.push(one.id);
      expect((await get(one.slug)).body).toMatchObject({ offers: [], publisher: 'Présence Africaine', format: 'POCHE' });
      await prisma.bookEdition.create({ data: { bookId: one.id, ...AFRICAINES } });
      expect((await get(one.slug)).body).toMatchObject({ offers: [], isbn: null, publisher: null, publishedYear: null, format: null, pages: null });
    });

    it('a ?listing= is no longer read: any value, even another book\'s copy, gives the same page', async () => {
      const f = await fixture('e2e-offers-anchor', [['a', 'a', 6000, 2], ['b', 'b', 4000, 1]]);
      const other = await fixture('e2e-offers-anchor-other', [['x', 'x', 2000, 1]]);
      const plain = (await get(f.slug)).body;
      for (const query of [`?listing=${f.listings.a}`, `?listing=${other.listings.x}`, '?listing=not-a-uuid']) {
        expect((await get(f.slug, query)).body, query).toEqual(plain);
      }
      expect(JSON.stringify(plain.offers)).not.toContain(other.listings.x);
    });

    it('same rayon: other books as book cards, each once (story 04-10, A4)', async () => {
      const f = await fixture('e2e-p5-rayon', [['shown', 'a', 5000, 2]]);
      const g = await fixture('e2e-p5-rayon-g', [['dear', 'a', 6000, 2], ['cheap', 'b', 3000, 1], ['out', 'c', 1000, 0]]);
      const res = await get(f.slug);
      const items = res.body.sameRayon as Array<{ slug: string; shopsCount: number; minPriceXaf: number }>;
      expect(items.length).toBeLessThanOrEqual(8);
      expect(items.some((i) => i.slug === f.slug)).toBe(false);
      const ofG = items.filter((i) => i.slug === g.slug);
      // Two shops in stock (the sold-out copy's shop does not count), « dès » its cheapest copy.
      expect(ofG).toEqual([expect.objectContaining({ slug: g.slug, shopsCount: 2, minPriceXaf: 3000 })]);
      expect(ofG[0]).not.toHaveProperty('listingId');
      expect(new Set(items.map((i) => i.slug)).size).toBe(items.length);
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
        expect(first.body.sameRayon.some((i: { slug: string }) => i.slug === g.slug)).toBe(true);
        expect(second.body.sameRayon.some((i: { slug: string }) => i.slug === f.slug)).toBe(true);
        expect(second.body.sameRayon.some((i: { slug: string }) => i.slug === g.slug)).toBe(false);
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
        expect(res.body.offers[0].listingId).toBe(f.listings.x);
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
        expect(res.body.offers[0].listingId).toBe(f.listings.x);
      } finally {
        broken.mockRestore();
      }
    });
  });

  describe('a book once (story 15-14)', () => {
    const world = pairWorld('e2e-books-once-', () => app.get(PrismaService));
    afterEach(() => world.cleanUp());

    const page = async (slug: string, lang: 'fr' | 'en') =>
      (await request(app.getHttpServer()).get(`/v1/books/${slug}`).set('Accept-Language', lang).expect(200)).body as { picture: string | null; coverCredit: { editionId: string } | null };

    it('criterion 7: the picture at the top is the cover of the language of the page’s title, credited to its edition', async () => {
      const { fr, en } = await world.pair();
      for (const slug of [fr.slug, en.slug]) {
        expect(await page(slug, 'fr')).toMatchObject({ picture: fr.cover, coverCredit: { editionId: fr.editionId } });
        expect(await page(slug, 'en')).toMatchObject({ picture: en.cover, coverCredit: { editionId: en.editionId } });
      }
    });

    it('criterion 7: no cover for the title’s edition, then the other language’s', async () => {
      const { fr, en } = await world.pair({ frCover: false });
      expect(await page(fr.slug, 'fr')).toMatchObject({ picture: en.cover, coverCredit: { editionId: en.editionId } });
    });

    const later = () => new Date(Date.now() + 3_600_000);
    const rail = async (slug: string, lang: 'fr' | 'en') =>
      (await request(app.getHttpServer()).get(`/v1/books/${slug}`).set('Accept-Language', lang).expect(200)).body.sameRayon as Array<{ slug: string; photoUrl: string | null }>;
    /** 8 other books of the rayon, newer than the seed's; answers the first, whose page is read. */
    async function neighbours() {
      const shop = await world.shop('Rayon');
      const made = [];
      for (let i = 0; i < 8; i++) {
        const book = await world.printing(`Voisin ${i} ${Date.now()}`, `Auteur Voisin ${i}`, 'fr', { rayon: 'BD_MANGAS', cover: false });
        await world.copy(book, shop.id, 3000, { createdAt: new Date(Date.now() + 60_000) });
        made.push(book);
      }
      return made[0]!;
    }

    it('criterion 4: « Du même rayon » has the pair once and 8 books, and never on the pair’s own page', async () => {
      app.get(BooksService).railMaxAgeMs = 0;
      const pair = await world.pair({ rayon: 'BD_MANGAS', createdAt: later() });
      const other = await neighbours();
      for (const [lang, own, not] of [['fr', pair.fr, pair.en], ['en', pair.en, pair.fr]] as const) {
        const cards = await rail(other.slug, lang);
        expect(cards).toHaveLength(8);
        expect(cards[0]).toMatchObject({ slug: own.slug, photoUrl: own.cover });
        expect(cards.map((c) => c.slug)).not.toContain(not.slug);
        for (const slug of [pair.fr.slug, pair.en.slug]) {
          const ownRail = await rail(slug, lang);
          expect(ownRail).toHaveLength(8);
          expect(ownRail.map((c) => c.slug)).not.toContain(pair.fr.slug);
          expect(ownRail.map((c) => c.slug)).not.toContain(pair.en.slug);
        }
      }
    });

    it('criteria 4 and 11: a rail kept from before a join lists neither title on the pair’s page; the join shows after 60 s', async () => {
      const books = app.get(BooksService);
      books.railMaxAgeMs = 60_000;
      const pair = await world.pair({ linked: false, rayon: 'BD_MANGAS', createdAt: later() });
      const other = await neighbours();
      const start = Date.now() + 10 * 60_000;
      const clock = vi.spyOn(Date, 'now').mockReturnValue(start);
      try {
        const mine = async () => (await rail(other.slug, 'fr')).map((c) => c.slug).filter((s) => s === pair.fr.slug || s === pair.en.slug);
        expect(await mine()).toHaveLength(2);
        await world.join(pair.fr, pair.en);
        const ownRail = await rail(pair.fr.slug, 'fr');
        expect(ownRail).toHaveLength(8);
        expect(ownRail.map((c) => c.slug)).not.toContain(pair.fr.slug);
        expect(ownRail.map((c) => c.slug)).not.toContain(pair.en.slug);
        clock.mockReturnValue(start + 59_000);
        expect(await mine()).toHaveLength(2);
        clock.mockReturnValue(start + 60_000);
        expect(await mine()).toEqual([pair.fr.slug]);
        // The French rail is kept: the English page does not read it.
        expect((await rail(other.slug, 'en')).map((c) => c.slug).filter((s) => s === pair.fr.slug || s === pair.en.slug)).toEqual([pair.en.slug]);
      } finally {
        clock.mockRestore();
        books.railMaxAgeMs = HOME_MAX_AGE_S * 1000;
      }
    });
  });

  describe('one page per book, every printing (story 15-11)', () => {
    const made = { bookIds: [] as string[], storeIds: [] as string[] };

    afterEach(async () => {
      app.get(BooksService).railMaxAgeMs = HOME_MAX_AGE_S * 1000;
      const prisma = app.get(PrismaService);
      await prisma.listing.deleteMany({ where: { bookId: { in: made.bookIds } } });
      await prisma.book.deleteMany({ where: { id: { in: made.bookIds } } });
      await prisma.store.deleteMany({ where: { id: { in: made.storeIds } } });
      made.bookIds = [];
      made.storeIds = [];
    });

    async function shop(slug: string) {
      const store = await app.get(PrismaService).store.create({ data: { slug, name: `Boutique ${slug}`, district: 'Bastos', city: 'DOUALA', status: 'APPROVED' } });
      made.storeIds.push(store.id);
      return store;
    }

    /** A printing of « Profondeur <tag> » by the same author: the printings of one `tag` are one work. */
    async function printing(tag: string, key: string, language: string | null, extra: Record<string, unknown> = {}, edition: Parameters<typeof createWork>[2] = {}) {
      const book = await createWork(
        app.get(PrismaService),
        { slug: `e2e-oeuvre-${tag}-${key}`, title: `Profondeur ${tag}`, author: 'Cal Témoin', language, rayon: 'RELIGION', ...extra },
        edition,
      );
      made.bookIds.push(book.id);
      return book;
    }

    const copy = (book: { id: string; editionId: string }, storeId: string, priceXaf: number, quantity = 1) =>
      app.get(PrismaService).listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId, priceXaf, condition: 'GOOD', quantity } });

    const page = async (slug: string, locale: 'fr' | 'en' = 'fr', query = '') =>
      (await request(app.getHttpServer()).get(`/v1/books/${slug}${query}`).set('Accept-Language', locale).expect(200)).body;

    it('criterion 3, 4 and 9: either address shows every copy of the work, each with its language; a shop once; one canonical per language', async () => {
      const en = await printing('trois', 'en', 'en');
      const fr = await printing('trois', 'fr', 'fr', { author: 'Témoin, Cal' });
      const both = await shop('e2e-oeuvre-trois-a');
      const other = await shop('e2e-oeuvre-trois-b');
      const cheap = await copy(en, both.id, 3000);
      const middle = await copy(fr, both.id, 6000);
      const dear = await copy(fr, other.id, 8500);
      const addresses = { fr: fr.slug, en: en.slug };
      for (const slug of [en.slug, fr.slug])
        for (const locale of ['fr', 'en'] as const) {
          const body = await page(slug, locale, `?listing=${middle.id}`);
          expect(body.offers.map((o: { listingId: string; language: string }) => [o.listingId, o.language])).toEqual([
            [cheap.id, 'en'],
            [middle.id, 'fr'],
            [dear.id, 'fr'],
          ]);
          expect(body).toMatchObject({ shopsCount: 2, minPriceXaf: 3000, maxPriceXaf: 8500, language: null, addresses });
          // The title, author and address of the page's language, whatever the address asked.
          expect(body).toMatchObject(locale === 'fr' ? { slug: fr.slug, author: 'Témoin, Cal' } : { slug: en.slug, author: 'Cal Témoin' });
        }
    });

    it('a book in one language: that language on the page and on every offer; no offer: the printing’s', async () => {
      const fr = await printing('seul', 'fr', 'fr');
      const res = await page(fr.slug, 'en');
      expect(res).toMatchObject({ slug: fr.slug, language: 'fr', addresses: { fr: fr.slug, en: fr.slug }, offers: [] });
      const listed = await copy(fr, (await shop('e2e-oeuvre-seul-a')).id, 2000);
      const stocked = await page(fr.slug);
      expect(stocked).toMatchObject({ language: 'fr', offers: [{ listingId: listed.id, language: 'fr' }] });
    });

    it('a copy of no known language beside a French one: the page names no language', async () => {
      const fr = await printing('inconnue', 'fr', 'fr');
      const none = await printing('inconnue', 'xx', null);
      const store = await shop('e2e-oeuvre-inconnue-a');
      await copy(fr, store.id, 2000);
      await copy(none, store.id, 3000);
      const res = await page(none.slug);
      expect(res).toMatchObject({ slug: fr.slug, language: null });
      expect(res.offers.map((o: { language: string | null }) => o.language)).toEqual(['fr', null]);
    });

    it('criterion 9: the canonical address does not move with the stock; deleted, it moves to the oldest', async () => {
      const prisma = app.get(PrismaService);
      const en = await printing('adresse', 'en', 'en');
      const fr = await printing('adresse', 'fr', 'fr');
      await copy(en, (await shop('e2e-oeuvre-adresse-a')).id, 2000);
      expect((await page(en.slug)).addresses).toEqual({ fr: fr.slug, en: en.slug });
      await prisma.book.delete({ where: { id: fr.id } });
      expect((await page(en.slug)).addresses).toEqual({ fr: en.slug, en: en.slug });
      expect((await request(app.getHttpServer()).get(`/v1/books/${fr.slug}`)).status).toBe(404);
    });

    it('the summary of the page’s printing, else of another; the details of two editions alike carry their ISBN', async () => {
      const edition = { publisher: 'Alisio', format: 'BROCHE' as const, publishedYear: 2017 };
      const en = await printing('resume', 'en', 'en', { summary: 'Un résumé écrit sur la fiche anglaise.', summaryLang: 'fr' }, { ...edition, isbn: '9782379350351' });
      const fr = await printing('resume', 'fr', 'fr', {}, { ...edition, isbn: '9782379350368' });
      const store = await shop('e2e-oeuvre-resume-a');
      await copy(en, store.id, 2000);
      await copy(fr, store.id, 3000);
      const res = await page(fr.slug);
      expect(res.summary).toMatchObject({ original: 'Un résumé écrit sur la fiche anglaise.' });
      expect(res.offers.map((o: { edition?: { isbn?: string } }) => o.edition?.isbn)).toEqual(['9782379350351', '9782379350368']);
    });

    it('« Du même rayon » never shows another printing of the book', async () => {
      const books = app.get(BooksService);
      books.railMaxAgeMs = 0;
      (books as unknown as { rails: Map<unknown, unknown> }).rails.clear();
      const en = await printing('rayon', 'en', 'en');
      const fr = await printing('rayon', 'fr', 'fr');
      const store = await shop('e2e-oeuvre-rayon-a');
      await copy(en, store.id, 2000);
      await copy(fr, store.id, 3000);
      for (const slug of [en.slug, fr.slug]) {
        const rail = (await page(slug)).sameRayon.map((b: { slug: string }) => b.slug);
        expect(rail).not.toContain(en.slug);
        expect(rail).not.toContain(fr.slug);
      }
    });
  });
});
