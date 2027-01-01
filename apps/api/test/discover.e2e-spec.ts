import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import type { DiscoverDto } from '../src/catalog/discover.dto.js';
import { DiscoverService } from '../src/catalog/discover.service.js';
import { Prisma } from '../src/generated/prisma/client.js';
import { serviceFees } from '../src/pricing/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cartWorld } from './fixtures/cart-world.js';
import { createWork } from './fixtures/works.js';
import { pairWorld } from './fixtures/pair.js';

/** Everything this file creates starts with this prefix and is deleted by it. */
const PREFIX = 'e2e-discover-';
const DAY = 24 * 60 * 60 * 1000;

/** The rates of an order written straight in the table: the suite's (10 % + 3 %, on the reader). */
const RATES = { commissionRateBps: 1000, providerFeeBps: 300, buyerShareBps: 10_000 };

describe('GET /v1/discover (story 16-03)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let discover: DiscoverService;
  const world = cartWorld(PREFIX, () => app, () => prisma);
  /** Only this file's books: the seed's catalogue stays out of the shelves under test. */
  const ours = Prisma.sql`b."slug" LIKE ${`${PREFIX}%`}`;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    discover = app.get(DiscoverService);
    await world.cleanUp();
  });

  afterEach(() => world.cleanUp());

  afterAll(async () => {
    await world.cleanUp();
    await app.close();
  });

  /** A book of `rayon` with one copy in stock at each shop, first published `daysAgo` days ago. */
  async function book(name: string, rayon: 'ROMANS' | 'SCOLAIRE', shops: { id: string }[], daysAgo: number) {
    const work = await createWork(prisma, { slug: `${PREFIX}${name}`, title: `Livre ${name}`, author: 'Auteur Témoin', rayon });
    const publishedAt = new Date(Date.now() - daysAgo * DAY);
    const copies = [];
    for (const shop of shops) {
      copies.push(await prisma.listing.create({ data: { bookId: work.id, editionId: work.editionId, storeId: shop.id, priceXaf: 3000, condition: 'GOOD', quantity: 2, publishedAt, createdAt: publishedAt } }));
    }
    return { ...work, copies };
  }

  /**
   * An order of `listingId` by `buyerId`, written straight in the table, `daysAgo` days ago; a paid
   * one carries its `paidAt` unless `byHand` (set paid without it, dated by its creation).
   */
  async function order(
    buyerId: string,
    storeId: string,
    listingId: string,
    status: 'PAID' | 'ACCEPTED' | 'READY_FOR_HANDOVER' | 'PENDING_PAYMENT' | 'CANCELLED',
    daysAgo = 1,
    byHand = false,
  ) {
    const at = new Date(Date.now() - daysAgo * DAY);
    return prisma.order.create({
      data: {
        ref: `BNH-98${String(Math.floor(Math.random() * 100)).padStart(2, '0')}-${String(Math.floor(Math.random() * 10_000)).padStart(4, '0')}`,
        buyerId,
        storeId,
        status,
        mode: 'CUSTOMER_PICKUP',
        booksXaf: 3000,
        deliveryFeeXaf: 0,
        ...RATES,
        ...serviceFees({ booksXaf: 3000, rates: RATES }),
        totalXaf: 3390,
        holdExpiresAt: new Date(at.getTime() + 15 * 60_000),
        idempotencyKey: randomUUID(),
        createdAt: at,
        paidAt: byHand || status === 'PENDING_PAYMENT' || status === 'CANCELLED' ? null : at,
        items: { create: [{ listingId, quantity: 1, unitPriceXaf: 3000, title: 'Livre', author: 'Auteur Témoin', condition: 'GOOD', storeName: 'Boutique', storeDistrict: 'Bastos' }] },
        history: { create: { from: null, to: 'PENDING_PAYMENT', at } },
      },
    });
  }

  it('criteria 1-2: popular by distinct paid buyers, then shops, then the newest; one badge; rayons in the chips’ order', async () => {
    const [s1, s2, s3, s4] = [await world.shop('Un'), await world.shop('Deux'), await world.shop('Trois'), await world.shop('Quatre')];
    const pending = await prisma.store.create({ data: { slug: `${PREFIX}pending-${randomUUID().slice(0, 8)}`, name: 'En attente', district: 'Akwa', status: 'PENDING' } });
    const [r1, r2, r3, r4] = [await world.reader('r1'), await world.reader('r2'), await world.reader('r3'), await world.reader('r4')];

    const a = await book('a', 'ROMANS', [s1], 60);
    const b = await book('b', 'ROMANS', [s1, s2, s3, s4], 60);
    const c = await book('c', 'SCOLAIRE', [s1], 3);
    const d = await book('d', 'SCOLAIRE', [s1], 40);
    // A: two distinct buyers (one bought twice) of paid orders: much asked.
    await order(r1.id, s1.id, a.copies[0]!.id, 'PAID');
    await order(r1.id, s1.id, a.copies[0]!.id, 'ACCEPTED');
    await order(r2.id, s1.id, a.copies[0]!.id, 'PAID');
    // E: three buyers, one ready for handover and one set paid by hand (no `paidAt`, dated by creation).
    const e = await book('e', 'ROMANS', [s1], 50);
    await order(r1.id, s1.id, e.copies[0]!.id, 'READY_FOR_HANDOVER');
    await order(r3.id, s1.id, e.copies[0]!.id, 'PAID', 2, true);
    await order(r4.id, s1.id, e.copies[0]!.id, 'READY_FOR_HANDOVER', 5);
    // One: a single buyer moves nothing (2 at least), and a hand-paid order of 31 days is too old.
    const one = await book('one', 'SCOLAIRE', [s1], 50);
    await order(r1.id, s1.id, one.copies[0]!.id, 'PAID');
    await order(r2.id, s1.id, one.copies[0]!.id, 'PAID', 31, true);
    // B: one paid buyer; unpaid, cancelled and too old orders do not count.
    await order(r3.id, s2.id, b.copies[1]!.id, 'PAID');
    await order(r4.id, s1.id, b.copies[0]!.id, 'PENDING_PAYMENT');
    await order(r4.id, s1.id, b.copies[0]!.id, 'CANCELLED');
    await order(r2.id, s1.id, b.copies[0]!.id, 'PAID', 31);
    // Out: a sold-out book that sold well, and a book in stock only at a shop not approved.
    const sold = await book('sold-out', 'ROMANS', [s1], 60);
    await prisma.listing.update({ where: { id: sold.copies[0]!.id }, data: { quantity: 0 } });
    await order(r1.id, s1.id, sold.copies[0]!.id, 'PAID');
    await order(r2.id, s1.id, sold.copies[0]!.id, 'PAID');
    await book('hidden', 'ROMANS', [pending], 1);

    const shelves = await discover.discover(new Date(), ours);
    expect(shelves.popular.map((x) => [x.slug, x.badge])).toEqual([
      [e.slug, 'MUCH_ASKED'],
      [a.slug, 'MUCH_ASKED'],
      [b.slug, 'MANY_SHOPS'],
      [c.slug, 'NEW'],
      [d.slug, null],
      [one.slug, null],
    ]);
    expect(shelves.popular[2]).toMatchObject({ title: 'Livre b', shopsCount: 4, minPriceXaf: 3000 });
    expect(shelves.rayons.map((r) => [r.rayon, r.books.map((x) => x.slug)])).toEqual([
      ['ROMANS', [b.slug, e.slug, a.slug]],
      ['SCOLAIRE', [c.slug, d.slug, one.slug]],
    ]);
  });

  it('criterion 3: public, cached 60 s, and no buyer, name or order in the answer', async () => {
    const shop = await world.shop('Cache');
    const [reader, other] = [await world.reader('cache'), await world.reader('cache-2')];
    // Bought by two readers, so it is on « Les plus demandés »: the check below is never vacuous.
    const work = await book('cache', 'ROMANS', [shop], 60);
    const placed = await order(reader.id, shop.id, work.copies[0]!.id, 'PAID');
    const second = await order(other.id, shop.id, work.copies[0]!.id, 'PAID');

    const res = await world.http().get('/v1/discover').expect(200);
    expect(res.headers['cache-control']).toBe('public, max-age=60, s-maxage=60');
    expect(res.headers['set-cookie']).toBeUndefined();
    const body = res.body as DiscoverDto;
    expect(Object.keys(body).sort()).toEqual(['popular', 'rayons']);
    expect(body.popular.length).toBeLessThanOrEqual(12);
    expect(body.rayons.every((r) => r.books.length >= 1 && r.books.length <= 6)).toBe(true);
    expect(body.popular.find((x) => x.slug === work.slug)).toMatchObject({ badge: 'MUCH_ASKED' });
    const raw = JSON.stringify(body);
    for (const secret of [reader.id, other.id, placed.id, placed.ref, second.id, second.ref, 'Aïcha', 'buyer']) expect(raw).not.toContain(secret);
  });

  describe('a book once (story 15-14)', () => {
    const pairs = pairWorld(`${PREFIX}pair-`, () => prisma);
    // Orders first (they hold the copies), then the pair's books and covers.
    afterEach(async () => {
      await world.cleanUp();
      await pairs.cleanUp();
    });
    const ago = (days: number) => new Date(Date.now() - days * DAY);

    it('criterion 3: once in « Les plus demandés » with 2 buyers and once in its rayon; one buyer of both titles is one', async () => {
      const pair = await pairs.pair();
      const [r1, r2] = [await world.reader('both'), await world.reader('english')];
      await order(r1.id, pair.shops.one.id, pair.copies.first.id, 'PAID');
      await order(r1.id, pair.shops.three.id, pair.copies.english.id, 'PAID');
      const alone = await discover.discover(new Date(), ours);
      expect(alone.popular.map((b) => [b.slug, b.badge])).toEqual([[pair.fr.slug, 'NEW']]);
      await order(r2.id, pair.shops.three.id, pair.copies.english.id, 'PAID');
      for (const [lang, slug, cover] of [['fr', pair.fr.slug, pair.fr.cover], ['en', pair.en.slug, pair.en.cover]] as const) {
        const shelves = await discover.discover(new Date(), ours, lang);
        expect(shelves.popular).toEqual([expect.objectContaining({ slug, badge: 'MUCH_ASKED', shopsCount: 3, minPriceXaf: 2500, photoUrl: cover })]);
        expect(shelves.rayons.map((r) => [r.rayon, r.books.map((b) => b.slug)])).toEqual([['ROMANS', [slug]]]);
      }
    });

    it('criterion 3: a first copy of 60 days ago under either title: no « Nouveau »; one shop with both titles: no « Dans 2 boutiques »', async () => {
      const pair = await pairs.pair();
      await prisma.listing.update({ where: { id: pair.copies.english.id }, data: { publishedAt: ago(60), createdAt: ago(60) } });
      expect((await discover.discover(new Date(), ours)).popular.map((b) => b.badge)).toEqual(['MANY_SHOPS']);
      await prisma.listing.deleteMany({ where: { id: { in: [pair.copies.first.id, pair.copies.second.id] } } });
      await pairs.copy(pair.fr, pair.shops.three.id, 3000);
      expect((await discover.discover(new Date(), ours)).popular.map((b) => [b.shopsCount, b.badge])).toEqual([[1, null]]);
    });

    it('criterion 3: with 7 other books in the rayon, its shelf has 6 books, the pair once', async () => {
      const pair = await pairs.pair();
      const shop = await world.shop('Sept');
      for (let i = 0; i < 7; i++) await book(`autre-${i}`, 'ROMANS', [shop], 20);
      const [shelf] = (await discover.discover(new Date(), ours)).rayons;
      expect(shelf!.books).toHaveLength(6);
      expect(shelf!.books.filter((b) => b.slug === pair.fr.slug || b.slug === pair.en.slug)).toHaveLength(1);
    });

    it('criterion 11: one answer per language, 400 for another; a join shows after 60 s; one between the two reads loses no shelf', async () => {
      const pair = await pairs.pair({ linked: false });
      // In enough shops to be on « Les plus demandés » even as two books.
      for (let i = 0; i < 4; i++) {
        const shop = await pairs.shop();
        await pairs.copy(pair.fr, shop.id, 3000);
        await pairs.copy(pair.en, shop.id, 3000);
      }
      const from = Date.now() + 10 * DAY;
      const mine = (answer: DiscoverDto) => answer.popular.map((b) => b.title).filter((t) => t === pair.fr.title || t === pair.en.title).sort();
      const two = [pair.fr.title, pair.en.title].sort();
      expect(mine(await discover.cached(from, 'fr'))).toEqual(two);
      // Joined between the two reads of the shelves: no error, and no book twice.
      const reads = discover as unknown as { cards: (ids: string[], lang: string) => Promise<unknown> };
      const cards = reads.cards.bind(discover);
      const spy = vi.spyOn(reads, 'cards').mockImplementationOnce(async (ids, lang) => {
        await pairs.join(pair.fr, pair.en);
        return cards(ids, lang);
      });
      try {
        const between = await discover.discover(new Date(), ours);
        expect(spy).toHaveBeenCalledOnce();
        expect(between.popular.map((b) => b.title)).toEqual([pair.fr.title]);
      } finally {
        spy.mockRestore();
      }
      expect(mine(await discover.cached(from + 59_000, 'fr'))).toEqual(two);
      expect(mine(await discover.cached(from + 60_000, 'fr'))).toEqual([pair.fr.title]);
      expect(mine(await discover.cached(from + 60_000, 'en'))).toEqual([pair.en.title]);
      await world.http().get('/v1/discover?lang=en').expect(200);
      await world.http().get('/v1/discover?lang=de').expect(400);
    });
  });

  it('stopped at its time limit: 503 DISCOVER_TOO_SLOW, never a hung connection', async () => {
    // A filter certain to outlast the limit (it sleeps 5 s on the first book it meets), in the
    // service's own time-limited transaction; a 1 ms limit on the real read would be a race.
    const SLEEP_S = 5;
    const limit = discover.statementTimeoutMs;
    discover.statementTimeoutMs = 200;
    const started = performance.now();
    try {
      await expect(discover.discover(new Date(), Prisma.sql`pg_sleep(${SLEEP_S}) IS NOT NULL`)).rejects.toMatchObject({ status: 503, code: 'DISCOVER_TOO_SLOW' });
      expect(performance.now() - started).toBeLessThan((SLEEP_S * 1000) / 2);
    } finally {
      discover.statementTimeoutMs = limit;
    }
    const sleeping = await prisma.$queryRaw<Array<{ n: number }>>`SELECT count(*)::int AS "n" FROM pg_stat_activity WHERE datname = current_database() AND query LIKE '%pg_sleep%' AND pid <> pg_backend_pid() AND state = 'active'`;
    expect(sleeping[0]!.n).toBe(0);
  });
});
