import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { readSearchQuery } from '../src/catalog/search-query.js';
import { SearchService } from '../src/catalog/search.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

/** Everything this file creates starts with this prefix and is deleted by it. */
const PREFIX = 'e2e-search-';

type Item = {
  listingId: string;
  book: { slug: string; title: string; author: string };
  store: { slug: string; name: string; district: string };
  condition: string;
  priceXaf: number;
};
type Results = { query: string; page: number; pageSize: number; total: number; books: number; shops: number; items: Item[] };

describe('GET /v1/search', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const search = async (q: string, page?: number) => {
    const res = await request(app.getHttpServer())
      .get('/v1/search')
      .query(page === undefined ? { q } : { q, page })
      .expect(200);
    return res.body as Results;
  };

  async function cleanUp(): Promise<void> {
    await prisma.listing.deleteMany({ where: { book: { slug: { startsWith: PREFIX } } } });
    await prisma.listing.deleteMany({ where: { store: { slug: { startsWith: PREFIX } } } });
    await prisma.book.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.store.deleteMany({ where: { slug: { startsWith: PREFIX } } });
  }

  async function store(name: string, district = 'Bastos') {
    return prisma.store.create({ data: { slug: `${PREFIX}${name.toLowerCase().replace(/\W+/g, '-')}`, name, district } });
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    await cleanUp();
  });

  afterAll(async () => {
    await cleanUp();
    await app.close();
  });

  it('accents and case are ignored', async () => {
    const lower = await search('negre');
    expect(lower.items.map((i) => i.book.title)).toContain('Le Vieux Nègre et la médaille');

    const upper = await search('AMAL');
    expect(upper.items.map((i) => i.book.author)).toContain('Djaïli Amadou Amal');

    // Every item is a copy in stock: the seed has sold-out copies of these authors too.
    const ids = [...lower.items, ...upper.items].map((i) => i.listingId);
    const listings = await prisma.listing.findMany({ where: { id: { in: ids } }, select: { quantity: true } });
    expect(listings).toHaveLength(new Set(ids).size);
    expect(listings.every((l) => l.quantity > 0)).toBe(true);
  });

  it('a sold-out copy is not returned', async () => {
    const shop = await store('Épuisée');
    const book = await prisma.book.create({
      data: { slug: `${PREFIX}sold-out`, title: 'Le Grenier Vide Des Collines', author: 'Personne Testée' },
    });
    await prisma.listing.create({ data: { bookId: book.id, storeId: shop.id, priceXaf: 4000, condition: 'GOOD', quantity: 0 } });

    const res = await search('Le Grenier Vide Des Collines');
    expect(res.items.map((i) => i.book.slug)).not.toContain(book.slug);
    expect(res.total).toBe(0);
  });

  it('two shops give two items', async () => {
    const a = await store('Rayon Nord', 'Essos');
    const b = await store('Rayon Sud', 'Akwa');
    const book = await prisma.book.create({
      data: { slug: `${PREFIX}two-shops`, title: 'La Pirogue Des Deux Rives', author: 'Auteur Témoin' },
    });
    await prisma.listing.create({ data: { bookId: book.id, storeId: a.id, priceXaf: 5000, condition: 'NEW', quantity: 2 } });
    await prisma.listing.create({ data: { bookId: book.id, storeId: b.id, priceXaf: 3500, condition: 'GOOD', quantity: 1 } });
    // Same shop, another condition: a third copy, its own item (one item per listing).
    await prisma.listing.create({ data: { bookId: book.id, storeId: a.id, priceXaf: 2500, condition: 'FAIR', quantity: 1 } });

    const res = await search('La Pirogue Des Deux Rives');
    const mine = res.items.filter((i) => i.book.slug === book.slug);
    expect(mine).toHaveLength(3);
    expect(mine.map((i) => [i.store.name, i.priceXaf, i.condition])).toEqual([
      ['Rayon Nord', 2500, 'FAIR'],
      ['Rayon Sud', 3500, 'GOOD'],
      ['Rayon Nord', 5000, 'NEW'],
    ]);
    expect(res.total).toBe(3);
    expect(res.books).toBe(1);
    expect(res.shops).toBe(2);
    expect(mine[0]?.store).toEqual({ slug: a.slug, name: 'Rayon Nord', district: 'Essos' });
  });

  it('one typo and ISBN with or without hyphens', async () => {
    const typo = await search('oyonno');
    const authors = new Set(typo.items.map((i) => i.book.author));
    expect(authors).toContain('Ferdinand Oyono');
    expect(typo.items.map((i) => i.book.title)).toEqual(expect.arrayContaining(['Une vie de boy', 'Le Vieux Nègre et la médaille']));

    const hyphens = await search('978-2-490155-00-0');
    const digits = await search('9782490155000');
    const spaces = await search('978 2 490155 00 0');
    expect(hyphens.items.length).toBeGreaterThan(0);
    expect(new Set(hyphens.items.map((i) => i.book.slug))).toEqual(new Set(['le-vieux-negre-et-la-medaille']));
    expect(digits.items.map((i) => i.listingId)).toEqual(hyphens.items.map((i) => i.listingId));
    expect(spaces.items.map((i) => i.listingId)).toEqual(hyphens.items.map((i) => i.listingId));
  });

  it('one edit in a word of 5+ letters is tolerated: wrong, extra, missing or swapped letter', async () => {
    const authors = async (q: string) => new Set((await search(q)).items.map((i) => i.book.author));
    // A wrong letter, the commonest typo on a phone keyboard.
    expect(await authors('oyxno')).toContain('Ferdinand Oyono');
    expect(await authors('beyela')).toContain('Calixthe Beyala');
    // A letter too many, a letter missing, two neighbours swapped.
    expect(await authors('beyalla')).toContain('Calixthe Beyala');
    const titles = new Set((await search('medalle')).items.map((i) => i.book.title));
    expect(titles).toContain('Le Vieux Nègre et la médaille');
    expect(await authors('oyoon')).toContain('Ferdinand Oyono');
    // Two edits is too far: nothing comes back.
    expect((await search('oyxnp')).total).toBe(0);
    expect((await search('bexyla')).total).toBe(0);
  });

  it('a one-letter typo is not tolerated in a short word', async () => {
    // « boi » is 3 letters: no fuzzy match, so « boy » is not found by it.
    const res = await search('boi');
    expect(res.items.map((i) => i.book.title)).not.toContain('Une vie de boy');
  });

  it('a 1-2 character query matches word starts only', async () => {
    const res = await search('ma');
    const texts = res.items.map((i) => `${i.book.title} ${i.book.author}`.toLowerCase());
    expect(res.items.length).toBeGreaterThan(0);
    // « ma » starts a word of each item (Mariama, Mamadou, Madeleine…), never only inside one (« Amal »).
    for (const text of texts) {
      expect(text.normalize('NFD').replace(/\p{Diacritic}/gu, '')).toMatch(/(^|[\s'’-])ma/);
    }
    // After an apostrophe or a hyphen a word starts too: « at » finds « l’Atlantique ».
    expect((await search('at')).items.map((i) => i.book.title)).toContain('Le Ventre de l’Atlantique');
  });

  it('empty, blank or 101-character query is refused', async () => {
    for (const q of ['', '   ', 'a'.repeat(101)]) {
      const res = await request(app.getHttpServer()).get('/v1/search').query({ q }).expect(400);
      expect(res.body.error).toMatchObject({ code: 'INVALID_QUERY', message: expect.stringMatching(/recherche/i) });
    }
    const missing = await request(app.getHttpServer()).get('/v1/search').expect(400);
    expect(missing.body.error.code).toBe('INVALID_QUERY');
    // A query of exactly 100 characters is accepted.
    await request(app.getHttpServer()).get('/v1/search').query({ q: 'a'.repeat(100) }).expect(200);
  });

  it('unknown fields and bad pages are refused', async () => {
    const unknown = await request(app.getHttpServer()).get('/v1/search').query({ q: 'oyono', sort: 'price' }).expect(400);
    expect(unknown.body.error.code).toBe('VALIDATION_FAILED');
    for (const page of ['0', '-1', 'deux', '1.5']) {
      const res = await request(app.getHttpServer()).get('/v1/search').query({ q: 'oyono', page }).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
  });

  it('SQL and LIKE characters are matched literally', async () => {
    const shop = await store('Littérale');
    const book = await prisma.book.create({
      data: { slug: `${PREFIX}literal`, title: 'Cent_pour%cent l’Hôtel', author: 'O\'Brien \\ Test' },
    });
    await prisma.listing.create({ data: { bookId: book.id, storeId: shop.id, priceXaf: 1000, condition: 'NEW', quantity: 1 } });

    const found = async (q: string) => (await search(q)).items.map((i) => i.book.slug);
    expect(await found('cent_pour%cent')).toContain(book.slug);
    // Short words (no fuzzy match) show `%` and `_` are not wildcards: « r%c » and « nt_p » are in
    // the title, « r_c » and « c%t » are not (as wildcards they would match « r%c » and « cent »).
    expect(await found('r%c')).toContain(book.slug);
    expect(await found('nt_p')).toContain(book.slug);
    expect(await found('r_c')).not.toContain(book.slug);
    expect(await found('c%t')).not.toContain(book.slug);
    // Quotes and backslashes reach the database as values, not SQL.
    expect((await search("o'brien")).items.map((i) => i.book.slug)).toContain(book.slug);
    expect((await search("l'hotel")).items.map((i) => i.book.slug)).toContain(book.slug);
    await search("'; DROP TABLE \"Book\"; --");
    await search('\\');
    // Full-width ％ and ＿ become % and _ once accents go: they must stay literal, not match everything.
    expect((await search('％')).total).toBe(0);
    expect((await search('＿＿')).total).toBe(0);
    expect(await prisma.book.count({ where: { slug: book.slug } })).toBe(1);
  });

  it('ranks the exact title first, ties by price then id, and pages by 24', async () => {
    const exact = await search('Une vie de boy');
    expect(exact.items[0]?.book.title).toBe('Une vie de boy');
    const exactTitle = exact.items.filter((i) => i.book.title === 'Une vie de boy');
    const prices = exactTitle.map((i) => i.priceXaf);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
    // The exact title's copies come before any other title.
    const firstOther = exact.items.findIndex((i) => i.book.title !== 'Une vie de boy');
    if (firstOther !== -1) expect(firstOther).toBe(exactTitle.length);

    const shop = await store('Pagination');
    const book = await prisma.book.create({ data: { slug: `${PREFIX}paged`, title: 'Zébulon Paginé', author: 'Auteur Pages' } });
    await prisma.listing.createMany({
      data: Array.from({ length: 30 }, (_, i) => ({ bookId: book.id, storeId: shop.id, priceXaf: 1000 + (i % 3) * 100, condition: 'GOOD' as const, quantity: 1 })),
    });
    const first = await search('zebulon pagine');
    const second = await search('zebulon pagine', 2);
    const beyond = await search('zebulon pagine', 3);
    expect(first).toMatchObject({ page: 1, pageSize: 24, total: 30, books: 1, shops: 1 });
    expect(first.items).toHaveLength(24);
    expect(second.items).toHaveLength(6);
    expect(beyond).toMatchObject({ page: 3, total: 30, items: [] });
    const all = [...first.items, ...second.items];
    expect(new Set(all.map((i) => i.listingId)).size).toBe(30);
    // Stable order: price, then listing id.
    const keys = all.map((i) => `${i.priceXaf}|${i.listingId}`);
    expect(keys).toEqual([...keys].sort());
    expect((await search('zebulon pagine')).items.map((i) => i.listingId)).toEqual(first.items.map((i) => i.listingId));
  });

  it('p95 under 100 ms on 1 000 copies', async () => {
    const shops = await Promise.all(['Perf Un', 'Perf Deux', 'Perf Trois', 'Perf Quatre'].map((n) => store(n)));
    const words = ['Soleil', 'Fleuve', 'Colline', 'Marché', 'Pirogue', 'Tambour', 'Savane', 'Lagune', 'Baobab', 'Harmattan'];
    await prisma.book.createMany({
      data: Array.from({ length: 250 }, (_, i) => ({
        slug: `${PREFIX}perf-${i}`,
        title: `${words[i % 10]} ${words[(i * 7) % 10]} numéro ${i}`,
        author: `Écrivain ${words[(i * 3) % 10]}`,
      })),
    });
    const books = await prisma.book.findMany({ where: { slug: { startsWith: `${PREFIX}perf-` } }, select: { id: true } });
    await prisma.listing.createMany({
      data: books.flatMap((b, i) =>
        shops.map((s, j) => ({ bookId: b.id, storeId: s.id, priceXaf: 1000 + ((i + j) % 40) * 100, condition: 'GOOD' as const, quantity: 1 + ((i + j) % 3) })),
      ),
    });
    expect(await prisma.listing.count({ where: { book: { slug: { startsWith: `${PREFIX}perf-` } } } })).toBe(1000);

    const queries = ['soleil', 'pirogue fleuve', 'harmatan', 'ecrivain baobab', 'savane', 'oyono', 'lagune colline', 'tambour', 'marche', 'numero 12'];
    // Timed at the search service (both its SQL round trips), not through HTTP: Nest and
    // supertest add load-dependent overhead that says nothing about the search itself.
    const service = app.get(SearchService);
    const run = (q: string) => service.search(readSearchQuery(q)!, 1);
    await run('soleil'); // warm-up: the first query compiles the plan
    const timings: number[] = [];
    for (let i = 0; i < 20; i++) {
      const started = performance.now();
      const results = await run(queries[i % queries.length]!);
      timings.push(performance.now() - started);
      if (i === 0) expect(results.total).toBeGreaterThan(0);
    }
    timings.sort((a, b) => a - b);
    const p95 = timings[Math.ceil(0.95 * timings.length) - 1]!;
    expect(p95, `search p95 over 20 runs on 1 000 copies: ${p95.toFixed(1)} ms`).toBeLessThan(100);
  });

  it('the search index survives a restricted search_path (pg_restore, PG17+ maintenance)', async () => {
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SET LOCAL search_path = pg_catalog, pg_temp`;
        await tx.$executeRaw`REINDEX INDEX public."Book_search_text_idx"`;
        await tx.$executeRaw`SELECT public.binah_book_search_text('Titre', 'Auteur', '978-2')`;
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
  });
});
