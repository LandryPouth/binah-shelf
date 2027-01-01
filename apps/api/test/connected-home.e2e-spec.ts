import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { pickCandidates } from '../src/catalog/public/index.js';
import { configureApp } from '../src/app.setup.js';
import { ConnectedHomeService, pickWeek, PRODUCT_VIEW_PURGE_JOB, ReaderSignals } from '../src/home/public/index.js';
import { serviceFees } from '../src/pricing/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { ShelfService } from '../src/shelf/public/index.js';
import { READER_PASS } from './fixtures/cart-world.js';
import { requestWorld } from './fixtures/request-world.js';
import { createWork } from './fixtures/works.js';
import { pairWorld } from './fixtures/pair.js';

const PREFIX = 'connected-home-';
const DAY_MS = 24 * 3600_000;

type Rayon = 'ROMANS' | 'ESSAIS' | 'BD_MANGAS' | 'JEUNESSE';
type Home = {
  greeting: { firstName: string; today: string; place: { city: string; district: string | null } | null };
  shelfCount: number;
  picks: { slug: string; matchPercent: number }[];
  hasSignals: boolean;
  tiles: {
    onItsWay: { title: string; storeName: string; mode: string; delay: string | null; ref: string } | null;
    foundRequest: { title: string; shops: number; priceXaf: number; bookSlug: string | null } | null;
    shelf: { count: number; drops: number; dropTitle: string | null } | null;
    city: { city: string; shops: number; openShopName: string | null } | null;
  };
  similar: { because: { slug: string; title: string }; books: { slug: string }[] } | null;
  tastes: string[];
  shops: { slug: string; name: string; arrivals: number }[];
};

/** The rates of an order written straight in the table: the suite's (10 % + 3 %, on the reader). */
const RATES = { commissionRateBps: 1000, providerFeeBps: 300, buyerShareBps: 10_000 };

