import { createHash } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { weekStart } from '../src/catalog/home-week.js';
import type { HomeDto } from '../src/catalog/home.dto.js';
import { HomeService } from '../src/catalog/home.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createWork } from './fixtures/works.js';
import { pairWorld } from './fixtures/pair.js';

/** Everything this file creates starts with this prefix and is deleted by it. */
const PREFIX = 'e2e-home-';
const DAY = 24 * 60 * 60 * 1000;

describe('GET /v1/home', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let home: HomeService;

  async function cleanUp(): Promise<void> {
    await prisma.listing.deleteMany({ where: { book: { slug: { startsWith: PREFIX } } } });
    await prisma.listing.deleteMany({ where: { store: { slug: { startsWith: PREFIX } } } });
    await prisma.book.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.store.deleteMany({ where: { slug: { startsWith: PREFIX } } });
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    home = app.get(HomeService);
    await cleanUp();
  });

  afterEach(cleanUp);

  afterAll(async () => {
    await cleanUp();
    await app.close();
  });

  it('public, in stock; arrivals are books, each once (story 04-10)', async () => {
    const shop = await prisma.store.create({ data: { slug: `${PREFIX}rayon`, name: 'Rayon Témoin', district: 'Essos' } });
    const empty = await prisma.store.create({ data: { slug: `${PREFIX}vide`, name: 'Boutique Vide', district: 'Akwa' } });
    const book = await createWork(prisma, { slug: `${PREFIX}deux-copies`, title: 'Deux Copies Témoins', author: 'Auteur Témoin' });
    const soon = new Date(Date.now() + 60_000);
    // Two copies of one book in stock, and a newer one sold out: one card, dated by its newest copy in stock.
    await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: shop.id, priceXaf: 3000, condition: 'GOOD', quantity: 1, createdAt: new Date(soon.getTime() - 2000) } });
    await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: shop.id, priceXaf: 5000, condition: 'NEW', quantity: 2, createdAt: new Date(soon.getTime() - 1000) } });
    await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: empty.id, priceXaf: 4000, condition: 'ACCEPTABLE', quantity: 0, createdAt: soon } });

    // No cookie, no session: the home answers, and may be cached 60 s.
    const res = await request(app.getHttpServer()).get('/v1/home').expect(200);
    expect(res.headers['cache-control']).toBe('public, max-age=60, s-maxage=60');
    expect(res.headers['set-cookie']).toBeUndefined();
    const body = res.body as HomeDto;
    expect(Object.keys(body).sort()).toEqual(['arrivals', 'example', 'shelf', 'stores']);

    const slugs = body.arrivals.items.map((i) => i.slug);
    const arrived = await prisma.book.findMany({ where: { slug: { in: slugs }, listings: { some: { quantity: { gt: 0 } } } }, select: { slug: true } });
    expect(arrived).toHaveLength(slugs.length);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(slugs.length).toBeLessThanOrEqual(12);
    // The book's card: its shop (the sold-out copy's shop does not count), its lowest price in stock.
    expect(body.arrivals.items[0]).toEqual({
      slug: book.slug, title: 'Deux Copies Témoins', author: 'Auteur Témoin', photoUrl: null, photoIsCover: false, shopsCount: 1, minPriceXaf: 3000, matchedAlias: null, titleLanguage: 'fr', languages: ['fr'],
    });
    // The shelf: books in stock, each once (which ones is the day's mix, tested below).
    expect(body.shelf.length).toBeGreaterThan(0);
    expect(body.shelf.length).toBeLessThanOrEqual(6);
    const shelfSlugs = body.shelf.map((b) => b.slug);
    expect(new Set(shelfSlugs).size).toBe(shelfSlugs.length);
    const stocked = await prisma.book.findMany({ where: { slug: { in: shelfSlugs }, listings: { some: { quantity: { gt: 0 } } } }, select: { slug: true } });
    expect(stocked).toHaveLength(shelfSlugs.length);

    expect(body.stores.length).toBeGreaterThan(0);
    expect(body.stores.length).toBeLessThanOrEqual(6);
    expect(body.stores.every((s) => s.inStock >= 1)).toBe(true);
    expect(body.stores.map((s) => s.slug)).not.toContain(empty.slug);

    // The example is a used copy in stock.
    expect(body.example).not.toBeNull();
    const example = await prisma.listing.findUniqueOrThrow({ where: { id: body.example!.listingId } });
    expect(example.condition).not.toBe('NEW');
    expect(example.quantity).toBeGreaterThan(0);
  });

  it('the example is a used copy whose photo the reader may see, before a newer one whose photo is refused', async () => {
    const shop = await prisma.store.create({ data: { slug: `${PREFIX}photos`, name: 'Rayon Photos', district: 'Akwa' } });
    const book = await createWork(prisma, { slug: `${PREFIX}photos`, title: 'Livre Photo Témoin', author: 'Auteur Témoin' });
    const soon = Date.now() + 60_000;
    const shown = await prisma.listing.create({
      data: { bookId: book.id, editionId: book.editionId, storeId: shop.id, priceXaf: 3000, condition: 'GOOD', quantity: 1, photoUrl: '/seed/listings/temoin.webp', createdAt: new Date(soon - 1000) },
    });
    // Newer, with a photo of another Cloudinary cloud: the mapper would drop it, so it is not the example.
    await prisma.listing.create({
      data: { bookId: book.id, editionId: book.editionId, storeId: shop.id, priceXaf: 2500, condition: 'ACCEPTABLE', quantity: 1, photoUrl: 'https://res.cloudinary.com/not-ours/image/upload/v1/x.jpg', createdAt: new Date(soon) },
    });
    const { example } = await home.home();
    expect(example).toMatchObject({ listingId: shown.id, photoUrl: '/seed/listings/temoin.webp' });
  });

  it('a copy fully held for a checkout is not the example: in stock reads what is available (inStockCopyDetails, story 05-02)', async () => {
    const shop = await prisma.store.create({ data: { slug: `${PREFIX}held`, name: 'Rayon Réservé', district: 'Akwa' } });
    const book = await createWork(prisma, { slug: `${PREFIX}held`, title: 'Livre Réservé Témoin', author: 'Auteur Témoin' });
    const soon = Date.now() + 60_000;
    const free = await prisma.listing.create({
      data: { bookId: book.id, editionId: book.editionId, storeId: shop.id, priceXaf: 3000, condition: 'GOOD', quantity: 1, photoUrl: '/seed/listings/temoin.webp', createdAt: new Date(soon - 1000) },
    });
    // Newer, with a photo the reader may see, but its one copy held by a checkout: not available.
    // (A fixture writes the counter as StockHolds would; inventory is the only writer in src/.)
    const held = await prisma.listing.create({
      data: { bookId: book.id, editionId: book.editionId, storeId: shop.id, priceXaf: 2500, condition: 'ACCEPTABLE', quantity: 1, reservedQuantity: 1, photoUrl: '/seed/listings/temoin.webp', createdAt: new Date(soon) },
    });
    expect((await home.home()).example).toMatchObject({ listingId: free.id });
    // Given back: it is the newest used copy with a photo again.
    await prisma.listing.update({ where: { id: held.id }, data: { reservedQuantity: 0 } });
    expect((await home.home()).example).toMatchObject({ listingId: held.id });
  });

  it('stopped at its time limit: 503 HOME_TOO_SLOW, never a hung connection', async () => {
    // A read that is certain to outlast the limit, sent in the service's own time-limited
    // transaction (it replaces the first of its four reads): a 1 ms limit on the real reads
    // was a race the reads sometimes won on a small catalogue (flaky, review 06-05).
    const SLEEP_S = 5;
    const reads = home as unknown as { latestPerBook: () => unknown };
    const slow = vi.spyOn(reads, 'latestPerBook').mockImplementation(() => prisma.$queryRaw`SELECT 1 AS "one" FROM pg_sleep(${SLEEP_S})`);
    const limit = home.statementTimeoutMs;
    home.statementTimeoutMs = 200;
    const started = performance.now();
    try {
      await expect(home.home()).rejects.toMatchObject({ status: 503, code: 'HOME_TOO_SLOW' });
      // Postgres cancelled the statement at the limit: the answer did not wait for the sleep.
      expect(performance.now() - started).toBeLessThan((SLEEP_S * 1000) / 2);
      expect(slow).toHaveBeenCalledOnce();
    } finally {
      slow.mockRestore();
      home.statementTimeoutMs = limit;
    }
    // Nothing left running, and the connection serves the next read.
    const sleeping = await prisma.$queryRaw<Array<{ n: number }>>`SELECT count(*)::int AS "n" FROM pg_stat_activity WHERE datname = current_database() AND query LIKE '%pg_sleep%' AND pid <> pg_backend_pid() AND state = 'active'`;
    expect(sleeping[0]!.n).toBe(0);
    await expect(home.home()).resolves.toHaveProperty('shelf');
  });

  it('the route reuses one read for 60 s, and reads again after', async () => {
    const read = vi.spyOn(home, 'home');
    try {
      const start = Date.now() + 10 * 60_000;
      const first = await home.cached(start);
      expect(await home.cached(start + 59_000)).toBe(first);
      expect(read).toHaveBeenCalledTimes(1);
      await home.cached(start + 60_000);
      expect(read).toHaveBeenCalledTimes(2);
    } finally {
      read.mockRestore();
    }
  });

  it('the memo does not outlive the Douala day: a read at 00:00:10 is not the one of 23:59:30', async () => {
    const read = vi.spyOn(home, 'home');
    try {
      // 23:59:30 in Douala (UTC+1) on 01/12/2026, then 40 s later: already 02/12 there.
      const beforeMidnight = Date.parse('2026-12-01T22:59:30Z');
      await home.cached(beforeMidnight);
      await home.cached(beforeMidnight + 20_000);
      expect(read).toHaveBeenCalledTimes(1);
      await home.cached(beforeMidnight + 40_000);
      expect(read).toHaveBeenCalledTimes(2);
    } finally {
      read.mockRestore();
    }
  });

  describe('a book once (story 15-14)', () => {
    const world = pairWorld(`${PREFIX}pair-`, () => prisma);
    afterEach(() => world.cleanUp());

    // A « now » a month ahead: this block's copies are the newest and alone in their week.
    const now = new Date(Date.now() + 30 * DAY);
    const start = weekStart(now).getTime();
    const newest = new Date(start + 2 * DAY);

    /** `count` other books of one copy each, published at `createdAt`. */
    async function others(count: number, createdAt: Date) {
      const shop = await world.shop('Autres');
      const made = [];
      for (let i = 0; i < count; i++) {
        const book = await world.printing(`Autre livre ${i} ${createdAt.getTime()}`, `Auteur Autre ${i}`, 'fr', { cover: false });
        await world.copy(book, shop.id, 3000, { createdAt });
        made.push(book);
      }
      return made;
    }

    it('criterion 1: the arrivals hold the pair once, under the site’s title, with every shop, the lowest price and both languages', async () => {
      const pair = await world.pair({ createdAt: newest });
      await others(12, new Date(start - 3 * DAY));
      for (const [lang, own, other, languages] of [
        ['fr', pair.fr, pair.en, ['fr', 'en']],
        ['en', pair.en, pair.fr, ['en', 'fr']],
      ] as const) {
        const { arrivals } = await home.home(now, lang);
        expect(arrivals.items).toHaveLength(12);
        expect(arrivals.items[0]).toMatchObject({ slug: own.slug, title: own.title, shopsCount: 3, minPriceXaf: 2500, languages, titleLanguage: lang, photoUrl: own.cover, photoIsCover: true });
        expect(arrivals.items.map((i) => i.slug)).not.toContain(other.slug);
      }
    });

    it('criterion 1: the week counts books: the pair and 3 others make 4, and with 2 others « Derniers arrivés »', async () => {
      await world.pair({ createdAt: newest });
      const [third] = await others(3, new Date(start + DAY));
      const week = (await home.home(now)).arrivals;
      expect(week.thisWeek).toBe(true);
      expect(week.items).toHaveLength(4);
      await prisma.listing.deleteMany({ where: { bookId: third!.id } });
      expect((await home.home(now)).arrivals.thisWeek).toBe(false);
    });

    it('criterion 8: only the English copy in stock: the French title, one shop, « Anglais », the English cover', async () => {
      const pair = await world.pair({ createdAt: newest });
      await prisma.listing.updateMany({ where: { bookId: pair.fr.id }, data: { quantity: 0 } });
      const { arrivals } = await home.home(now, 'fr');
      expect(arrivals.items[0]).toMatchObject({ slug: pair.fr.slug, title: pair.fr.title, shopsCount: 1, languages: ['en'], titleLanguage: 'fr', photoUrl: pair.en.cover });
    });

    it('criterion 12: the used example keeps its own copy’s title', async () => {
      const pair = await world.pair({ createdAt: newest });
      await prisma.listing.update({ where: { id: pair.copies.english.id }, data: { photoUrl: '/seed/listings/temoin.webp', createdAt: new Date(now.getTime() + DAY) } });
      expect((await home.home(now, 'fr')).example!.book).toMatchObject({ slug: pair.en.slug, title: pair.en.title });
    });

    it('criterion 11: one answer per language, 400 for another; a join and a separation show after 60 s', async () => {
      const pair = await world.pair({ linked: false, createdAt: newest });
      const admin = await prisma.user.create({ data: { email: `${PREFIX}admin-${Date.now()}@example.com`, name: 'Admin', role: 'ADMIN' } });
      const titles = (answer: HomeDto) => answer.arrivals.items.filter((i) => [pair.fr.slug, pair.en.slug].includes(i.slug)).map((i) => i.title).sort();
      try {
        const from = Date.now() + 40 * DAY;
        const two = [pair.fr.title, pair.en.title].sort();
        expect(titles(await home.cached(from, 'fr'))).toEqual(two);
        const aliasId = await world.join(pair.fr, pair.en);
        expect(titles(await home.cached(from + 59_000, 'fr'))).toEqual(two);
        expect(titles(await home.cached(from + 60_000, 'fr'))).toEqual([pair.fr.title]);
        // The English answer is its own: the French one, cached, is not served for it.
        expect(titles(await home.cached(from + 60_000, 'en'))).toEqual([pair.en.title]);
        expect(titles(await home.cached(from + 61_000, 'fr'))).toEqual([pair.fr.title]);
        await world.separate(aliasId, admin.id);
        expect(titles(await home.cached(from + 120_000, 'fr'))).toEqual(two);
      } finally {
        await prisma.user.delete({ where: { id: admin.id } }).catch(() => undefined);
      }
      const http = request(app.getHttpServer());
      await http.get('/v1/home?lang=en').expect(200);
      await request(app.getHttpServer()).get('/v1/home?lang=de').expect(400);
    });
  });

  describe('a varied mix that turns each Douala day (choice of 30/11/2026)', () => {
    /** 10:00 in Douala on 01/12/2026, and the same day's first and last minute. */
    const day = new Date('2026-12-01T09:00:00Z');
    const dayStart = new Date('2026-11-30T23:00:30Z');
    const dayEnd = new Date('2026-12-01T22:59:30Z');
    const nextDay = (n: number) => new Date(day.getTime() + n * DAY);
    let hidden: Array<{ id: string; quantity: number }> = [];

    // The seed's copies are put out of stock for these tests (and put back after), so the
    // mix is read on this file's shops alone; the global setup seeds again on every run.
    beforeEach(async () => {
      hidden = await prisma.listing.findMany({
        where: { quantity: { gt: 0 }, NOT: { book: { slug: { startsWith: PREFIX } } } },
        select: { id: true, quantity: true },
      });
      await prisma.listing.updateMany({ where: { id: { in: hidden.map((l) => l.id) } }, data: { quantity: 0 } });
    });

    afterEach(async () => {
      const byQuantity = new Map<number, string[]>();
      for (const { id, quantity } of hidden) byQuantity.set(quantity, [...(byQuantity.get(quantity) ?? []), id]);
      for (const [quantity, ids] of byQuantity) await prisma.listing.updateMany({ where: { id: { in: ids } }, data: { quantity } });
      hidden = [];
    });

    let made = 0;
    async function shop(name: string) {
      made += 1;
      return prisma.store.create({ data: { slug: `${PREFIX}mix-${made}`, name, district: 'Akwa' } });
    }

    /** A book in stock at each of `shops` (one copy each); `photo` gives every copy the seller's photo. */
    async function book(title: string, shops: Array<{ id: string }>, photo = false) {
      made += 1;
      const created = await createWork(prisma, { slug: `${PREFIX}mix-${made}`, title, author: 'Auteur Témoin' });
      for (const { id } of shops)
        await prisma.listing.create({
          data: {
            bookId: created.id, editionId: created.editionId,
            storeId: id,
            priceXaf: 3000,
            condition: photo ? 'GOOD' : 'NEW',
            quantity: 1,
            photoUrl: photo ? '/seed/listings/temoin.webp' : null,
          },
        });
      return created;
    }

    /** Which shop each single-shop book is in, by slug. */
    async function shelfShops(slugs: string[]): Promise<string[]> {
      const listings = await prisma.listing.findMany({ where: { book: { slug: { in: slugs } } }, select: { storeId: true } });
      return listings.map((l) => l.storeId);
    }

    const countBy = (values: string[]) => values.reduce((map, v) => map.set(v, (map.get(v) ?? 0) + 1), new Map<string, number>());

    it('the shelf has at most 2 books of one bookshop, even when one shop has most of the stock', async () => {
      const big = await shop('Grande Boutique');
      const others = [await shop('Boutique Deux'), await shop('Boutique Trois'), await shop('Boutique Quatre')];
      for (const [index, other] of others.entries()) for (let i = 0; i < 2; i++) await book(`Autre ${index}-${i}`, [other]);
      // The big shop's books are the newest: a shelf of the latest books would be all theirs.
      for (let i = 0; i < 12; i++) await book(`Grand ${i}`, [big]);

      for (let n = 0; n < 5; n++) {
        const { shelf } = await home.home(nextDay(n));
        expect(shelf).toHaveLength(6);
        const perShop = countBy(await shelfShops(shelf.map((b) => b.slug)));
        expect(Math.max(...perShop.values())).toBeLessThanOrEqual(2);
      }
    });

    it('titles offered by several bookshops come first, then copies with a photo', async () => {
      const shops = [await shop('Boutique A'), await shop('Boutique B'), await shop('Boutique C'), await shop('Boutique D')];
      const wanted = await book('Demandé partout', [shops[0]!, shops[1]!]);
      const photographed = [await book('Photo Une', [shops[2]!], true), await book('Photo Deux', [shops[3]!], true)];
      for (const [index, s] of shops.entries()) for (let i = 0; i < 3; i++) await book(`Seul ${index}-${i}`, [s]);

      for (let n = 0; n < 5; n++) {
        const { shelf } = await home.home(nextDay(n));
        expect(shelf).toHaveLength(6);
        expect(shelf[0]!.slug).toBe(wanted.slug);
        expect(shelf.slice(1, 3).map((b) => b.slug).sort()).toEqual(photographed.map((b) => b.slug).sort());
      }
    });

    it('story 15-14, criterion 2: the pair once on the top shelf, under the site’s title, at the same place in both languages', async () => {
      const world = pairWorld(`${PREFIX}shelf-`, () => prisma);
      const pair = await world.pair();
      // One shop per title: only the book, not either printing, is in several shops.
      await prisma.listing.delete({ where: { id: pair.copies.second.id } });
      try {
        const shops = [await shop('Boutique H'), await shop('Boutique I'), await shop('Boutique J')];
        for (const [index, s] of shops.entries()) for (let i = 0; i < 3; i++) await book(`Seul ${index}-${i}`, [s]);
        for (let n = 0; n < 5; n++) {
          const fr = (await home.home(nextDay(n), 'fr')).shelf;
          const en = (await home.home(nextDay(n), 'en')).shelf;
          // The only book in several shops: first, as « in several shops ».
          expect(fr[0]).toEqual({ slug: pair.fr.slug, title: pair.fr.title, author: pair.author });
          expect(en[0]).toEqual({ slug: pair.en.slug, title: pair.en.title, author: pair.author });
          expect(fr.map((b) => b.slug)).not.toContain(pair.en.slug);
          expect(en.slice(1)).toEqual(fr.slice(1));
        }
      } finally {
        await world.cleanUp();
      }
    });

    it('story 15-14, criterion 2: the day’s draw on the top shelf is one per book, on its work', async () => {
      const world = pairWorld(`${PREFIX}draw-`, () => prisma);
      try {
        // Four books of the same priority (several shops, no photo): only the draw orders them.
        const pairs = [await world.pair(), await world.pair(), await world.pair(), await world.pair()];
        for (let n = 0; n < 5; n++) {
          const day = nextDay(n).toISOString().slice(0, 10);
          // A work's id is its oldest printing's: here the French one.
          const turn = (id: string) => createHash('md5').update(`${day}${id}`).digest('hex');
          const drawn = [...pairs].sort((a, b) => turn(a.fr.id).localeCompare(turn(b.fr.id))).map((p) => p.fr.slug);
          expect((await home.home(nextDay(n), 'fr')).shelf.map((b) => b.slug)).toEqual(drawn);
        }
      } finally {
        await world.cleanUp();
      }
    });

    it('a photo the reader would not see is not preferred', async () => {
      const shops = [await shop('Boutique E'), await shop('Boutique F'), await shop('Boutique G')];
      const foreign = await createWork(prisma, { slug: `${PREFIX}mix-etranger`, title: 'Photo Étrangère', author: 'Auteur Témoin' });
      // Another Cloudinary cloud: the database accepts it, the mapper drops it (allowedPhotoUrl).
      await prisma.listing.create({
        data: { bookId: foreign.id, editionId: foreign.editionId, storeId: shops[0]!.id, priceXaf: 3000, condition: 'GOOD', quantity: 1, photoUrl: 'https://res.cloudinary.com/not-ours/image/upload/v1/x.jpg' },
      });
      const shown = await book('Photo Montrée', [shops[1]!], true);
      for (const [index, s] of shops.entries()) for (let i = 0; i < 3; i++) await book(`Seul ${index}-${i}`, [s]);

      for (let n = 0; n < 5; n++) {
        const { shelf } = await home.home(nextDay(n));
        expect(shelf[0]!.slug).toBe(shown.slug);
      }
    });

    it('the same selection all day, another the next day; the shops turn too', async () => {
      const shops = [];
      for (let s = 0; s < 9; s++) {
        const created = await shop(`Boutique ${s}`);
        shops.push(created);
        // Shop s has s + 1 books: the biggest would always be the same six.
        for (let i = 0; i <= s; i++) await book(`Livre ${s}-${i}`, [created]);
      }

      const morning = await home.home(dayStart);
      const noon = await home.home(day);
      const night = await home.home(dayEnd);
      expect(noon.shelf).toEqual(morning.shelf);
      expect(night.shelf).toEqual(morning.shelf);
      expect(noon.stores).toEqual(morning.stores);
      expect(night.stores).toEqual(morning.stores);
      expect(morning.shelf).toHaveLength(6);
      expect(morning.stores).toHaveLength(6);

      const tomorrow = await home.home(new Date(dayEnd.getTime() + 60_000));
      expect(tomorrow.shelf).not.toEqual(morning.shelf);

      // Over a week, the shops shown are not always the six with the most books.
      const biggest = shops.slice(-6).map((s) => s.slug).sort();
      const seen = new Set<string>();
      let notBiggest = 0;
      for (let n = 0; n < 7; n++) {
        const { stores } = await home.home(nextDay(n));
        expect(stores).toHaveLength(6);
        expect(stores.every((s) => s.inStock >= 1)).toBe(true);
        for (const s of stores) seen.add(s.slug);
        if (stores.map((s) => s.slug).sort().join() !== biggest.join()) notBiggest += 1;
      }
      expect(seen.size).toBeGreaterThan(6);
      expect(notBiggest).toBeGreaterThan(0);
    });

    it('one bookshop with 5 books: its 5 books fill the shelf (the cap of 2 needs other shops)', async () => {
      const only = await shop('Seule Boutique');
      const books = [];
      for (let i = 0; i < 5; i++) books.push(await book(`Unique ${i}`, [only]));
      const { shelf, stores } = await home.home(day);
      expect(shelf.map((b) => b.slug).sort()).toEqual(books.map((b) => b.slug).sort());
      expect(stores.map((s) => s.slug)).toEqual([only.slug]);
    });

    // The fill runs in a hook (under hookTimeout): on the CI runner it alone could take the
    // whole test time limit; the test itself times the answer alone, against the same 2 s.
    describe('20 000 copies in 50 shops', () => {
      beforeAll(async () => {
        // Written in SQL in one go: 5 000 books, each in 4 of the 50 shops.
        await prisma.$executeRaw`
          INSERT INTO "Store" ("id", "slug", "name", "district", "updatedAt")
          SELECT gen_random_uuid(), ${PREFIX} || 'masse-' || s, 'Boutique ' || s, 'Akwa', now() FROM generate_series(1, 50) s`;
        await prisma.$executeRaw`
          INSERT INTO "Book" ("id", "slug", "title", "author", "updatedAt")
          SELECT gen_random_uuid(), ${PREFIX} || 'masse-' || b, 'Livre ' || b, 'Auteur Témoin', now() FROM generate_series(1, 5000) b`;
        // One edition each (story 04-01), as the migration gave every book.
        await prisma.$executeRaw`
          INSERT INTO "BookEdition" ("id", "bookId", "updatedAt")
          SELECT gen_random_uuid(), b."id", now() FROM "Book" b WHERE b."slug" LIKE ${PREFIX + 'masse-%'}`;
        await prisma.$executeRaw`
          INSERT INTO "Listing" ("id", "bookId", "editionId", "storeId", "priceXaf", "condition", "quantity", "photoUrl", "createdAt", "updatedAt")
          SELECT gen_random_uuid(), b."id", e."id", s."id", 3000, 'GOOD', 1,
                 CASE WHEN k = 0 THEN '/seed/listings/temoin.webp' END, now(), now()
          FROM "Book" b
          JOIN "BookEdition" e ON e."bookId" = b."id"
          CROSS JOIN generate_series(0, 3) k
          JOIN "Store" s ON s."slug" = ${PREFIX} || 'masse-' || (1 + (abs(hashtext(b."slug")) + k * 13) % 50)
          WHERE b."slug" LIKE ${PREFIX + 'masse-%'}`;
        // Fresh statistics, as a catalogue of this size has: 20 000 rows written in one go, and
        // as many deleted by the previous run, otherwise leave the planner on stale counts (the
        // answer then crossed the 2 s limit on back-to-back runs, review 06-05).
        await prisma.$executeRaw`ANALYZE "Book"`;
        await prisma.$executeRaw`ANALYZE "Listing"`;
        await prisma.$executeRaw`ANALYZE "Store"`;
      });

      it('20 000 copies in 50 shops: bounded answers within the time limit, the mix kept', async () => {
        expect(await prisma.listing.count({ where: { book: { slug: { startsWith: `${PREFIX}masse-` } } } })).toBe(20_000);

        const started = Date.now();
        const answer = await home.home(day);
        expect(Date.now() - started).toBeLessThan(2_000);
        expect(answer.shelf).toHaveLength(6);
        expect(answer.arrivals.items.length).toBeLessThanOrEqual(12);
        expect(answer.stores).toHaveLength(6);
        expect(answer.example).not.toBeNull();
        // Still one rotation for the whole day.
        expect((await home.home(dayEnd)).shelf).toEqual(answer.shelf);
      });
    });
  });

  it('arrivals are books: each once, counted over every copy in stock, dated by its newest (story 04-10)', async () => {
    const a = await prisma.store.create({ data: { slug: `${PREFIX}arr-a`, name: 'Arrivage A', district: 'Bastos' } });
    const b = await prisma.store.create({ data: { slug: `${PREFIX}arr-b`, name: 'Arrivage B', district: 'Akwa' } });
    const later = Date.now() + 120_000;
    const book = await createWork(prisma, { slug: `${PREFIX}arr-book`, title: 'Arrivage Groupé', author: 'Auteur Arrivage' });
    // An old cheap copy with a photo, a new dearer one elsewhere: the book is dated by the new one,
    // shows « 2 boutiques · dès 1 500 F », and the cheap copy's photo.
    await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: a.id, priceXaf: 1500, condition: 'GOOD', quantity: 1, photoUrl: '/seed/listings/open-book-apples.webp', createdAt: new Date(later - 40 * DAY) } });
    await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: b.id, priceXaf: 6000, condition: 'NEW', quantity: 1, createdAt: new Date(later) } });
    await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: b.id, priceXaf: 5000, condition: 'NEW', quantity: 1, createdAt: new Date(later - 1000) } });
    const { arrivals } = await home.home(new Date(later + 1000));
    expect(arrivals.items[0]).toEqual({
      slug: book.slug, title: 'Arrivage Groupé', author: 'Auteur Arrivage', photoUrl: '/seed/listings/open-book-apples.webp', photoIsCover: false, shopsCount: 2, minPriceXaf: 1500, matchedAlias: null, titleLanguage: 'fr', languages: ['fr'],
    });
    expect(arrivals.items.filter((i) => i.slug === book.slug)).toHaveLength(1);
  });

  describe('this week, in Douala days', () => {
    // A « now » a month ahead: the seed's copies are all older than this week, these are the newest.
    const now = new Date(Date.now() + 30 * DAY);
    const start = weekStart(now).getTime();

    /** One book per date, one copy each; answers the books' slugs, in order. */
    const listingOf = new Map<string, string>();
    async function copies(dates: Date[]): Promise<string[]> {
      const shop = await prisma.store.create({ data: { slug: `${PREFIX}semaine`, name: 'Rayon Semaine', district: 'Bastos' } });
      const slugs: string[] = [];
      for (const [index, createdAt] of dates.entries()) {
        const book = await createWork(prisma, { slug: `${PREFIX}livre-${index}`, title: `Livre Témoin ${index}`, author: 'Auteur Témoin' });
        const listing = await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: shop.id, priceXaf: 2000 + index, condition: 'GOOD', quantity: 1, createdAt } });
        listingOf.set(book.slug, listing.id);
        slugs.push(book.slug);
      }
      return slugs;
    }

    it('2 this week and 10 older: « Derniers arrivés », the most recent books', async () => {
      const ids = await copies([
        ...[1, 2].map((h) => new Date(now.getTime() - h * 3_600_000)),
        ...Array.from({ length: 10 }, (_, i) => new Date(start - (i + 1) * DAY)),
      ]);
      const { arrivals } = await home.home(now);
      expect(arrivals.thisWeek).toBe(false);
      expect(arrivals.items.map((i) => i.slug)).toEqual(ids);
    });

    it('5 this week: « Arrivés cette semaine » with those 5', async () => {
      const ids = await copies([
        ...[1, 2, 3, 4, 5].map((d) => new Date(now.getTime() - d * 3_600_000)),
        ...Array.from({ length: 7 }, (_, i) => new Date(start - (i + 1) * DAY)),
      ]);
      const { arrivals } = await home.home(now);
      expect(arrivals.thisWeek).toBe(true);
      expect(arrivals.items.map((i) => i.slug)).toEqual(ids.slice(0, 5));
    });

    it('the week starts at midnight in Douala six days ago, not a millisecond before', async () => {
      const recent = [1, 2, 3].map((h) => new Date(now.getTime() - h * 3_600_000));
      const atStart = await copies([...recent, new Date(start)]);
      const counted = await home.home(now);
      expect(counted.arrivals.thisWeek).toBe(true);
      expect(counted.arrivals.items.map((i) => i.slug)).toEqual(atStart);

      await prisma.listing.update({ where: { id: listingOf.get(atStart[3]!)! }, data: { createdAt: new Date(start - 1) } });
      const missed = await home.home(now);
      expect(missed.arrivals.thisWeek).toBe(false);
      expect(missed.arrivals.items.slice(0, 4).map((i) => i.slug)).toEqual(atStart);
    });
  });
});
