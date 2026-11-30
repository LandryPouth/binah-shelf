import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { weekStart } from '../src/catalog/home-week.js';
import type { HomeDto } from '../src/catalog/home.dto.js';
import { HomeService } from '../src/catalog/home.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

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

  it('public, in stock, one copy per book', async () => {
    const shop = await prisma.store.create({ data: { slug: `${PREFIX}rayon`, name: 'Rayon Témoin', district: 'Essos' } });
    const empty = await prisma.store.create({ data: { slug: `${PREFIX}vide`, name: 'Boutique Vide', district: 'Akwa' } });
    const book = await prisma.book.create({ data: { slug: `${PREFIX}deux-copies`, title: 'Deux Copies Témoins', author: 'Auteur Témoin' } });
    const soon = new Date(Date.now() + 60_000);
    // Two copies of one book in stock, and a newer one sold out: one item, the newest in stock.
    await prisma.listing.create({ data: { bookId: book.id, storeId: shop.id, priceXaf: 3000, condition: 'GOOD', quantity: 1, createdAt: new Date(soon.getTime() - 2000) } });
    const newest = await prisma.listing.create({ data: { bookId: book.id, storeId: shop.id, priceXaf: 5000, condition: 'NEW', quantity: 2, createdAt: new Date(soon.getTime() - 1000) } });
    await prisma.listing.create({ data: { bookId: book.id, storeId: empty.id, priceXaf: 4000, condition: 'FAIR', quantity: 0, createdAt: soon } });

    // No cookie, no session: the home answers, and may be cached 60 s.
    const res = await request(app.getHttpServer()).get('/v1/home').expect(200);
    expect(res.headers['cache-control']).toBe('public, max-age=60, s-maxage=60');
    expect(res.headers['set-cookie']).toBeUndefined();
    const body = res.body as HomeDto;
    expect(Object.keys(body).sort()).toEqual(['arrivals', 'example', 'shelf', 'stores']);

    const ids = body.arrivals.items.map((i) => i.listingId);
    const listings = await prisma.listing.findMany({ where: { id: { in: ids } }, select: { quantity: true, bookId: true } });
    expect(listings).toHaveLength(ids.length);
    expect(listings.every((l) => l.quantity > 0)).toBe(true);
    expect(new Set(listings.map((l) => l.bookId)).size).toBe(ids.length);
    expect(ids.length).toBeLessThanOrEqual(12);
    expect(body.arrivals.items[0]).toMatchObject({ listingId: newest.id, priceXaf: 5000, store: { name: 'Rayon Témoin' } });
    expect(body.shelf[0]).toEqual({ slug: book.slug, title: 'Deux Copies Témoins', author: 'Auteur Témoin' });
    expect(body.shelf.length).toBeLessThanOrEqual(6);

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
    const book = await prisma.book.create({ data: { slug: `${PREFIX}photos`, title: 'Livre Photo Témoin', author: 'Auteur Témoin' } });
    const soon = Date.now() + 60_000;
    const shown = await prisma.listing.create({
      data: { bookId: book.id, storeId: shop.id, priceXaf: 3000, condition: 'GOOD', quantity: 1, photoUrl: '/seed/listings/temoin.webp', createdAt: new Date(soon - 1000) },
    });
    // Newer, with a photo of another Cloudinary cloud: the mapper would drop it, so it is not the example.
    await prisma.listing.create({
      data: { bookId: book.id, storeId: shop.id, priceXaf: 2500, condition: 'FAIR', quantity: 1, photoUrl: 'https://res.cloudinary.com/not-ours/image/upload/v1/x.jpg', createdAt: new Date(soon) },
    });
    const { example } = await home.home();
    expect(example).toMatchObject({ listingId: shown.id, photoUrl: '/seed/listings/temoin.webp' });
  });

  it('stopped at its time limit: 503 HOME_TOO_SLOW, never a hung connection', async () => {
    const limit = home.statementTimeoutMs;
    home.statementTimeoutMs = 1;
    try {
      await expect(home.home()).rejects.toMatchObject({ status: 503, code: 'HOME_TOO_SLOW' });
    } finally {
      home.statementTimeoutMs = limit;
    }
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

  describe('this week, in Douala days', () => {
    // A « now » a month ahead: the seed's copies are all older than this week, these are the newest.
    const now = new Date(Date.now() + 30 * DAY);
    const start = weekStart(now).getTime();

    async function copies(dates: Date[]): Promise<string[]> {
      const shop = await prisma.store.create({ data: { slug: `${PREFIX}semaine`, name: 'Rayon Semaine', district: 'Bastos' } });
      const ids: string[] = [];
      for (const [index, createdAt] of dates.entries()) {
        const book = await prisma.book.create({ data: { slug: `${PREFIX}livre-${index}`, title: `Livre Témoin ${index}`, author: 'Auteur Témoin' } });
        const listing = await prisma.listing.create({ data: { bookId: book.id, storeId: shop.id, priceXaf: 2000 + index, condition: 'GOOD', quantity: 1, createdAt } });
        ids.push(listing.id);
      }
      return ids;
    }

    it('2 this week and 10 older: « Derniers arrivés », the most recent copies', async () => {
      const ids = await copies([
        ...[1, 2].map((h) => new Date(now.getTime() - h * 3_600_000)),
        ...Array.from({ length: 10 }, (_, i) => new Date(start - (i + 1) * DAY)),
      ]);
      const { arrivals } = await home.home(now);
      expect(arrivals.thisWeek).toBe(false);
      expect(arrivals.items.map((i) => i.listingId)).toEqual(ids);
    });

    it('5 this week: « Arrivés cette semaine » with those 5', async () => {
      const ids = await copies([
        ...[1, 2, 3, 4, 5].map((d) => new Date(now.getTime() - d * 3_600_000)),
        ...Array.from({ length: 7 }, (_, i) => new Date(start - (i + 1) * DAY)),
      ]);
      const { arrivals } = await home.home(now);
      expect(arrivals.thisWeek).toBe(true);
      expect(arrivals.items.map((i) => i.listingId)).toEqual(ids.slice(0, 5));
    });

    it('the week starts at midnight in Douala six days ago, not a millisecond before', async () => {
      const recent = [1, 2, 3].map((h) => new Date(now.getTime() - h * 3_600_000));
      const atStart = await copies([...recent, new Date(start)]);
      const counted = await home.home(now);
      expect(counted.arrivals.thisWeek).toBe(true);
      expect(counted.arrivals.items.map((i) => i.listingId)).toEqual(atStart);

      await prisma.listing.update({ where: { id: atStart[3] }, data: { createdAt: new Date(start - 1) } });
      const missed = await home.home(now);
      expect(missed.arrivals.thisWeek).toBe(false);
      expect(missed.arrivals.items.slice(0, 4).map((i) => i.listingId)).toEqual(atStart);
    });
  });
});