describe('connected home (story 11-07): the signed-in reader’s own home, tastes and opened books', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let homes: ConnectedHomeService;
  let signals: ReaderSignals;
  let shelf: ShelfService;
  const world = requestWorld(PREFIX, () => app, () => prisma);
  const http = () => world.http();
  const bookIds: string[] = [];
  const orderIds: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    homes = app.get(ConnectedHomeService);
    signals = app.get(ReaderSignals);
    shelf = app.get(ShelfService);
  });

  afterAll(async () => {
    await prisma.orderStatusHistory.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.orderItem.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    await prisma.listing.deleteMany({ where: { bookId: { in: bookIds } } });
    await world.cleanUp();
    await prisma.book.deleteMany({ where: { id: { in: bookIds } } });
    await app.close();
  });

  /** A new book with one copy in stock at `shopId`. */
  async function copy(shopId: string, title: string, over: { rayon?: Rayon; author?: string; condition?: 'NEW' | 'GOOD'; priceXaf?: number; language?: string; createdAt?: Date } = {}) {
    const work = await createWork(prisma, {
      slug: `${PREFIX}${randomUUID().slice(0, 8)}`,
      title,
      author: over.author ?? `Auteur ${randomUUID().slice(0, 6)}`,
      rayon: over.rayon ?? 'ROMANS',
      language: over.language ?? 'fr',
    });
    bookIds.push(work.id);
    const listing = await prisma.listing.create({
      data: { bookId: work.id, editionId: work.editionId, storeId: shopId, priceXaf: over.priceXaf ?? 5500, condition: over.condition ?? 'GOOD', quantity: 1, status: 'PUBLISHED', publishedAt: over.createdAt ?? new Date(), ...(over.createdAt ? { createdAt: over.createdAt } : {}) },
    });
    return { book: work, listing };
  }

  async function order(buyerId: string, storeId: string, listingId: string, title: string, status: 'ACCEPTED' | 'PAID' | 'CANCELLED', language: string | null = null) {
    const created = await prisma.order.create({
      data: {
        ref: `BNH-${String(randomInt(10_000)).padStart(4, '0')}-${String(randomInt(10_000)).padStart(4, '0')}`,
        buyerId,
        storeId,
        status,
        mode: 'SELLER_DELIVERY',
        delay: 'NEXT_DAY',
        delayLabel: 'Demain',
        booksXaf: 5500,
        deliveryFeeXaf: 0,
        ...RATES,
        ...serviceFees({ booksXaf: 5500, rates: RATES }),
        totalXaf: 6215,
        holdExpiresAt: new Date(Date.now() + 15 * 60_000),
        idempotencyKey: randomUUID(),
        paidAt: status === 'CANCELLED' ? null : new Date(),
        items: { create: [{ listingId, quantity: 1, unitPriceXaf: 5500, title, language, author: 'Mongo Beti', condition: 'GOOD', storeName: 'Page 237', storeDistrict: 'Bastos' }] },
      },
    });
    orderIds.push(created.id);
    return created;
  }

  const keep = (cookie: string, listingId: string) => http().put(`/v1/shelf/${listingId}`).set('Cookie', cookie).expect(201);
  const tastes = (cookie: string, list: string[]) => http().put('/v1/me/tastes').set('Cookie', cookie).send({ tastes: list });
  const homeOf = async (cookie: string): Promise<Home> => (await http().get('/v1/me/home').set('Cookie', cookie).expect(200)).body as Home;
  const rayonOf = async (slug: string) => (await prisma.book.findUniqueOrThrow({ where: { slug }, select: { rayon: true } })).rayon;

  it('home of a reader with tastes, shelf and order; the public home for a visitor', async () => {
    const aicha = await world.reader('aicha');
    const { shop } = await world.sellerShop('page', 'Page 237', 'YAOUNDE');
    await prisma.pickupHours.createMany({ data: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ storeId: shop.id, weekday, opensAt: 0, closesAt: 1439 })) });
    expect((await tastes(aicha.cookie, ['ROMANS', 'USED']).expect(200)).body).toEqual({ tastes: ['ROMANS', 'USED'] });
    // 12 copies on her shelf, and a book she bought (Ville cruelle), on its way.
    const kept: string[] = [];
    for (let i = 0; i < 12; i++) {
      const { book, listing } = await copy(shop.id, `Gardé ${i}`);
      await keep(aicha.cookie, listing.id);
      kept.push(book.slug);
    }
    const ville = await copy(shop.id, 'Ville cruelle');
    const onItsWay = await order(aicha.id, shop.id, ville.listing.id, 'Ville cruelle', 'ACCEPTED');
    // Five used romans she has not seen: enough for 4 picks.
    for (let i = 0; i < 5; i++) await copy(shop.id, `Roman d’occasion ${i}`, { condition: 'GOOD' });
    await prisma.deliveryAddress.create({
      data: { userId: aicha.id, label: 'Maison', recipientName: 'Aïcha', phone: '+237677000001', city: 'YAOUNDE', district: 'Bastos', addressLine: 'Rue 1.234' },
    });
    // A request found at 2 shops from 5 500 F.
    await prisma.bookRequest.create({
      data: {
        userId: aicha.id,
        title: 'Le Monde s’effondre',
        city: 'YAOUNDE',
        status: 'FOUND',
        expiresAt: new Date(Date.now() + 60 * DAY_MS),
        foundAt: new Date(),
        foundShops: 2,
        foundPriceXaf: 5500,
      },
    });

    const res = await http().get('/v1/me/home').set('Cookie', aicha.cookie).expect(200);
    expect(res.headers['cache-control']).toBe('private, no-store');
    const home = res.body as Home;
    expect(home.greeting).toMatchObject({ firstName: 'Aïcha', place: { city: 'YAOUNDE', district: 'Bastos' } });
    expect(home.greeting.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(home.shelfCount).toBe(12);
    expect(home.tastes).toEqual(['ROMANS', 'USED']);
    // 4 picks, none on her shelf nor bought, each « % pour vous » honest (1 to 100).
    expect(home.picks).toHaveLength(4);
    for (const pick of home.picks) {
      expect([...kept, ville.book.slug]).not.toContain(pick.slug);
      expect(pick.matchPercent).toBeGreaterThan(0);
      expect(pick.matchPercent).toBeLessThanOrEqual(100);
    }
    expect(home.hasSignals).toBe(true);
    // « En route »: Ville cruelle · Page 237 · Livraison · Demain, never a carrier.
    expect(home.tiles.onItsWay).toMatchObject({ ref: onItsWay.ref, title: 'Ville cruelle', storeName: 'Page 237', mode: 'SELLER_DELIVERY', delay: 'NEXT_DAY' });
    expect(JSON.stringify(home.tiles.onItsWay)).not.toMatch(/SELLER_PARTNER|carrier/i);
    expect(home.tiles.foundRequest).toEqual({ title: 'Le Monde s’effondre', shops: 2, priceXaf: 5500, bookSlug: null });
    expect(home.tiles.shelf).toMatchObject({ count: 12, drops: 0, dropTitle: null });
    expect(home.tiles.city).toMatchObject({ city: 'YAOUNDE', openShopName: 'Page 237' });
    expect(home.tiles.city!.shops).toBeGreaterThanOrEqual(1);
    // « Parce que vous avez aimé … »: her latest book, and books like it she has not got.
    expect(home.similar?.because.slug).toBe(ville.book.slug);
    for (const book of home.similar!.books) expect([...kept, ville.book.slug]).not.toContain(book.slug);
    expect(home.shops).toEqual([expect.objectContaining({ name: 'Page 237', arrivals: expect.any(Number) })]);
    expect(home.shops[0]!.arrivals).toBeGreaterThanOrEqual(5);

    // A signed-out visitor: 401 here, and the public home, unchanged and shared.
    await http().get('/v1/me/home').expect(401);
    const pub = await http().get('/v1/home').expect(200);
    expect(pub.headers['cache-control']).toMatch(/^public/);
  });

  it('« En route » names the language ordered, « baisse à » the kept copy’s language now (story 15-15)', async () => {
    const reader = await world.reader('language');
    const { shop } = await world.sellerShop('language', 'Kiosque', 'YAOUNDE');
    const english = await copy(shop.id, 'Deep Work', { language: 'en' });
    await order(reader.id, shop.id, english.listing.id, 'Deep Work', 'ACCEPTED', 'en');
    await keep(reader.cookie, english.listing.id);
    await prisma.shelfItem.update({ where: { userId_listingId: { userId: reader.id, listingId: english.listing.id } }, data: { droppedFromXaf: 9000, priceDropSeenAt: null } });
    await prisma.book.update({ where: { id: english.book.id }, data: { language: 'de' } });
    const { tiles } = await homeOf(reader.cookie);
    expect(tiles.onItsWay).toMatchObject({ title: 'Deep Work', language: 'en' });
    expect(tiles.shelf).toMatchObject({ dropTitle: 'Deep Work', dropLanguage: 'de' });
  });

  it('stable within the week; tastes change picks at once', async () => {
    const reader = await world.reader('stable');
    const { shop } = await world.sellerShop('stable', 'Feuillets', 'DOUALA');
    // Six essays in stock since past weeks.
    const essays = [];
    for (let i = 0; i < 6; i++) essays.push(await copy(shop.id, `Essai ${i}`, { rayon: 'ESSAIS', createdAt: new Date(Date.now() - (10 + i) * DAY_MS) }));
    for (let i = 0; i < 3; i++) await copy(shop.id, `Manga ${i}`, { rayon: 'BD_MANGAS' });
    await tastes(reader.cookie, ['ESSAIS']).expect(200);
    const user = { id: reader.id, name: 'Aïcha stable' };
    // Today and the next day in one Douala week (Monday 0 … Sunday 6; on a Sunday, Saturday and Sunday).
    const now = new Date();
    const weekday = (new Date(now.getTime() + 3600_000).getUTCDay() + 6) % 7;
    const day = weekday === 6 ? new Date(now.getTime() - DAY_MS) : now;
    const next = new Date(day.getTime() + DAY_MS);
    const first = (await homes.home(user, day)).picks.map((p) => p.slug);
    expect(first).toHaveLength(4);
    // During the week (review 11-07 round 1, P1): a new essay, a new used copy of an essay not
    // picked, and a book opened change nothing until next Monday.
    await copy(shop.id, 'Essai tout neuf', { rayon: 'ESSAIS', condition: 'GOOD' });
    const unpicked = essays.find((essay) => !first.includes(essay.book.slug))!; // 6 essays, 4 picks
    await prisma.listing.create({
      data: { bookId: unpicked.book.id, editionId: unpicked.book.editionId, storeId: shop.id, priceXaf: 4000, condition: 'GOOD', quantity: 1, status: 'PUBLISHED', publishedAt: new Date() },
    });
    const manga = await copy(shop.id, 'Manga ouvert', { rayon: 'BD_MANGAS' });
    await http().post('/v1/me/views').set('Cookie', reader.cookie).send({ bookSlug: manga.book.slug }).expect(204);
    expect((await homes.home(user, next)).picks.map((p) => p.slug)).toEqual(first);
    for (const slug of first) expect(await rayonOf(slug)).toBe('ESSAIS');

    // « Mettre à jour » with BD / mangas: the picks change at once.
    await tastes(reader.cookie, ['BD_MANGAS']).expect(200);
    const after = (await homeOf(reader.cookie)).picks.map((p) => p.slug);
    expect(after.length).toBeGreaterThan(0);
    for (const slug of after) expect(await rayonOf(slug)).toBe('BD_MANGAS');
  });

  it('copies back on sale and a pick partly sold never change the week’s picks (review 11-07 round 2, P1)', async () => {
    const reader = await world.reader('held');
    const { shop } = await world.sellerShop('held', 'Feuillets bis', 'DOUALA');
    const user = { id: reader.id, name: 'Aïcha held' };
    // Her signals: an essay by one author on her shelf, so that author's essays rank above any other
    // essay in stock (two signals met, against one).
    const author = `Auteur gardé ${randomUUID().slice(0, 6)}`;
    await keep(reader.cookie, (await copy(shop.id, 'Sur son étagère', { rayon: 'ESSAIS', author })).listing.id);
    // Four of that author's essays in stock since past weeks; the first has a second, more recent copy.
    const essays = [];
    for (let i = 0; i < 4; i++) essays.push(await copy(shop.id, `Essai gardé ${i}`, { rayon: 'ESSAIS', author, createdAt: new Date(Date.now() - (10 + i) * DAY_MS) }));
    const second = await prisma.listing.create({
      data: { bookId: essays[0]!.book.id, editionId: essays[0]!.book.editionId, storeId: shop.id, priceXaf: 4000, condition: 'NEW', quantity: 1, status: 'PUBLISHED', publishedAt: new Date(Date.now() - 2 * DAY_MS), createdAt: new Date(Date.now() - 2 * DAY_MS) },
    });
    // Four more essays whose copies, created yesterday (newer than every pick), are not on sale today:
    // a draft, a withdrawn copy, a copy at 0, a copy held by a checkout.
    const asleep = async (title: string, data: { status?: 'DRAFT' | 'WITHDRAWN'; quantity?: number; reservedQuantity?: number }) => {
      const { book, listing } = await copy(shop.id, title, { rayon: 'ESSAIS', author, createdAt: new Date(Date.now() - DAY_MS) });
      await prisma.listing.update({ where: { id: listing.id }, data: { ...data, ...(data.status === 'DRAFT' ? { publishedAt: null } : {}) } });
      return { book, listing };
    };
    const draft = await asleep('Brouillon ancien', { status: 'DRAFT' });
    const withdrawn = await asleep('Retiré ancien', { status: 'WITHDRAWN' });
    const empty = await asleep('À zéro', { quantity: 0 });
    const held = await asleep('Réservé', { reservedQuantity: 1 });
    // Today and the next day in one Douala week.
    const now = new Date();
    const weekday = (new Date(now.getTime() + 3600_000).getUTCDay() + 6) % 7;
    const day = weekday === 6 ? new Date(now.getTime() - DAY_MS) : now;
    const next = new Date(day.getTime() + DAY_MS);
    const first = (await homes.home(user, day)).picks.map((p) => p.slug);
    expect([...first].sort()).toEqual(essays.map((essay) => essay.book.slug).sort());

    // The next day: the draft published, the withdrawn copy published again, the copy at 0 restocked,
    // the checkout's hold expired, and the newer copy of a pick sold. All four come back ranked above
    // the picks, yet the week's list stands.
    await prisma.listing.update({ where: { id: draft.listing.id }, data: { status: 'PUBLISHED', publishedAt: new Date() } });
    await prisma.listing.update({ where: { id: withdrawn.listing.id }, data: { status: 'PUBLISHED' } });
    await prisma.listing.update({ where: { id: empty.listing.id }, data: { quantity: 1 } });
    await prisma.listing.update({ where: { id: held.listing.id }, data: { reservedQuantity: 0 } });
    await prisma.listing.update({ where: { id: second.id }, data: { quantity: 0 } });
    expect((await homes.home(user, next)).picks.map((p) => p.slug)).toEqual(first);

    // A pick sold out leaves its place, and only that place, to the day's best.
    const gone = essays.find((essay) => essay.book.slug === first[1])!;
    await prisma.listing.updateMany({ where: { bookId: gone.book.id }, data: { quantity: 0 } });
    const refilled = (await homes.home(user, next)).picks.map((p) => p.slug);
    expect(refilled.slice(0, 3)).toEqual([first[0], first[2], first[3]]);
    expect([draft, withdrawn, empty, held].map((row) => row.book.slug)).toContain(refilled[3]);
    // The list written back holds: the next read is the same.
    expect((await homes.home(user, next)).picks.map((p) => p.slug)).toEqual(refilled);
  });

  it('an older book meeting more signals is never cut for newer ones meeting fewer (review 11-07 round 3, P2)', async () => {
    const { shop } = await world.sellerShop('pool', 'Feuillets ter', 'DOUALA');
    const author = `Auteur du lot ${randomUUID().slice(0, 6)}`;
    // Two signals met (her author, in English), in stock for a month; three of her author's books in
    // French (one signal each), all newer.
    const old = await copy(shop.id, 'Old and English', { rayon: 'ESSAIS', author, language: 'en', createdAt: new Date(Date.now() - 30 * DAY_MS) });
    for (let i = 0; i < 3; i++) await copy(shop.id, `Récent ${i}`, { rayon: 'ESSAIS', author, createdAt: new Date(Date.now() - i * 60_000) });
    // The author key the rules read since story 15-14: the compared author, written any way.
    const [row] = await prisma.$queryRaw<{ authorKey: string }[]>`SELECT COALESCE("workAuthor", "searchAuthor") AS "authorKey" FROM "Book" WHERE "id" = ${old.book.id}::uuid`;
    const searchAuthor = row!.authorKey;
    const pool = { tasteRayons: [], rayons: [], authorKeys: [searchAuthor], english: true, used: false, excludedBookIds: [] };
    const picked = await pickCandidates(prisma, { ...pool, order: 'signals', limit: 2 });
    expect(picked[0]?.bookId).toBe(old.book.id);

    // « Parce que vous avez aimé … »: the anchor's author first, however old, before newer books of its rayon.
    const sameAuthor = await copy(shop.id, 'Same author, old', { rayon: 'BD_MANGAS', author, createdAt: new Date(Date.now() - 40 * DAY_MS) });
    for (let i = 0; i < 2; i++) await copy(shop.id, `Jeunesse récente ${i}`, { rayon: 'JEUNESSE' });
    const similar = await pickCandidates(prisma, {
      tasteRayons: [],
      rayons: ['JEUNESSE'],
      authorKeys: [searchAuthor],
      english: false,
      used: false,
      // Only the old book of her author left to choose, against two newer books of the rayon.
      excludedBookIds: (await prisma.book.findMany({ where: { author, id: { not: sameAuthor.book.id } }, select: { id: true } })).map((b) => b.id),
      order: 'author',
      limit: 1,
    });
    expect(similar.map((row) => row.bookId)).toEqual([sameAuthor.book.id]);
  });

  it('the week’s list is held only over what the home read (review 11-07 round 3, P3)', async () => {
    const reader = await world.reader('race');
    const { shop } = await world.sellerShop('race', 'Feuillets race', 'DOUALA');
    const { book } = await copy(shop.id, 'Roman de la course');
    await tastes(reader.cookie, ['ROMANS']).expect(200);
    const week = pickWeek(new Date());
    const pick = [{ bookId: book.id, matchPercent: 100 }];

    // A home read no row and the tastes ROMANS; « Mettre à jour » with ESSAIS comes in before it
    // writes: the list ranked on ROMANS is dropped.
    const before = await signals.heldPicks(prisma, reader.id, week);
    expect(before).toEqual({ picks: null, version: null });
    await tastes(reader.cookie, ['ESSAIS']).expect(200);
    expect(await signals.holdPicks(reader.id, week, pick, { version: before.version, tastes: ['ROMANS'] })).toBe(false);
    expect(await prisma.readerWeekPicks.count({ where: { userId: reader.id } })).toBe(0);

    // Read with the current tastes: written.
    expect(await signals.holdPicks(reader.id, week, pick, { version: null, tastes: ['ESSAIS'] })).toBe(true);
    const held = await signals.heldPicks(prisma, reader.id, week);
    expect(held.picks).toEqual(pick);

    // A home read that row, then the tastes are saved again (the row cleared): its write is dropped.
    await tastes(reader.cookie, ['ESSAIS', 'USED']).expect(200);
    expect(await signals.holdPicks(reader.id, week, pick, { version: held.version, tastes: ['ESSAIS'] })).toBe(false);
    expect(await prisma.readerWeekPicks.count({ where: { userId: reader.id } })).toBe(0);
  });

  it('a list ranked while a block failed is shown, never held for the week (review 11-07 round 3, P3)', async () => {
    const reader = await world.reader('degraded');
    const { shop } = await world.sellerShop('degraded', 'Feuillets bas', 'DOUALA');
    await keep(reader.cookie, (await copy(shop.id, 'Sur l’étagère', { rayon: 'ROMANS' })).listing.id);
    await copy(shop.id, 'Un roman en stock', { rayon: 'ROMANS' });
    await tastes(reader.cookie, ['ESSAIS']).expect(200);
    const user = { id: reader.id, name: 'Aïcha degraded' };
    // The tastes block stops (its fallback, no tastes): the shelf still gives picks, none is held.
    const spy = vi.spyOn(signals, 'tastes').mockRejectedValueOnce(new Error('canceling statement due to statement timeout'));
    try {
      expect((await homes.home(user)).picks.length).toBeGreaterThan(0);
    } finally {
      spy.mockRestore();
    }
    expect(await prisma.readerWeekPicks.count({ where: { userId: reader.id } })).toBe(0);
    // Every block answering: the list is held.
    await homes.home(user);
    expect(await prisma.readerWeekPicks.count({ where: { userId: reader.id } })).toBe(1);
  });

  it('without the reader’s own copies, no book is suggested that time (review 11-07 round 4, P3)', async () => {
    const reader = await world.reader('nocopies');
    const { shop } = await world.sellerShop('nocopies', 'Feuillets sans', 'DOUALA');
    const kept = await copy(shop.id, 'Gardé en stock', { rayon: 'ROMANS' });
    await keep(reader.cookie, kept.listing.id);
    await copy(shop.id, 'Un autre roman', { rayon: 'ROMANS' });
    await tastes(reader.cookie, ['ROMANS']).expect(200);
    const user = { id: reader.id, name: 'Aïcha nocopies' };
    // The shelf block stops: the kept book cannot be excluded, so neither picks nor similar books.
    const spy = vi.spyOn(shelf, 'keptCopies').mockRejectedValueOnce(new Error('canceling statement due to statement timeout'));
    try {
      const home = await homes.home(user);
      expect(home.picks).toEqual([]);
      expect(home.similar).toBeNull();
    } finally {
      spy.mockRestore();
    }
    expect(await prisma.readerWeekPicks.count({ where: { userId: reader.id } })).toBe(0);
    // Every block answering: picks again, never the kept book.
    const home = await homes.home(user);
    expect(home.picks.length).toBeGreaterThan(0);
    expect(home.picks.map((pick) => pick.slug)).not.toContain(kept.book.slug);
  });

  describe('a book once (story 15-14)', () => {
    const pairs = pairWorld(`${PREFIX}pair-`, () => prisma);
    // Orders first: they hold the pair's shops.
    afterEach(async () => {
      const where = { store: { slug: { startsWith: `${PREFIX}pair-` } } };
      await prisma.orderStatusHistory.deleteMany({ where: { order: where } });
      await prisma.orderItem.deleteMany({ where: { order: where } });
      await prisma.order.deleteMany({ where });
      await pairs.cleanUp();
    });

    type Card = { slug: string; title: string; photoUrl: string | null; languages: string[]; titleLanguage: string | null; shopsCount: number; matchPercent: number };
    type Answer = { picks: Card[]; similar: { because: { slug: string; title: string }; books: Card[] } | null };
    const at = async (cookie: string, lang?: string) => (await http().get('/v1/me/home').query(lang ? { lang } : {}).set('Cookie', cookie).expect(200)).body as Answer;
    const slugsOf = (answer: Answer) => [...answer.picks, ...(answer.similar?.books ?? [])].map((c) => c.slug);
    /** Newer than every other copy of the file and the seed, so the pair ranks first among equals. */
    const soon = () => new Date(Date.now() + 3_600_000);

    it('criterion 5: a reader who kept « Houseboy » is never suggested « Une vie de boy », in either language; « Parce que » keeps the kept title', async () => {
      const pair = await pairs.pair({ createdAt: soon() });
      const reader = await world.reader('kept-english');
      const other = await pairs.printing(`Autre ${pair.tag}`, pair.author, 'fr', { cover: false });
      await pairs.copy(other, pair.shops.one.id, 3000);
      await keep(reader.cookie, pair.copies.english.id);
      await tastes(reader.cookie, ['ENGLISH', 'ROMANS']).expect(200);
      for (const lang of ['fr', 'en']) {
        const answer = await at(reader.cookie, lang);
        expect(answer.similar!.because).toEqual({ slug: pair.en.slug, title: pair.en.title });
        expect(slugsOf(answer)).toContain(other.slug);
        expect(slugsOf(answer)).not.toContain(pair.fr.slug);
        expect(slugsOf(answer)).not.toContain(pair.en.slug);
      }
    });

    it('criterion 5: the same for a bought copy; an author written « Oyono, Ferdinand » meets « Ferdinand Oyono »', async () => {
      const pair = await pairs.pair({ createdAt: soon() });
      const reader = await world.reader('bought-english');
      await order(reader.id, pair.shops.three.id, pair.copies.english.id, pair.en.title, 'PAID', 'en');
      const tag = pair.tag;
      const bought = await pairs.printing(`Le vieux nègre ${tag}`, `Oyono${tag}, Ferdinand`, 'fr', { rayon: 'ESSAIS', cover: false });
      const sold = await pairs.copy(bought, pair.shops.one.id, 3000, { createdAt: soon() });
      const same = await pairs.printing(`Chemin d’Europe ${tag}`, `Ferdinand Oyono${tag}`, 'fr', { rayon: 'BD_MANGAS', cover: false });
      await pairs.copy(same, pair.shops.one.id, 3000);
      await order(reader.id, pair.shops.one.id, sold.id, bought.title, 'PAID', 'fr');
      const answer = await at(reader.cookie);
      expect(slugsOf(answer)).toContain(same.slug);
      expect(slugsOf(answer)).not.toContain(pair.fr.slug);
      expect(slugsOf(answer)).not.toContain(pair.en.slug);
    });

    it('criteria 5, 7, 8 and 11: « En anglais » takes the pair only with an English copy in stock; a held pick stays when it sells out', async () => {
      const pair = await pairs.pair({ createdAt: soon() });
      await prisma.listing.update({ where: { id: pair.copies.english.id }, data: { quantity: 0 } });
      const without = await world.reader('english-none');
      await tastes(without.cookie, ['ENGLISH']).expect(200);
      expect(slugsOf(await at(without.cookie))).not.toContain(pair.fr.slug);
      await prisma.listing.update({ where: { id: pair.copies.english.id }, data: { quantity: 1 } });
      const reader = await world.reader('english');
      await tastes(reader.cookie, ['ENGLISH']).expect(200);
      expect((await at(reader.cookie)).picks[0]).toMatchObject({ slug: pair.fr.slug, shopsCount: 3, languages: ['fr', 'en'], titleLanguage: 'fr', photoUrl: pair.fr.cover });
      expect((await at(reader.cookie, 'en')).picks[0]).toMatchObject({ slug: pair.en.slug, languages: ['en', 'fr'], titleLanguage: 'en', photoUrl: pair.en.cover });
      await prisma.listing.update({ where: { id: pair.copies.english.id }, data: { quantity: 0 } });
      expect((await at(reader.cookie)).picks[0]).toMatchObject({ slug: pair.fr.slug, shopsCount: 2, languages: ['fr'] });
      await http().get('/v1/me/home').query({ lang: 'de' }).set('Cookie', reader.cookie).expect(400);
    });

    it('criteria 6 and 12: both titles held, then joined: the first keeps its place, the other’s place is filled; separated, the held title stays', async () => {
      const pair = await pairs.pair({ linked: false, createdAt: soon() });
      const admin = await world.reader('join-admin');
      const reader = await world.reader('held-both');
      await tastes(reader.cookie, ['ROMANS']).expect(200);
      // Both titles are in the week's list, and books enough to fill a place.
      for (let i = 0; i < 4; i++) await pairs.copy(await pairs.printing(`Roman ${pair.tag} ${i}`, `Auteur ${pair.tag} ${i}`, 'fr', { cover: false }), pair.shops.one.id, 3000);
      const titles = [pair.fr.slug, pair.en.slug];
      const first = (await at(reader.cookie)).picks;
      expect(first.filter((c) => titles.includes(c.slug))).toHaveLength(2);
      const held = first.find((c) => titles.includes(c.slug))!;
      const aliasId = await pairs.join(pair.fr, pair.en);
      const joined = (await at(reader.cookie)).picks;
      expect(joined).toHaveLength(4);
      const place = first.findIndex((c) => c.slug === held.slug);
      expect(joined[place]).toMatchObject({ slug: pair.fr.slug, matchPercent: held.matchPercent });
      expect(joined.filter((c) => titles.includes(c.slug))).toHaveLength(1);
      expect(new Set(joined.map((c) => c.slug)).size).toBe(4);
      await pairs.separate(aliasId, admin.id);
      const separated = (await at(reader.cookie)).picks;
      expect(separated[place]).toMatchObject({ slug: held.slug, matchPercent: held.matchPercent });
    });

    it('criterion 6: with only one title held, a join or a separation writes nothing to the held row', async () => {
      const pair = await pairs.pair({ linked: false, createdAt: soon() });
      // The French one out of stock at first: only « Houseboy » enters the list.
      await prisma.listing.updateMany({ where: { bookId: pair.fr.id }, data: { quantity: 0 } });
      const admin = await world.reader('one-admin');
      const reader = await world.reader('held-one');
      await tastes(reader.cookie, ['ROMANS']).expect(200);
      expect((await at(reader.cookie)).picks.map((c) => c.slug)).toContain(pair.en.slug);
      await prisma.listing.updateMany({ where: { bookId: pair.fr.id }, data: { quantity: 1 } });
      const row = () => prisma.readerWeekPicks.findUniqueOrThrow({ where: { userId: reader.id } });
      const held = await row();
      const aliasId = await pairs.join(pair.fr, pair.en);
      const joined = (await at(reader.cookie)).picks.map((c) => c.slug);
      expect(joined).toContain(pair.fr.slug);
      expect(joined).not.toContain(pair.en.slug);
      expect(await row()).toEqual(held);
      await pairs.separate(aliasId, admin.id);
      expect((await at(reader.cookie)).picks.map((c) => c.slug)).toContain(pair.en.slug);
      expect(await row()).toEqual(held);
    });
  });

  it('tiles without data are absent', async () => {
    const reader = await world.reader('empty');
    const home = await homeOf(reader.cookie);
    expect(home.tiles).toEqual({ onItsWay: null, foundRequest: null, shelf: null, city: null });
    expect(home).toMatchObject({ picks: [], hasSignals: false, similar: null, shops: [], shelfCount: 0, tastes: [] });
    expect(home.greeting.place).toBeNull();
    // A cancelled order is not « En route »; a request's city stands in for the place.
    const { shop } = await world.sellerShop('empty', 'Page 237 bis', 'DOUALA');
    const { listing } = await copy(shop.id, 'Annulé');
    await order(reader.id, shop.id, listing.id, 'Annulé', 'CANCELLED');
    await prisma.bookRequest.create({ data: { userId: reader.id, title: 'Petit Pays', city: 'DOUALA', expiresAt: new Date(Date.now() + 60 * DAY_MS) } });
    const later = await homeOf(reader.cookie);
    expect(later.tiles.onItsWay).toBeNull();
    expect(later.tiles.foundRequest).toBeNull();
    expect(later.greeting.place).toEqual({ city: 'DOUALA', district: null });
  });

  it('own data, 401, private cache', async () => {
    const a = await world.reader('own-a');
    const b = await world.reader('own-b');
    const { shop } = await world.sellerShop('own', 'Page 237 ter', 'YAOUNDE');
    const { listing } = await copy(shop.id, 'La commande de A');
    await order(a.id, shop.id, listing.id, 'La commande de A', 'PAID');
    await tastes(a.cookie, ['JEUNESSE']).expect(200);
    await tastes(b.cookie, ['ESSAIS']).expect(200);

    // B reads and writes only B's: never A's order nor A's tastes; A's tastes are untouched.
    const homeB = await homeOf(b.cookie);
    expect(homeB.tiles.onItsWay).toBeNull();
    expect(homeB.tastes).toEqual(['ESSAIS']);
    expect((await homeOf(a.cookie)).tastes).toEqual(['JEUNESSE']);
    expect((await homeOf(a.cookie)).tiles.onItsWay?.title).toBe('La commande de A');
    // A user id in the body is refused, never read.
    await http().put('/v1/me/tastes').set('Cookie', b.cookie).send({ tastes: ['ROMANS'], userId: a.id }).expect(400);
    await tastes(b.cookie, ['NOPE']).expect(400);
    await tastes(b.cookie, ['ROMANS', 'ROMANS']).expect(400);
    expect((await homeOf(a.cookie)).tastes).toEqual(['JEUNESSE']);

    // No session: 401 everywhere.
    await http().get('/v1/me/home').expect(401);
    await http().put('/v1/me/tastes').send({ tastes: [] }).expect(401);
    await http().post('/v1/me/views').send({ bookSlug: 'x' }).expect(401);

    // Never cached publicly.
    const put = await tastes(b.cookie, []).expect(200);
    expect(put.headers['cache-control']).toBe('private, no-store');
    expect((await http().get('/v1/me/home').set('Cookie', b.cookie).expect(200)).headers['cache-control']).toBe('private, no-store');
  });

  it('views recorded once a day, purged at 90 days, private', async () => {
    const aicha = await world.reader('views-a');
    const b = await world.reader('views-b');
    const { shop } = await world.sellerShop('views', 'Les Bouquins', 'YAOUNDE');
    const author = `Chimamanda ${randomUUID().slice(0, 6)}`;
    const americanah = await copy(shop.id, 'Americanah', { author });
    const hibiscus = await copy(shop.id, 'Purple Hibiscus', { author });

    // Aïcha opens Americanah twice today: one row. A signed-out visitor: 401, nothing written.
    await http().post('/v1/me/views').set('Cookie', aicha.cookie).send({ bookSlug: americanah.book.slug }).expect(204);
    await http().post('/v1/me/views').set('Cookie', aicha.cookie).send({ bookSlug: americanah.book.slug }).expect(204);
    await http().post('/v1/me/views').send({ bookSlug: americanah.book.slug }).expect(401);
    expect(await prisma.productView.count({ where: { bookId: americanah.book.id } })).toBe(1);
    expect(await prisma.productView.count({ where: { userId: aicha.id } })).toBe(1);
    await http().post('/v1/me/views').set('Cookie', aicha.cookie).send({ bookSlug: `${PREFIX}unknown` }).expect(404);

    // Her view is a signal for her alone: Purple Hibiscus (same author) is among her picks; B has none.
    const mine = await homeOf(aicha.cookie);
    expect(mine.hasSignals).toBe(true);
    expect(mine.picks.map((p) => p.slug)).toContain(hibiscus.book.slug);
    const theirs = await homeOf(b.cookie);
    expect(theirs).toMatchObject({ hasSignals: false, picks: [] });

    // A 91-day-old view is purged by the daily job; today's stays.
    await prisma.productView.create({ data: { userId: aicha.id, bookId: hibiscus.book.id, day: '2026-01-01', viewedAt: new Date(Date.now() - 91 * DAY_MS) } });
    expect(await signals.purge()).toBeGreaterThanOrEqual(1);
    expect(await prisma.productView.findMany({ where: { userId: aicha.id }, select: { bookId: true } })).toEqual([{ bookId: americanah.book.id }]);
    expect(app.get(SchedulerRegistry).getCronJob(PRODUCT_VIEW_PURGE_JOB)).toBeDefined();
  });

  it('a deleted account’s tastes, views and held picks go with it', async () => {
    const reader = await world.reader('gone');
    const { shop } = await world.sellerShop('gone', 'Page 237 quater', 'YAOUNDE');
    const { book } = await copy(shop.id, 'Le livre ouvert');
    await tastes(reader.cookie, ['ROMANS']).expect(200);
    await http().post('/v1/me/views').set('Cookie', reader.cookie).send({ bookSlug: book.slug }).expect(204);
    expect((await homeOf(reader.cookie)).picks.map((p) => p.slug)).toContain(book.slug);
    expect(await prisma.readerWeekPicks.count({ where: { userId: reader.id } })).toBe(1);
    await http().delete('/v1/me').set('Cookie', reader.cookie).send({ confirmation: 'SUPPRIMER', current: READER_PASS }).expect(204);
    expect(await prisma.readerTaste.count({ where: { userId: reader.id } })).toBe(0);
    expect(await prisma.productView.count({ where: { userId: reader.id } })).toBe(0);
    expect(await prisma.readerWeekPicks.count({ where: { userId: reader.id } })).toBe(0);
    await http().get('/v1/me/home').set('Cookie', reader.cookie).expect(401);
  });

  it('a block that fails is left out, the page still renders', async () => {
    const reader = await world.reader('slow');
    await tastes(reader.cookie, ['ROMANS']).expect(200);
    const saved = homes.statementTimeoutMs;
    homes.statementTimeoutMs = 1; // every statement stopped at once
    try {
      const home = await homes.home({ id: reader.id, name: 'Aïcha slow' });
      expect(home.greeting.firstName).toBe('Aïcha');
      expect(home.picks).toEqual([]);
      expect(home.tiles).toEqual({ onItsWay: null, foundRequest: null, shelf: null, city: null });
    } finally {
      homes.statementTimeoutMs = saved;
    }
  });
});
