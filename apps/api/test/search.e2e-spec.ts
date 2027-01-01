import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { buildOpenApiDocument } from '../src/openapi/document.js';
import type { SearchFilters, SearchSort } from '../src/catalog/search-filters.js';
import { decodeCursor, readSearchQuery } from '../src/catalog/search-query.js';
import { SearchService, wordMatches, wordMatchesFew } from '../src/catalog/search.service.js';
import { SellerEditionsService } from '../src/catalog/seller-editions.service.js';
import { Prisma } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import type { City } from '../src/generated/prisma/enums.js';
import { createWork } from './fixtures/works.js';
import { pairWorld } from './fixtures/pair.js';
import { BooksService } from '../src/catalog/books.service.js';
import { DiscoverService } from '../src/catalog/discover.service.js';
import { HomeService } from '../src/catalog/home.service.js';
import { bookCardsOf, pickCandidates } from '../src/catalog/reader-home-read.js';
import { SitemapBooksService } from '../src/catalog/sitemap-books.service.js';

const NO_FILTERS: SearchFilters = { rayon: null, conditions: [], priceMin: null, priceMax: null, language: null, city: null, store: null };

/** Everything this file creates starts with this prefix and is deleted by it. */
const PREFIX = 'e2e-search-';

/** One book (story 04-10: one card per book), counted over the copies the search kept. */
type Item = {
  slug: string;
  title: string;
  author: string;
  photoUrl: string | null;
  shopsCount: number;
  minPriceXaf: number;
  languages: string[];
  matchedAlias: { title: string; language: string } | null;
};
type Count = { value: string; count: number };
type Facets = {
  rayons: Count[];
  conditions: Count[];
  languages: Count[];
  cities: Count[];
  stores: Array<{ slug: string; name: string; count: number }>;
  storesTotal: number;
  price: { min: number; max: number } | null;
};
type Results = {
  query: string | null;
  page: number;
  pageSize: number;
  total: number;
  shops: number;
  next: string | null;
  items: Item[];
  facets: Facets | null;
};

describe('GET /v1/search', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const search = async (q: string, page?: number | { after: string }) => {
    const res = await request(app.getHttpServer())
      .get('/v1/search')
      .query(page === undefined ? { q } : typeof page === 'number' ? { q, page } : { q, after: page.after })
      .expect(200);
    return res.body as Results;
  };

  async function cleanUp(): Promise<void> {
    await prisma.listing.deleteMany({ where: { book: { slug: { startsWith: PREFIX } } } });
    await prisma.listing.deleteMany({ where: { store: { slug: { startsWith: PREFIX } } } });
    await prisma.book.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.store.deleteMany({ where: { slug: { startsWith: PREFIX } } });
  }

  async function store(name: string, district = 'Bastos', city: City = 'YAOUNDE') {
    return prisma.store.create({ data: { slug: `${PREFIX}${name.toLowerCase().replace(/\W+/g, '-')}`, name, district, city } });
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
    expect(lower.items.map((i) => i.title)).toContain('Le Vieux Nègre et la médaille');

    const upper = await search('AMAL');
    expect(upper.items.map((i) => i.author)).toContain('Djaïli Amadou Amal');

    // Every item is a book with a copy in stock: the seed has sold-out copies of these authors too.
    const slugs = [...lower.items, ...upper.items].map((i) => i.slug);
    const inStock = await prisma.book.findMany({ where: { slug: { in: slugs }, listings: { some: { quantity: { gt: 0 } } } }, select: { slug: true } });
    expect(inStock).toHaveLength(new Set(slugs).size);
    expect([...lower.items, ...upper.items].every((i) => i.shopsCount > 0)).toBe(true);
  });

  it('a sold-out copy is not returned', async () => {
    const shop = await store('Épuisée');
    const book = await createWork(prisma, { slug: `${PREFIX}sold-out`, title: 'Le Grenier Vide Des Collines', author: 'Personne Testée' });
    await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: shop.id, priceXaf: 4000, condition: 'GOOD', quantity: 0 } });

    const res = await search('Le Grenier Vide Des Collines');
    expect(res.items.map((i) => i.slug)).not.toContain(book.slug);
    expect(res.total).toBe(0);
  });

  it('one item per book with its shops and lowest price (story 04-10)', async () => {
    const a = await store('Rayon Nord', 'Essos');
    const b = await store('Rayon Sud', 'Akwa');
    const book = await createWork(prisma, { slug: `${PREFIX}two-shops`, title: 'La Pirogue Des Deux Rives', author: 'Auteur Témoin' });
    await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: a.id, priceXaf: 5000, condition: 'NEW', quantity: 2 } });
    await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: b.id, priceXaf: 3500, condition: 'GOOD', quantity: 1 } });
    // Same shop, another condition: a third copy, still the same book and shop.
    await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: a.id, priceXaf: 2500, condition: 'ACCEPTABLE', quantity: 1 } });
    // Another book the words match, one copy: its own card.
    const other = await createWork(prisma, { slug: `${PREFIX}two-shops-other`, title: 'La Pirogue Des Deux Rives Tome Deux', author: 'Auteur Témoin' });
    await prisma.listing.create({ data: { bookId: other.id, editionId: other.editionId, storeId: b.id, priceXaf: 4200, condition: 'GOOD', quantity: 1 } });

    const res = await search('La Pirogue Des Deux Rives');
    const mine = res.items.filter((i) => i.slug === book.slug);
    expect(mine).toEqual([
      { slug: book.slug, title: 'La Pirogue Des Deux Rives', author: 'Auteur Témoin', photoUrl: null, photoIsCover: false, shopsCount: 2, minPriceXaf: 2500, languages: ['fr'], titleLanguage: 'fr', matchedAlias: null },
    ]);
    expect(res.items.map((i) => i.slug)).toEqual([book.slug, other.slug]);
    expect(res.items[1]).toMatchObject({ shopsCount: 1, minPriceXaf: 4200 });
    // `total` counts books; `shops` the distinct shops of the copies.
    expect(res.total).toBe(2);
    expect(res.shops).toBe(2);
    expect(res).not.toHaveProperty('books');
    expect(res.items[0]).not.toHaveProperty('listingId');
  });

  it('one typo and ISBN with or without hyphens', async () => {
    const typo = await search('oyonno');
    const authors = new Set(typo.items.map((i) => i.author));
    expect(authors).toContain('Ferdinand Oyono');
    expect(typo.items.map((i) => i.title)).toEqual(expect.arrayContaining(['Une vie de boy', 'Le Vieux Nègre et la médaille']));

    const hyphens = await search('978-2-490155-00-0');
    const digits = await search('9782490155000');
    const spaces = await search('978 2 490155 00 0');
    expect(hyphens.items.length).toBeGreaterThan(0);
    expect(new Set(hyphens.items.map((i) => i.slug))).toEqual(new Set(['le-vieux-negre-et-la-medaille']));
    expect(digits.items).toEqual(hyphens.items);
    expect(spaces.items).toEqual(hyphens.items);
  });

  it('one edit in a word of 5+ letters is tolerated: wrong, extra, missing or swapped letter', async () => {
    const authors = async (q: string) => new Set((await search(q)).items.map((i) => i.author));
    // A wrong letter, the commonest typo on a phone keyboard.
    expect(await authors('oyxno')).toContain('Ferdinand Oyono');
    expect(await authors('beyela')).toContain('Calixthe Beyala');
    // A letter too many, a letter missing, two neighbours swapped.
    expect(await authors('beyalla')).toContain('Calixthe Beyala');
    const titles = new Set((await search('medalle')).items.map((i) => i.title));
    expect(titles).toContain('Le Vieux Nègre et la médaille');
    expect(await authors('oyoon')).toContain('Ferdinand Oyono');
    // Two edits is too far: nothing comes back.
    expect((await search('oyxnp')).total).toBe(0);
    expect((await search('bexyla')).total).toBe(0);
  });

  it('a one-letter typo is not tolerated in a short word', async () => {
    // « boi » is 3 letters: no fuzzy match, so « boy » is not found by it.
    const res = await search('boi');
    expect(res.items.map((i) => i.title)).not.toContain('Une vie de boy');
  });

  it('the « why » line’s word rule answers as the search’s own, whatever the word (story 15-12)', async () => {
    // One, two, three and many letters (both sides of each bound), the LIKE wildcards and escape, accents.
    const words = [
      'a', 'bo', 'é', '%', '_', 'a%', '_o', 'boy', 'b_y', 'oyono', 'oy%no', 'oy_no', 'beyala', 'aabbcc', 'négres', 'medaille',
      'r%c_t\\x', 'harmattan', 'abcdefghijklmnopqrstuvwxyzabcd', 'abcdefghijklmnopqrstuvwxyzabcde',
    ];
    for (const word of words) {
      const letters = Array.from(word);
      const edits = new Set([word]);
      for (let i = 0; i <= letters.length; i++) {
        const [head, tail] = [letters.slice(0, i).join(''), letters.slice(i).join('')];
        edits.add(`${head}q${tail}`); // a letter too many
        if (i === letters.length) continue;
        edits.add(`${head}q${letters.slice(i + 1).join('')}`); // a wrong letter
        edits.add(head + letters.slice(i + 1).join('')); // a missing letter
        edits.add(`q${head}${letters.slice(i + 1).join('')}q`); // two edits
        if (i < letters.length - 1) edits.add(head + letters[i + 1]! + letters[i]! + letters.slice(i + 2).join('')); // swapped
      }
      const texts = [...edits].flatMap((edit) => [edit, `${edit} fin`, `un ${edit}`, `l'${edit}`, `saint-${edit}`, `x${edit}x`, edit.toUpperCase()]);
      texts.push('', 'rien du tout', 'negres', 'nègres', 'a100c et d', '\\', word.replace(/[%_]/g, 'z'));
      const rows = await prisma.$queryRaw<Array<{ text: string; search: boolean; why: boolean }>>(Prisma.sql`
        SELECT t."text", ${wordMatches(word, Prisma.sql`t."text"`)} AS "search", ${wordMatchesFew(word, Prisma.sql`t."text"`)} AS "why"
        FROM unnest(${texts}::text[]) AS t("text")`);
      expect(rows).toHaveLength(texts.length);
      expect(rows.filter((row) => row.search !== row.why), word).toEqual([]);
      // Both answers are met for each word: the comparison says something.
      expect(new Set(rows.map((row) => row.why)), word).toEqual(new Set([true, false]));
    }
  });

  it('a 1-2 character query matches word starts only', async () => {
    const res = await search('ma');
    const texts = res.items.map((i) => `${i.title} ${i.author}`.toLowerCase());
    expect(res.items.length).toBeGreaterThan(0);
    // « ma » starts a word of each item (Mariama, Mamadou, Madeleine…), never only inside one (« Amal »).
    for (const text of texts) {
      expect(text.normalize('NFD').replace(/\p{Diacritic}/gu, '')).toMatch(/(^|[\s'’-])ma/);
    }
    // After an apostrophe or a hyphen a word starts too: « at » finds « l’Atlantique ».
    expect((await search('at')).items.map((i) => i.title)).toContain('Le Ventre de l’Atlantique');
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

  it('a control character (a NUL byte, an escape) is refused, not a database error (review 06-05)', async () => {
    for (const q of ['ab\u0000', '\u0000', 'mongo\u001bbeti', 'oyono\u007f']) {
      const res = await request(app.getHttpServer()).get('/v1/search').query({ q }).expect(400);
      expect(res.body.error.code).toBe('INVALID_QUERY');
    }
    // Tabs and line breaks are spaces, as before.
    expect((await search('oyono\tbeti')).query).toBe('oyono beti');
  });

  it('unknown fields and bad pages are refused', async () => {
    const unknown = await request(app.getHttpServer()).get('/v1/search').query({ q: 'oyono', order: 'price' }).expect(400);
    expect(unknown.body.error.code).toBe('VALIDATION_FAILED');
    for (const page of ['0', '-1', 'deux', '1.5']) {
      const res = await request(app.getHttpServer()).get('/v1/search').query({ q: 'oyono', page }).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
  });

  it('SQL and LIKE characters are matched literally', async () => {
    const shop = await store('Littérale');
    const book = await createWork(prisma, { slug: `${PREFIX}literal`, title: 'Cent_pour%cent l’Hôtel', author: 'O\'Brien \\ Test' });
    await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: shop.id, priceXaf: 1000, condition: 'NEW', quantity: 1 } });

    const found = async (q: string) => (await search(q)).items.map((i) => i.slug);
    expect(await found('cent_pour%cent')).toContain(book.slug);
    // Short words (no fuzzy match) show `%` and `_` are not wildcards: « r%c » and « nt_p » are in
    // the title, « r_c » and « c%t » are not (as wildcards they would match « r%c » and « cent »).
    expect(await found('r%c')).toContain(book.slug);
    expect(await found('nt_p')).toContain(book.slug);
    expect(await found('r_c')).not.toContain(book.slug);
    expect(await found('c%t')).not.toContain(book.slug);
    // Quotes and backslashes reach the database as values, not SQL.
    expect((await search("o'brien")).items.map((i) => i.slug)).toContain(book.slug);
    expect((await search("l'hotel")).items.map((i) => i.slug)).toContain(book.slug);
    await search("'; DROP TABLE \"Book\"; --");
    await search('\\');
    // Full-width ％ and ＿ become % and _ once accents go: they must stay literal, not match everything.
    expect((await search('％')).total).toBe(0);
    expect((await search('＿＿')).total).toBe(0);
    expect(await prisma.book.count({ where: { slug: book.slug } })).toBe(1);
  });

  it("finds a copy by its edition's publisher and ISBN", async () => {
    const shop = await store('Éditions Témoin');
    const work = await createWork(
      prisma,
      { slug: `${PREFIX}edition`, title: 'Ombres Du Wouri', author: 'Auteur Édition' },
      { publisher: 'Présence Africaine', isbn: '9782708701231' },
    );
    await prisma.listing.create({ data: { bookId: work.id, editionId: work.editionId, storeId: shop.id, priceXaf: 2500, condition: 'GOOD', quantity: 1 } });
    // A second edition of the work, its copy elsewhere: found by its own publisher and ISBN too.
    const pocket = await prisma.bookEdition.create({ data: { bookId: work.id, publisher: 'Éditions Clé', isbn: '9782266000006' } });
    const other = await store('Éditions Témoin Deux');
    const second = await prisma.listing.create({
      data: { bookId: work.id, editionId: pocket.id, storeId: other.id, priceXaf: 1800, condition: 'GOOD', quantity: 1 },
    });

    // Read at the service: this file's requests stay under the API's rate limit.
    const cards = async (q: string) =>
      (await app.get(SearchService).search(readSearchQuery(q)!, 1)).items.filter((i) => i.slug === work.slug);
    for (const q of ['presence africaine', 'PRÉSENCE Africaine', '9782708701231', '978-2-7087-0123-1', 'edition cle', '9782266000006']) {
      expect((await cards(q)).length, q).toBe(1);
    }
    // The work is searched, not one edition: either edition's words count every copy of the work.
    expect(second.priceXaf).toBe(1800);
    expect(await cards('presence africaine')).toEqual([expect.objectContaining({ shopsCount: 2, minPriceXaf: 1800 })]);
  });

  describe('an ISBN search with several editions (story 04-01; story 04-10: the work once)', () => {
    // Read at the service (as the performance test does): this file's requests stay under the API's rate limit.
    const get = async ({ q, sort = 'relevance', after }: { q: string; sort?: string; after?: string }) =>
      (await app.get(SearchService).search(readSearchQuery(q)!, after === undefined ? 1 : decodeCursor(after)!, {
        filters: NO_FILTERS,
        sort: sort as SearchSort,
      })) as Results;

    it('an ISBN search shows the work once', async () => {
      const a = await store('Isbn Groupe A');
      const b = await store('Isbn Groupe B');
      const work = await createWork(
        prisma,
        { slug: `${PREFIX}isbn-groups`, title: 'Kribi Des Isbn', author: 'Auteur Groupes' },
        { publisher: 'Présence Africaine', format: 'POCHE', publishedYear: 1971, isbn: '9782708709999' },
      );
      const other = await prisma.bookEdition.create({
        data: { bookId: work.id, publisher: 'Éditions Africaines', format: 'BROCHE', publishedYear: 1954, isbn: '9782708708886' },
      });
      // 20 copies of the ISBN's edition at one shop, dearer; 10 of the other edition at another, cheaper.
      await prisma.listing.createMany({
        data: [
          ...Array.from({ length: 20 }, (_, i) => ({ bookId: work.id, editionId: work.editionId, storeId: a.id, priceXaf: 5000 + i, condition: 'GOOD' as const, quantity: 1 })),
          ...Array.from({ length: 10 }, (_, i) => ({ bookId: work.id, editionId: other.id, storeId: b.id, priceXaf: 1000 + i, condition: 'GOOD' as const, quantity: 1 })),
        ],
      });
      const card = { slug: work.slug, title: 'Kribi Des Isbn', author: 'Auteur Groupes', photoUrl: null, photoIsCover: false, shopsCount: 2, minPriceXaf: 1000, languages: ['fr'], titleLanguage: 'fr', matchedAlias: null };

      // Either edition's ISBN, every order: one item, counting both editions' copies, no « other editions » split.
      for (const q of ['978-2-7087-0999-9', '9782708708886'])
        for (const sort of ['relevance', 'price-asc', 'price-desc', 'newest']) {
          const res = await get({ q, sort });
          expect(res.items, `${q} ${sort}`).toEqual([card]);
          expect(res).toMatchObject({ total: 1, shops: 2, next: null });
        }
      // The title finds the same card; the live search too.
      expect((await get({ q: 'kribi des isbn' })).items).toEqual([card]);
      const live = await app.get(SearchService).suggest(readSearchQuery('9782708709999')!);
      expect(live).toMatchObject({ total: 1, items: [card], authors: [] });
    });
  });

  it('ranks the exact title first, ties by lowest price then id, and pages by 24 books', async () => {
    const exact = await search('Une vie de boy');
    expect(exact.items[0]?.title).toBe('Une vie de boy');
    // One card per book: the exact title once, before any other title.
    expect(exact.items.filter((i) => i.title === 'Une vie de boy')).toHaveLength(1);

    const shop = await store('Pagination');
    const other = await store('Pagination Bis');
    // 30 books of one title pattern, each with 1 to 3 copies (90 copies in all at two shops).
    const books = await Promise.all(
      Array.from({ length: 30 }, (_, k) => createWork(prisma, { slug: `${PREFIX}paged-${k}`, title: `Zébulon Paginé ${k}`, author: 'Auteur Pages' })),
    );
    await prisma.listing.createMany({
      data: books.flatMap((book, k) =>
        Array.from({ length: 1 + (k % 3) }, (_, c) => ({
          bookId: book.id, editionId: book.editionId, storeId: c === 1 ? other.id : shop.id,
          priceXaf: 1000 + (k % 3) * 100 + c * 500, condition: 'GOOD' as const, quantity: 1,
        })),
      ),
    });
    const first = await search('zebulon pagine');
    const second = await search('zebulon pagine', 2);
    const beyond = await search('zebulon pagine', 3);
    expect(first).toMatchObject({ page: 1, pageSize: 24, total: 30, shops: 2 });
    expect(first.items).toHaveLength(24);
    expect(second.items).toHaveLength(6);
    expect(beyond).toMatchObject({ page: 3, total: 30, items: [] });
    const all = [...first.items, ...second.items];
    expect(new Set(all.map((i) => i.slug)).size).toBe(30);
    // Each card counts its book's copies: 1, 2 or 3 copies at 1 or 2 shops, its cheapest price.
    for (const item of all) {
      const k = Number(item.title.split(' ').at(-1));
      expect(item, item.title).toMatchObject({ shopsCount: k % 3 === 0 ? 1 : 2, minPriceXaf: 1000 + (k % 3) * 100 });
    }
    // Same rank and closeness: the lowest price, then the book (stable).
    const prices = all.map((i) => i.minPriceXaf);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
    expect((await search('zebulon pagine')).items).toEqual(first.items);
  });

  it('every book once across pages and cursors in every sort', async () => {
    const shops = await Promise.all([store('Curseur Un'), store('Curseur Deux'), store('Curseur Trois')]);
    // 45 matching books over 120 copies: prices that tie across books, publications that tie too.
    const books = await Promise.all(
      Array.from({ length: 45 }, (_, k) => createWork(prisma, { slug: `${PREFIX}walk-${k}`, title: `Quetzal Curseur ${k}`, author: 'Auteur Curseur' })),
    );
    const at = (k: number) => new Date(Date.UTC(2026, 10, 1) + (k % 7) * 60_000);
    await prisma.listing.createMany({
      data: books.flatMap((book, k) =>
        Array.from({ length: k < 30 ? 3 : 2 }, (_, c) => ({
          bookId: book.id, editionId: book.editionId, storeId: shops[(k + c) % 3]!.id,
          priceXaf: 2000 + (k % 5) * 250 + c * 100, condition: 'GOOD' as const, quantity: 1, createdAt: at(k + c),
        })),
      ),
    });
    expect(await prisma.listing.count({ where: { bookId: { in: books.map((b) => b.id) } } })).toBe(120);
    const service = app.get(SearchService);
    const q = readSearchQuery('quetzal curseur')!;
    for (const sort of ['relevance', 'price-asc', 'price-desc', 'newest'] as const) {
      // By page number.
      const byNumber: Item[] = [];
      for (const page of [1, 2, 3]) byNumber.push(...((await service.search(q, page, { sort })) as Results).items);
      // By cursor.
      const byCursor: Item[] = [];
      let res = (await service.search(q, 1, { sort })) as Results;
      byCursor.push(...res.items);
      while (res.next) {
        res = (await service.search(q, decodeCursor(res.next)!, { sort })) as Results;
        byCursor.push(...res.items);
      }
      expect(res.total, sort).toBe(45);
      expect(byNumber.map((i) => i.slug), sort).toHaveLength(45);
      expect(new Set(byNumber.map((i) => i.slug)).size, sort).toBe(45);
      // The same order both ways, and stable from one call to the next.
      expect(byCursor.map((i) => i.slug), sort).toEqual(byNumber.map((i) => i.slug));
      const again = ((await service.search(q, 1, { sort })) as Results).items;
      expect(again.map((i) => i.slug), sort).toEqual(byNumber.slice(0, 24).map((i) => i.slug));
      // In the sort's own key.
      const prices = byNumber.map((i) => i.minPriceXaf);
      if (sort === 'price-asc' || sort === 'relevance') expect(prices, sort).toEqual([...prices].sort((a, b) => a - b));
      if (sort === 'price-desc') expect(prices, sort).toEqual([...prices].sort((a, b) => b - a));
    }
  });

  // Measured where the machine is quiet: CI (GitHub sets CI=true), which every merge
  // must pass. On a shared dev machine the p95 follows the load of other processes
  // (40–60 ms calm, 104–115 ms at load 15–20), not the query. One budget, 100 ms, for every
  // search with words or without and for the live search: the no-word searches read the per-book
  // stock summary (story 05-06), no longer every copy grouped per book, so the 150 ms the owner
  // allowed them on 06/12/2026 (story 04-10) is gone.
  const BUDGET_MS = 100;
  const SITEMAP_BUDGET_MS = 300;
  it.runIf(process.env.CI === 'true')('p95 on 20 000 books: every search under 100 ms, with words, without and for suggest', async ({ annotate }) => {
    // 50 shops in both cities, and books spread over every rayon, condition and two languages
    // (review 06-02, P2-3): the facets' groups are measured at a real size, not at one value each.
    const shops = await Promise.all(Array.from({ length: 50 }, (_, k) => store(`Perf ${k}`, 'Centre', k % 3 === 0 ? 'DOUALA' : 'YAOUNDE')));
    const RAYON_SPREAD = ['ROMANS', 'ROMANS', 'ROMANS', 'SCOLAIRE', 'JEUNESSE', 'BUSINESS', 'BD_MANGAS', 'RELIGION', 'ESSAIS'] as const;
    const CONDITION_SPREAD = ['NEW', 'LIKE_NEW', 'VERY_GOOD', 'GOOD', 'GOOD', 'ACCEPTABLE'] as const;
    // A catalogue shaped like a real one: 3 000 distinct words (random letters, so their
    // trigrams vary like real words do), 2–3 per title, 2 per author, and « de » in a
    // quarter of the titles (the broad case). Seeded, so every run builds the same one.
    let seed = 42;
    const random = () => (seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) / 2_147_483_648;
    const letters = 'abcdefghijklmnopqrstuvwxyz';
    const vocabulary = Array.from({ length: 3_000 }, () =>
      Array.from({ length: 5 + Math.floor(random() * 5) }, () => letters[Math.floor(random() * 26)]).join(''),
    );
    const pick = () => vocabulary[Math.floor(random() * vocabulary.length)]!;
    const BOOKS = 20_000;
    const building = performance.now();
    const languageOf = (i: number) => (i % 7 === 0 ? 'en' : 'fr');
    // Story 15-11: one book in ten is the second printing of the one before it (same title and
    // author, the other language), so the works, their summaries and their grouping are measured.
    const second = (i: number) => i % 10 === 9;
    let previous = { title: '', author: '' };
    for (let from = 0; from < BOOKS; from += 5_000) {
      await prisma.book.createMany({
        data: Array.from({ length: 5_000 }, (_, k) => {
          const i = from + k;
          const words = [pick(), ...(i % 4 === 0 ? ['de'] : []), pick(), ...(i % 3 === 0 ? [pick()] : [])];
          const own = { title: words.join(' '), author: `${pick()} ${pick()}` };
          const written = second(i) ? previous : own;
          previous = written;
          return {
            slug: `${PREFIX}perf-${i}`,
            ...written,
            rayon: RAYON_SPREAD[i % RAYON_SPREAD.length]!,
            language: second(i) ? (languageOf(i - 1) === 'fr' ? 'en' : 'fr') : languageOf(i),
          };
        }),
      });
    }
    // One edition each (story 04-01), as the migration gave every book.
    await prisma.$executeRaw`
      INSERT INTO "BookEdition" ("id", "bookId", "updatedAt")
      SELECT gen_random_uuid(), b."id", now() FROM "Book" b WHERE b."slug" LIKE ${`${PREFIX}perf-%`}`;
    const books = (
      await prisma.book.findMany({
        where: { slug: { startsWith: `${PREFIX}perf-` } },
        select: { id: true, slug: true, title: true, author: true, editions: { select: { id: true } } },
        orderBy: { slug: 'asc' },
      })
    ).map(({ editions, slug, ...book }) => ({ ...book, n: Number(slug.slice(slug.lastIndexOf('-') + 1)), editionId: editions[0]!.id }));
    // Half of the second printings (n % 20 = 19) are sold by the shop of the first.
    const storeOf = new Map(books.map((b, i) => [b.n, shops[(i * 7) % shops.length]!.id]));
    await prisma.listing.createMany({
      data: books.map((b, i) => ({
        bookId: b.id, editionId: b.editionId,
        storeId: storeOf.get(b.n % 20 === 19 ? b.n - 1 : b.n)!,
        priceXaf: 1000 + (i % 40) * 100,
        condition: CONDITION_SPREAD[i % CONDITION_SPREAD.length]!,
        quantity: 1 + (i % 3),
        createdAt: new Date(Date.UTC(2026, 0, 1) + (i % 5_000) * 60_000),
      })),
    });
    // Other titles (story 15-03, review P3-6, round 2 P3): one book in five has one, in the other
    // language, with words of its own (the alias-only branch of the search runs: the book's own
    // text does not hold them); one in ten of those names another book (a link, so the link's
    // subqueries run), one in fifty from an open source, the rest typed by the shop of its copy (a
    // claim, below). Searched with the page's language (`lang`), as the web asks.
    const fullBooks = await prisma.book.findMany({ where: { slug: { startsWith: `${PREFIX}perf-` } }, select: { id: true, language: true }, orderBy: { slug: 'asc' } });
    const aliasTitles: string[] = [];
    await prisma.bookTitleAlias.createMany({
      data: fullBooks.flatMap((book, i) => {
        if (i % 5 !== 0) return [];
        const title = `${pick()} ${pick()}`;
        aliasTitles.push(title);
        const open = i % 50 === 0;
        return [{
          bookId: book.id,
          title,
          language: book.language === 'fr' ? 'en' : 'fr',
          source: open ? ('OPEN_LIBRARY' as const) : ('SELLER' as const),
          sourceRef: open ? `OL${i}W` : null,
          linkedBookId: i % 50 === 25 ? fullBooks[(i + 1) % fullBooks.length]!.id : null,
        }];
      }),
    });
    await prisma.$executeRaw`
      INSERT INTO "BookTitleAliasClaim" ("aliasId", "listingId", "storeId")
      SELECT a."id", l."id", l."storeId" FROM "BookTitleAlias" a
      JOIN "Book" b ON b."id" = a."bookId" AND b."slug" LIKE ${`${PREFIX}perf-%`}
      JOIN "Listing" l ON l."bookId" = a."bookId"
      WHERE a."source" = 'SELLER'`;
    // Story 15-12: 400 pairs — the book after each open-source alias takes that alias's title, the same
    // author and the other language, so those two printings are one work under two titles.
    const paired: string[] = [];
    for (let i = 0; i < fullBooks.length; i += 50) {
      const [fr, other] = [fullBooks[i]!, fullBooks[(i + 1) % fullBooks.length]!];
      const { author } = await prisma.book.findUniqueOrThrow({ where: { id: fr.id }, select: { author: true } });
      const title = aliasTitles[i / 5]!;
      const language = fr.language === 'fr' ? 'en' : 'fr';
      await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT public.binah_lock_works(ARRAY[${other.id}::uuid], ${title}::text, ${author}::text)`;
        await tx.book.update({ where: { id: other.id }, data: { title, author, language } });
      });
      if (language === 'en') paired.push(title);
    }
    expect(await prisma.$queryRaw`
      SELECT count(*)::int AS "pairs" FROM (SELECT "workId" FROM "Book" WHERE "slug" LIKE ${`${PREFIX}perf-%`}
        GROUP BY "workId" HAVING count(DISTINCT "workKey") > 1) w`).toEqual([{ pairs: 400 }]);
    await prisma.$executeRaw`ANALYZE "BookTitleAlias"`;
    await prisma.$executeRaw`ANALYZE "BookTitleAliasClaim"`;
    await prisma.$executeRaw`ANALYZE "Book"`;
    await prisma.$executeRaw`ANALYZE "Listing"`;
    // The stock summary the triggers filled (story 05-06): statistics, as for the tables above.
    await prisma.$executeRaw`ANALYZE "BookStockSummary"`;
    await prisma.$executeRaw`ANALYZE "BookOfferSummary"`;
    await prisma.$executeRaw`ANALYZE "WorkStockSummary"`;
    await prisma.$executeRaw`ANALYZE "WorkOfferSummary"`;
    const built = Math.round((performance.now() - building) / 1000);

    // Timed at the search service (both its SQL round trips), not through HTTP: Nest and
    // supertest add load-dependent overhead that says nothing about the search itself.
    const service = app.get(SearchService);
    // The full search, or the live search's suggest (review 06-05: asked at every pause in
    // the typing, its 2-letter prefixes are the broadest of all).
    // With filters (story 06-02): the facets are counted on every address, so every full search here counts them.
    type Options = { filters?: Partial<SearchFilters>; sort?: SearchSort };
    const run = (kind: 'search' | 'suggest', q: string | null, options: Options = {}) =>
      kind === 'search'
        ? service.search(q === null ? null : readSearchQuery(q)!, 1, { filters: { ...NO_FILTERS, ...options.filters }, sort: options.sort, lang: 'fr' })
        : service.suggest(readSearchQuery(q!)!, 'fr');
    const p95 = async (queries: Array<string | null>, kind: 'search' | 'suggest' = 'search', options?: Options): Promise<number> => {
      await run(kind, queries[0]!, options); // warm-up: the first query plans
      const timings: number[] = [];
      for (let i = 0; i < 20; i++) {
        const started = performance.now();
        const results = await run(kind, queries[i % queries.length]!, options);
        timings.push(performance.now() - started);
        expect(results.total, `results for « ${queries[i % queries.length]} »`).toBeGreaterThan(0);
      }
      timings.sort((a, b) => a - b);
      return timings[Math.ceil(0.95 * timings.length) - 1]!;
    };
    // The most a query asks: six words (the cap), all typo-tolerant, every other one typed
    // with two letters swapped — the words of one title and its author, the first ones
    // repeated up to six (each word is one more condition).
    const sixWords = [0, 1, 2].map((k) => {
      const words = [...books[k]!.title.split(' ').filter((w) => w !== 'de'), ...books[k]!.author.split(' ')];
      while (words.length < 6) words.push(words[words.length % 2]!);
      return words
        .slice(0, 6)
        .map((w, i) => (i % 2 === 0 ? `${w.slice(0, 2)}${w[3]}${w[2]}${w.slice(4)}` : w))
        .join(' ');
    });
    const withWords = {
      // An exact word, the same with one typo (wrong, missing, swapped letter), title + author.
      fiveLettersOrMore: await p95([
        vocabulary[3]!,
        `${vocabulary[7]!.slice(0, 2)}z${vocabulary[7]!.slice(3)}`,
        vocabulary[12]!.slice(0, -1),
        `${vocabulary[20]!.slice(0, 2)}${vocabulary[20]![3]}${vocabulary[20]![2]}${vocabulary[20]!.slice(4)}`,
      ]),
      oneOrTwoLetters: await p95(['de', 'a']),
      // Words only another title holds (story 15-03): the alias-only branch, exact and with a typo.
      otherTitles: await p95([aliasTitles[1]!, aliasTitles[7]!.split(' ')[0]!, `${aliasTitles[3]!.slice(0, 2)}z${aliasTitles[3]!.slice(3)}`]),
      sixWords: await p95(sixWords),
      threeOrFourLetters: await p95([vocabulary[3]!.slice(0, 4), vocabulary[40]!.slice(1, 4), vocabulary[50]!.slice(0, 3)]),
      // The live search: the broad 2-letter prefixes a reader types first, and the six words.
      suggestTwoLetters: await p95(['de', 'ma'], 'suggest'),
      suggestSixWords: await p95(sixWords, 'suggest'),
      // Filters and facets (story 06-02): the broad « de » narrowed, and a rayon alone (no words:
      // every book of the catalogue is a novel here, the broadest search there is).
      filteredBroad: await p95(['de', vocabulary[3]!], 'search', { filters: { conditions: ['GOOD'], priceMax: 3000, city: 'YAOUNDE' } }),
      // Story 15-11: the broad « de » in one language, the works' copies filtered per copy.
      wordsInLanguage: await p95(['de'], 'search', { filters: { language: 'en' } }),
      // Story 15-12: the English title of a pair, on a French page: the card says why it was found.
      pairedTitle: await p95(paired.slice(0, 3)),
    };
    // No words: every book of a rayon or a city, the broadest searches there are, read from the stock summary (story 05-06).
    const noWords = {
      rayonAlone: await p95([null], 'search', { filters: { rayon: 'ROMANS' } }),
      // Filters without words, in the other orders (review 06-02, P2-3): a rayon by newest, a city by price down.
      rayonNewest: await p95([null], 'search', { filters: { rayon: 'ROMANS' }, sort: 'newest' }),
      cityPriceDesc: await p95([null], 'search', { filters: { city: 'YAOUNDE' }, sort: 'price-desc' }),
      // « Occasion » in a city (story 05-06): a condition and a city, the summary's per-offer rows.
      usedInCity: await p95([null], 'search', { filters: { conditions: ['LIKE_NEW', 'VERY_GOOD', 'GOOD', 'ACCEPTABLE'], city: 'DOUALA' }, sort: 'price-asc' }),
      // Story 15-11: a language alone, and with a city and a condition, read from its summary rows.
      languageAlone: await p95([null], 'search', { filters: { language: 'en' } }),
      languageInCity: await p95([null], 'search', { filters: { language: 'en', city: 'YAOUNDE', conditions: ['GOOD'] } }),
    };
    // The seller's « Quel livre ? » (story 04-02, review 1): every edition, in stock or not,
    // from two letters (the form's minimum) up, best first, at most 10.
    const editions = app.get(SellerEditionsService);
    const editionsP95 = async (queries: string[]): Promise<number> => {
      await editions.find(readSearchQuery(queries[0])!);
      const timings: number[] = [];
      for (let i = 0; i < 20; i++) {
        const started = performance.now();
        const found = await editions.find(readSearchQuery(queries[i % queries.length])!);
        timings.push(performance.now() - started);
        expect(found.length, `editions for « ${queries[i % queries.length]} »`).toBeGreaterThan(0);
      }
      timings.sort((a, b) => a - b);
      return timings[Math.ceil(0.95 * timings.length) - 1]!;
    };
    Object.assign(withWords, {
      sellerEditionsTwoLetters: await editionsP95(['de', 'ma']),
      sellerEditionsWords: await editionsP95([vocabulary[3]!, `${vocabulary[7]!.slice(0, 2)}z${vocabulary[7]!.slice(3)}`, sixWords[0]!]),
    });
    // Story 15-14: every other list that shows a book, read with its memo off (the methods under the
    // memo), on the same catalogue. Compared with the starting commit by hand (plan, « Speed »).
    const measured = async (read: () => Promise<number>): Promise<number> => {
      expect(await read(), 'an empty list measures nothing').toBeGreaterThan(0);
      const timings: number[] = [];
      for (let i = 0; i < 20; i++) {
        const started = performance.now();
        await read();
        timings.push(performance.now() - started);
      }
      timings.sort((a, b) => a - b);
      return timings[Math.ceil(0.95 * timings.length) - 1]!;
    };
    const home = app.get(HomeService);
    const discover = app.get(DiscoverService);
    const rail = app.get(BooksService) as unknown as { readRail: (rayon: string, lang: string) => Promise<unknown[]> };
    const sitemap = app.get(SitemapBooksService);
    const pool = {
      tasteRayons: ['ROMANS'] as const,
      rayons: ['SCOLAIRE'] as const,
      authorKeys: [books[0]!.author],
      english: true,
      used: true,
      excludedBookIds: [],
      order: 'signals' as const,
      limit: 300,
    };
    // Read through a type of the branch's shape, so the same lines measure the starting code.
    const cardsOf = bookCardsOf as (db: PrismaService, ids: string[], lang: string) => Promise<Map<string, unknown>>;
    const lists = {
      homeArrivals: await measured(async () => (await (home as unknown as { latestPerBook: (lang: string) => Promise<unknown[]> }).latestPerBook('fr')).length),
      homeWhole: await measured(async () => (await home.home(new Date())).arrivals.items.length),
      discover: await measured(async () => (await discover.discover(new Date())).popular.length),
      rail: await measured(async () => (await rail.readRail('ROMANS', 'fr')).length),
      forYou: await measured(async () => {
        const candidates = (await pickCandidates(prisma, pool)) as Array<{ bookId?: string; workId?: string }>;
        return (await cardsOf(prisma, candidates.slice(0, 4).map((c) => (c.workId ?? c.bookId)!), 'fr')).size;
      }),
      sitemapPage: await measured(async () => (await sitemap.page(undefined)).items.length),
    };
    // Reported with the test, so a run's numbers can be recorded (tasks.md Result).
    const rounded = (measured: Record<string, number>) => JSON.stringify(Object.fromEntries(Object.entries(measured).map(([k, v]) => [k, Math.round(v)])));
    await annotate(`search p95 on ${BOOKS} books (built in ${built} s) (ms), with words: ${rounded(withWords)}; no words: ${rounded(noWords)}; lists: ${rounded(lists)}`);
    for (const [kind, value] of Object.entries({ ...withWords, ...noWords })) {
      expect(value, `p95 (${kind}) over 20 runs on ${BOOKS} books: ${value.toFixed(1)} ms, budget ${BUDGET_MS} ms`).toBeLessThan(BUDGET_MS);
    }
    // Story 15-14: the sitemap's page does more than it did and is rebuilt hourly: a bound of its own.
    expect(lists.sitemapPage, `sitemap page: ${lists.sitemapPage.toFixed(1)} ms`).toBeLessThan(SITEMAP_BUDGET_MS);
  }, 240_000);

  it('the search index survives a restricted search_path (pg_restore, PG17+ maintenance)', async () => {
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SET LOCAL search_path = pg_catalog, pg_temp`;
        await tx.$executeRaw`REINDEX INDEX public."Book_searchText_idx"`;
        await tx.$executeRaw`SELECT public.binah_book_search_text('Titre', 'Auteur', 'Éditeur 9782')`;
        // A write recomputes the stored columns under the same restricted path (restore, upgrades).
        await tx.$executeRaw`UPDATE public."Book" SET "title" = "title" WHERE "slug" LIKE ${`${PREFIX}%`}`;
        // So does an edition's write, through its trigger (story 04-01): the seed's two-edition work, so a row is always there.
        const editions = await tx.$executeRaw`UPDATE public."BookEdition" e SET "publisher" = e."publisher" FROM public."Book" b WHERE b."id" = e."bookId" AND b."slug" = 'ville-cruelle'`;
        expect(editions).toBe(2);
        throw new Error('rollback');
        // A slow runner passes Prisma's default 5 s: the limit is not what this test is about.
      }, { timeout: 30_000 }),
    ).rejects.toThrow('rollback');
  }, 40_000);

  it('a copy photo can only come from the image host or the seed files', async () => {
    const shop = await store('Photo Garde');
    // One book per photo (story 04-10: a card per book shows one photo).
    let n = 0;
    const copy = async (photoUrl: string) => {
      const b = await createWork(prisma, { slug: `${PREFIX}photo-garde-${++n}`, title: `Photo Garde Unique ${n}`, author: 'Auteur Photo' });
      await prisma.listing.create({ data: { bookId: b.id, editionId: b.editionId, storeId: shop.id, priceXaf: 1000, condition: 'GOOD', quantity: 1, photoUrl } });
      return b;
    };
    for (const refused of [
      'https://tracker.example/p.gif',
      '//evil.example/x.jpg',
      // Cloudinary's proxy delivery: any URL, a tracker included, behind our image host.
      'https://res.cloudinary.com/evil/image/fetch/https://t.example/p.gif',
      'https://res.cloudinary.com/binah-test/image/upload/l_fetch:aHR0cHM6Ly90LmV4YW1wbGU/x.jpg',
      'https://res.cloudinary.com/binah-test/image/upload/x.jpg?track=1',
      // A browser resolves `..`: a same-origin request with the reader's cookies.
      '/seed/listings/../../api/v1/auth/logout',
      'https://res.cloudinary.com/binah-test/image/upload/../../evil/image/fetch/x',
      '/seed/listings/x.jpg',
      `https://res.cloudinary.com/binah-test/image/upload/${'a'.repeat(500)}.jpg`,
    ]) {
      await expect(copy(refused), refused).rejects.toThrow(/Listing_photoUrl_allowed|check constraint/i);
    }
    // Uploaded images of any cloud fit the database's shape; the API shows only ours.
    const ours = await copy('https://res.cloudinary.com/binah-test/image/upload/v1/binah-shelf/a.jpg');
    const other = await copy('https://res.cloudinary.com/someone-else/image/upload/v1/a.jpg');
    const seed = await copy('/seed/listings/open-book-apples.webp');
    const shown = new Map((await search('Photo Garde Unique')).items.map((i) => [i.slug, i.photoUrl]));
    expect(shown.get(ours.slug)).toBe('https://res.cloudinary.com/binah-test/image/upload/v1/binah-shelf/a.jpg');
    expect(shown.get(other.slug)).toBeNull();
    // Tests run as NODE_ENV=test: the seed's files are shown (in production they are dropped).
    expect(shown.get(seed.slug)).toBe('/seed/listings/open-book-apples.webp');
  });

  it("a card's photo is its cheapest copy's, then the oldest's, even without a photo", async () => {
    const shop = await store('Photo Moins Chère');
    const work = async (slug: string, title: string) => createWork(prisma, { slug: `${PREFIX}${slug}`, title, author: 'Auteur Couverture' });
    const listing = (book: { id: string; editionId: string }, priceXaf: number, photoUrl: string | null, createdAt: Date) =>
      prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: shop.id, priceXaf, condition: 'GOOD', quantity: 1, photoUrl, createdAt } });
    const day = (d: number) => new Date(Date.UTC(2026, 10, d));
    // The cheapest copy has no photo, a dearer one has: the card shows none (the price and the picture stay one copy's).
    const bare = await work('cover-bare', 'Couverture Vanille Nue');
    await listing(bare, 1500, null, day(2));
    await listing(bare, 3000, '/seed/listings/open-book-apples.webp', day(1));
    // Two copies at the cheapest price: the oldest's photo.
    const tie = await work('cover-tie', 'Couverture Vanille Egale');
    await listing(tie, 2000, '/seed/listings/open-book-apples.webp', day(3));
    await listing(tie, 2000, '/seed/listings/books-stack.webp', day(1));
    const shown = new Map((await search('couverture vanille')).items.map((i) => [i.slug, i]));
    expect(shown.get(bare.slug)).toMatchObject({ photoUrl: null, minPriceXaf: 1500 });
    expect(shown.get(tie.slug)).toMatchObject({ photoUrl: '/seed/listings/books-stack.webp', minPriceXaf: 2000, shopsCount: 1 });
  });

  it('the continued list starts right after the last book shown: a book sold out meanwhile leaves no gap', async () => {
    const shop = await store('Suite Sans Trou');
    const books = await Promise.all(
      Array.from({ length: 30 }, (_, i) => createWork(prisma, { slug: `${PREFIX}keyset-${i}`, title: `Xylophone Continué ${i}`, author: 'Auteur Suite' })),
    );
    await prisma.listing.createMany({
      data: books.map((book, i) => ({ bookId: book.id, editionId: book.editionId, storeId: shop.id, priceXaf: 1000 + i * 10, condition: 'GOOD' as const, quantity: 1 })),
    });
    const first = await search('xylophone continue');
    expect(first).toMatchObject({ page: 1, total: 30 });
    expect(first.items).toHaveLength(24);
    expect(first.next).toEqual(expect.any(String));
    // Two books of the first page sell out while the reader scrolls.
    const gone = [first.items[0]!.slug, first.items[5]!.slug];
    await prisma.listing.updateMany({ where: { book: { slug: { in: gone } } }, data: { quantity: 0 } });
    const second = await search('xylophone continue', { after: first.next! });
    expect(second).toMatchObject({ page: 2, total: 28, next: null });
    // The six books after the 24th, none skipped (an offset would have skipped two).
    expect(second.items.map((i) => i.slug)).toEqual(books.slice(24).map((b) => b.slug));
    expect((await search('xylophone continue', 2)).items).toHaveLength(4);
    // A page that is exactly the last one says so: no next to ask for.
    expect((await search('xylophone continue', 2)).next).toBeNull();
  });

  it('an after that is not a next, or with a page, is refused', async () => {
    const bad = Buffer.from(JSON.stringify([1, 0, 1, 100, "x' OR 1=1"])).toString('base64url');
    for (const query of [{ q: 'oyono', after: bad }, { q: 'oyono', after: '***' }, { q: 'oyono', after: 'a'.repeat(201) }]) {
      const res = await request(app.getHttpServer()).get('/v1/search').query(query).expect(400);
      expect(['INVALID_CURSOR', 'VALIDATION_FAILED']).toContain(res.body.error.code);
    }
    const first = await search('oyono');
    expect((await request(app.getHttpServer()).get('/v1/search').query({ q: 'oyono', after: bad }).expect(400)).body.error.code).toBe('INVALID_CURSOR');
    if (first.next) {
      const both = await request(app.getHttpServer()).get('/v1/search').query({ q: 'oyono', page: 2, after: first.next }).expect(400);
      expect(both.body.error.code).toBe('INVALID_CURSOR');
    }
  });

  it('a search the database stops at its time limit answers 503, not a crash', async () => {
    const service = app.get(SearchService);
    const limit = service.statementTimeoutMs;
    service.statementTimeoutMs = 1;
    try {
      // pg_sleep in the normalisation would be cheating; a 1 ms limit stops a real search.
      const res = await request(app.getHttpServer()).get('/v1/search').query({ q: 'oyonno beyalla medalle mongoo' });
      expect(res.status).toBe(503);
      expect(res.body.error).toMatchObject({ code: 'SEARCH_TOO_SLOW', message: expect.stringMatching(/recherche/i) });
    } finally {
      service.statementTimeoutMs = limit;
    }
    await search('oyono');
  });

  describe('no-word searches answer the same from the summary (story 05-06)', () => {
    // A catalogue where every tie happens: several copies per book across shops, cities and
    // conditions, prices and publications that tie, a shop not approved, a withdrawn copy, a copy
    // fully held, one at 0, books without rayon or language. 60 books: three pages.
    beforeAll(async () => {
      const shops = [
        await store('Same Douala A', 'Akwa', 'DOUALA'),
        await store('Same Douala B', 'Bonapriso', 'DOUALA'),
        await store('Same Yaoundé', 'Bastos', 'YAOUNDE'),
        await store('Same Kribi', 'Centre', 'KRIBI'),
      ];
      const pending = await prisma.store.create({ data: { slug: `${PREFIX}same-pending`, name: 'Same Pending', district: 'Bastos', city: 'DOUALA', status: 'PENDING' } });
      const RAYONS = ['ROMANS', 'SCOLAIRE', 'JEUNESSE', null] as const;
      const CONDITIONS = ['NEW', 'LIKE_NEW', 'VERY_GOOD', 'GOOD', 'ACCEPTABLE'] as const;
      for (let i = 0; i < 60; i++) {
        const book = await createWork(prisma, {
          slug: `${PREFIX}same-${String(i).padStart(2, '0')}`,
          title: `Pareil ${i}`,
          author: 'Auteur Pareil',
          rayon: RAYONS[i % RAYONS.length]!,
          language: i % 5 === 0 ? null : i % 3 === 0 ? 'en' : 'fr',
        });
        const copies = 1 + (i % 4);
        for (let k = 0; k < copies; k++) {
          await prisma.listing.create({
            data: {
              bookId: book.id,
              editionId: book.editionId,
              storeId: shops[(i + k) % shops.length]!.id,
              // Prices tie across books (every 7th) and within a book (k = 0 and 2).
              priceXaf: 1000 + (i % 7) * 500 + (k === 1 ? 300 : 0),
              condition: CONDITIONS[(i + k * 2) % CONDITIONS.length]!,
              quantity: 1 + (k % 2),
              // Publications tie too (every 4th book, and within a book).
              createdAt: new Date(Date.UTC(2026, 10, 1 + (i % 4))),
            },
          });
        }
        if (i % 6 === 0) await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: pending.id, priceXaf: 100, condition: 'NEW', quantity: 1 } });
        if (i % 6 === 1) await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: shops[0]!.id, priceXaf: 100, condition: 'GOOD', quantity: 1, status: 'WITHDRAWN' } });
        if (i % 6 === 2) await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: shops[1]!.id, priceXaf: 100, condition: 'NEW', quantity: 2, reservedQuantity: 2 } });
        if (i % 6 === 3) await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: shops[2]!.id, priceXaf: 100, condition: 'GOOD', quantity: 0 } });
        // Two conditions of one book in one shop (the books per shop count the pair once, on its
        // lowest kept condition: `shopsOfOffers`), cheaper or dearer than its other copies.
        if (i % 6 >= 4)
          await prisma.listing.create({
            data: { bookId: book.id, editionId: book.editionId, storeId: shops[i % shops.length]!.id, priceXaf: i % 6 === 4 ? 700 : 5000, condition: CONDITIONS[(i + 3) % CONDITIONS.length]!, quantity: 1 },
          });
        // Story 15-11: every third book has a second printing, in another language or in none,
        // half of them sold by the shop of the first one too.
        if (i % 3 === 0) {
          const other = await createWork(prisma, {
            slug: `${PREFIX}same-${String(i).padStart(2, '0')}-bis`,
            title: `Pareil ${i}`,
            author: 'Auteur Pareil',
            rayon: RAYONS[(i + 1) % RAYONS.length]!,
            language: i % 9 === 0 ? 'de' : i % 2 === 0 ? 'en' : null,
          });
          await prisma.listing.create({
            data: {
              bookId: other.id,
              editionId: other.editionId,
              storeId: shops[(i + (i % 2)) % shops.length]!.id,
              priceXaf: 900 + (i % 5) * 500,
              condition: CONDITIONS[(i + 1) % CONDITIONS.length]!,
              quantity: 1,
              createdAt: new Date(Date.UTC(2026, 10, 1 + (i % 5))),
            },
          });
        }
      }
      // Review P3-5. A shop that moves city once its copies are in (the summary's offers follow
      // its trigger), and a cover tie: one book in three shops at the same price and the same
      // publication instant, the copy's id deciding (page_offers' last tie-break).
      const moved = await store('Same Moved', 'Centre', 'KRIBI');
      const tied = new Date(Date.UTC(2026, 10, 2, 12));
      for (let j = 0; j < 3; j++) {
        const book = await createWork(prisma, { slug: `${PREFIX}same-moved-${j}`, title: `Pareil déménagé ${j}`, author: 'Auteur Pareil', rayon: 'ROMANS', language: 'fr' });
        for (const storeId of j === 0 ? [moved.id, shops[0]!.id, shops[2]!.id] : [moved.id])
          await prisma.listing.create({
            data: { bookId: book.id, editionId: book.editionId, storeId, priceXaf: 2000, condition: 'GOOD', quantity: 1, createdAt: tied },
          });
      }
      await prisma.store.update({ where: { id: moved.id }, data: { city: 'LIMBE' } });
      // Story 15-12: three pairs, a French and an English title joined by an open source: in two
      // cities, one with its English copy only, one with the two copies in one shop.
      for (const [n, pair] of ['alpha', 'beta', 'gamma'].entries()) {
        const sides = [
          { side: 'fr', title: `Pareil jumeau ${pair}`, rayon: RAYONS[n]! },
          { side: 'en', title: `Pareil twin ${pair}`, rayon: RAYONS[n + 1]! },
        ];
        const made = [];
        for (const { side, title, rayon } of sides)
          made.push(await createWork(prisma, { slug: `${PREFIX}same-pair-${pair}-${side}-bis`, title, author: 'Auteur Pareil', rayon, language: side }));
        const [fr, en] = made as [(typeof made)[number], (typeof made)[number]];
        await prisma.bookTitleAlias.create({ data: { bookId: fr.id, title: `Pareil twin ${pair}`, language: 'en', source: 'OPEN_LIBRARY', sourceRef: '/books/OL1M' } });
        const works = await prisma.$queryRaw<Array<{ workId: string }>>`SELECT DISTINCT "workId" FROM "Book" WHERE "id" IN (${fr.id}::uuid, ${en.id}::uuid)`;
        expect(works, pair).toHaveLength(1);
        const copies = [
          { book: fr, store: shops[n]!, priceXaf: 1200 + n * 500, condition: CONDITIONS[n]!, quantity: n === 1 ? 0 : 1 },
          { book: en, store: shops[n === 2 ? n : n + 1]!, priceXaf: 1100 + n * 500, condition: CONDITIONS[n + 2]!, quantity: 1 },
        ];
        for (const { book, store: of, ...copy } of copies)
          await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: of.id, createdAt: new Date(Date.UTC(2026, 10, 2 + n)), ...copy } });
      }
      await prisma.$executeRaw`ANALYZE "Listing"`;
    });

    // Its second printings go with it: the tests after it count books, one per work.
    afterAll(async () => {
      app.get(SearchService).useStockSummary = true;
      const seconds = { slug: { startsWith: `${PREFIX}same-`, endsWith: '-bis' } };
      await prisma.listing.deleteMany({ where: { book: seconds } });
      await prisma.book.deleteMany({ where: seconds });
    });

    const SORTS: SearchSort[] = ['relevance', 'price-asc', 'price-desc', 'newest'];
    const FILTERS: Array<Partial<SearchFilters>> = [
      {},
      { rayon: 'ROMANS' },
      { language: 'en' },
      { city: 'DOUALA' },
      { conditions: ['GOOD', 'ACCEPTABLE'] },
      { city: 'DOUALA', conditions: ['NEW', 'VERY_GOOD'] },
      { rayon: 'SCOLAIRE', city: 'YAOUNDE' },
      // Story 15-11: a language only second printings have.
      { language: 'de' },
      { language: 'de', city: 'DOUALA', conditions: ['NEW', 'GOOD'] },
      { rayon: 'ROMANS', language: 'fr', conditions: ['LIKE_NEW'] },
      { city: 'BUEA' },
      { city: 'LIMBE' },
      { city: 'KRIBI', rayon: 'ROMANS' },
      { conditions: ['GOOD'], rayon: 'ROMANS' },
      { conditions: ['NEW', 'GOOD', 'ACCEPTABLE'], city: 'YAOUNDE', language: 'fr' },
      { conditions: ['LIKE_NEW', 'VERY_GOOD', 'GOOD', 'ACCEPTABLE'], language: 'en' },
    ];

    it.each(SORTS)('every filter, by page and by cursor, sorted by %s', async (sort) => {
      const service = app.get(SearchService);
      const both = async (from: number | ReturnType<typeof decodeCursor>, filters: Partial<SearchFilters>) => {
        const options = { filters: { ...NO_FILTERS, ...filters }, sort };
        service.useStockSummary = false;
        const copies = await service.search(null, from!, options);
        service.useStockSummary = true;
        const summary = await service.search(null, from!, options);
        expect(summary, `${JSON.stringify(filters)} ${sort} ${JSON.stringify(from)}`).toEqual(copies);
        return summary;
      };
      // The first pages by number and the last one, and the cursor walk up to its end or five pages
      // (with CI=true the p95 test's 20 000 books are still there: a full walk would be 800 pages).
      for (const filters of FILTERS) {
        const first = await both(1, filters);
        const last = Math.max(1, Math.ceil(first.total / first.pageSize));
        await both(2, filters);
        await both(last, filters);
        let next = first.next;
        for (let page = 2; next !== null && page <= 6; page++) next = (await both(decodeCursor(next), filters)).next;
        if (last <= 6) expect(next, JSON.stringify(filters)).toBeNull();
      }
    });
  
    it('story 15-14, criterion 10: every card of every list equals the search’s card and the book’s page', async () => {
      const world = pairWorld(`${PREFIX}ten-`, () => prisma);
      try {
        // On this catalogue (same-title printings, a shop not approved, held and withdrawn copies), three
        // pairs: both titles on sale, one with its English copy sold out, one with its French ones.
        const pairs = [await world.pair(), await world.pair(), await world.pair()];
        await prisma.listing.update({ where: { id: pairs[1]!.copies.english.id }, data: { quantity: 0 } });
        await prisma.listing.updateMany({ where: { bookId: pairs[2]!.fr.id }, data: { quantity: 0 } });
        const search = app.get(SearchService);
        const pages = app.get(BooksService);
        const works = (await prisma.$queryRaw<Array<{ workId: string }>>`
          SELECT DISTINCT b."workId" FROM "Book" b JOIN "WorkStockSummary" s ON s."workId" = b."workId" AND s."scope" = '*'
          WHERE b."slug" LIKE ${`${PREFIX}same-%`} OR b."slug" LIKE ${`${PREFIX}ten-%`}`).map((row) => row.workId);
        expect(works.length).toBeGreaterThan(50);
        for (const lang of ['fr', 'en'] as const) {
          // The search's card of each book of the catalogue.
          const found = new Map<string, unknown>();
          const add = (items: Array<{ slug: string }>) => items.forEach((item) => found.set(item.slug, item));
          for (const page of [1, 2, 3]) add((await search.search(readSearchQuery('pareil')!, page, { filters: NO_FILTERS, lang })).items);
          for (const pair of pairs) add((await search.search(readSearchQuery(pair.author)!, 1, { filters: NO_FILTERS, lang })).items);

          const cards = [...(await bookCardsOf(prisma, works, lang)).values()];
          expect(cards).toHaveLength(works.length);
          const home = await app.get(HomeService).home(new Date(), lang);
          const shelves = await app.get(DiscoverService).discover(new Date(), Prisma.sql`b."slug" LIKE ${`${PREFIX}%`}`, lang);
          const rail = await (pages as unknown as { readRail: (rayon: string, lang: string) => Promise<typeof cards> }).readRail('ROMANS', lang);
          const listed = [...home.arrivals.items, ...shelves.popular.map(({ badge: _, ...card }) => card), ...shelves.rayons.flatMap((r) => r.books.map(({ badge: _, ...card }) => card)), ...rail];
          for (const card of [...cards, ...listed.filter((c) => found.has(c.slug))]) {
            expect(card, `${lang} ${card.slug}`).toEqual(found.get(card.slug));
            const page = (await pages.findBookPage(card.slug, lang))!;
            const languages = [...new Set(page.offers.flatMap((o) => (o.language ? [o.language] : [])))].sort((a, b) => Number(b === lang) - Number(a === lang) || a.localeCompare(b));
            expect({ slug: page.addresses[lang], title: page.title, author: page.author, shopsCount: page.shopsCount, minPriceXaf: page.minPriceXaf, languages }).toEqual({
              slug: card.slug, title: card.title, author: card.author, shopsCount: card.shopsCount, minPriceXaf: card.minPriceXaf, languages: card.languages,
            });
            if (card.photoIsCover) expect(page.picture).toBe(card.photoUrl);
          }
          expect(listed.filter((c) => found.has(c.slug)).length).toBeGreaterThan(5);
          for (const book of home.shelf.filter((b) => found.has(b.slug))) expect(found.get(book.slug)).toMatchObject(book);
        }
      } finally {
        await world.cleanUp();
      }
    });
  });

  describe('the cover follows the language of the title (story 15-14, criterion 7)', () => {
    const world = pairWorld(`${PREFIX}cover-`, () => prisma);
    afterEach(() => world.cleanUp());

    const PHOTO = '/seed/listings/open-book-apples.webp';
    /** The pair's card, by its author, on `/lang`, with `filters`. */
    const card = async (author: string, lang: 'fr' | 'en', filters: Partial<SearchFilters> = {}) => {
      const found = await app.get(SearchService).search(readSearchQuery(author)!, 1, { filters: { ...NO_FILTERS, ...filters }, lang });
      expect(found.items).toHaveLength(1);
      return found.items[0]!;
    };

    it('the search and the live search: the cover of the title shown, although the cheapest copy is English; a filter shows its language', async () => {
      const { author, fr, en } = await world.pair();
      expect(await card(author, 'fr')).toMatchObject({ slug: fr.slug, photoUrl: fr.cover, photoIsCover: true, minPriceXaf: 2500 });
      expect(await card(author, 'en')).toMatchObject({ slug: en.slug, photoUrl: en.cover, photoIsCover: true });
      expect(await card(author, 'fr', { language: 'en' })).toMatchObject({ photoUrl: en.cover });
      const live = await app.get(SearchService).suggest(readSearchQuery(author)!, 'fr');
      expect(live.items).toEqual([expect.objectContaining({ photoUrl: fr.cover })]);
    });

    it('no cover for the title’s edition: the other language’s; no cover at all: the photo of the cheapest copy', async () => {
      const first = await world.pair({ frCover: false });
      expect(await card(first.author, 'fr')).toMatchObject({ photoUrl: first.en.cover, photoIsCover: true });
      const second = await world.pair({ frCover: false, enCover: false });
      await prisma.listing.update({ where: { id: second.copies.english.id }, data: { photoUrl: PHOTO } });
      expect(await card(second.author, 'fr')).toMatchObject({ photoUrl: PHOTO, photoIsCover: false });
    });

    it('a search with no words answers the same cover from the summaries and from the copies', async () => {
      // The newest copies of the catalogue: on the first page whatever else it holds.
      const { fr, en } = await world.pair({ createdAt: new Date(Date.now() + 3_600_000) });
      const service = app.get(SearchService);
      const read = async (lang: 'fr' | 'en', filters: Partial<SearchFilters>) =>
        (await service.search(null, 1, { filters: { ...NO_FILTERS, rayon: 'ROMANS', ...filters }, sort: 'newest', lang })).items.find((i) => i.slug === fr.slug || i.slug === en.slug);
      try {
        for (const [lang, filters, cover] of [['fr', {}, fr.cover], ['en', {}, en.cover], ['fr', { language: 'en' }, en.cover], ['fr', { city: 'YAOUNDE' }, fr.cover]] as const) {
          service.useStockSummary = true;
          const summary = await read(lang, filters);
          service.useStockSummary = false;
          const copies = await read(lang, filters);
          expect(copies, `${lang} ${JSON.stringify(filters)}`).toMatchObject({ photoUrl: cover });
          expect(summary).toEqual(copies);
        }
      } finally {
        service.useStockSummary = true;
      }
    });
  });

  describe('one result per book, all languages together (story 15-11)', () => {
    type Query = Record<string, string | number | string[] | undefined>;
    type Suggest = { total: number; items: Item[]; authors: Array<{ name: string; books: number; shops: number }> };
    // One client address per test: this block stays out of the other tests' requests a minute.
    let ip = 0;
    beforeEach(() => {
      ip += 1;
    });
    const get = (url: string, query: Query) =>
      request(app.getHttpServer()).get(url).set('x-binah-client-ip', `10.61.0.${ip}`).set('x-binah-edge', process.env.EDGE_PROXY_SECRET!).query(query).expect(200);
    const find = async (query: Query) => (await get('/v1/search', query)).body as Results;
    const suggest = async (q: string, lang?: string) => (await get('/v1/search/suggest', { q, lang })).body as Suggest;
    /** This block's own items: a search with no words also answers other files' books. */
    const mine = (results: { items: Item[] }) => results.items.filter((i) => i.slug.startsWith(`${PREFIX}w-`));

    /** A printing of a work: its own row, one edition (publisher and ISBN optional). */
    const printing = (slug: string, title: string, author: string, language: string | null, edition: { isbn?: string; publisher?: string } = {}) =>
      createWork(prisma, { slug: `${PREFIX}w-${slug}`, title, author, language, rayon: 'BD_MANGAS' }, edition);
    type Printing = Awaited<ReturnType<typeof printing>>;
    const copy = (book: Printing, storeId: string, priceXaf: number, condition: 'NEW' | 'LIKE_NEW' | 'VERY_GOOD' | 'GOOD' | 'ACCEPTABLE' = 'GOOD') =>
      prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId, priceXaf, condition, quantity: 1 } });

    let both: { id: string; slug: string };
    let second: { id: string; slug: string };
    let third: { id: string; slug: string };
    let fr: Printing;
    let en: Printing;

    beforeAll(async () => {
      // Bafang: a city no other test of this file uses, so « BD_MANGAS in Bafang » is this block's own.
      both = await store('Œuvre Deux Langues', 'Centre', 'BAFANG');
      second = await store('Œuvre Française', 'Centre', 'BAFANG');
      third = await store('Œuvre Troisième', 'Centre', 'BAFANG');
      // The English printing first: the oldest, shown when the page's language has none.
      en = await printing('deep-en', 'Profondeur Quinzaine', 'Cal Quinzaine', 'en', { publisher: 'Grandcentral Quinzaine', isbn: '9791095000006' });
      fr = await printing('deep-fr', 'Profondeur Quinzaine', 'Quinzaine, Cal', 'fr', { publisher: 'Alisio Quinzaine' });
      await copy(en, both.id, 3000, 'ACCEPTABLE');
      await copy(fr, both.id, 6000, 'NEW');
      await copy(fr, second.id, 8500, 'LIKE_NEW');
    });

    afterAll(() => {
      app.get(SearchService).useStockSummary = true;
    });

    it('criterion 1: one result, its distinct shops, its lowest price, its languages, the printing of the page', async () => {
      const onFr = await find({ q: 'profondeur quinzaine', lang: 'fr' });
      expect(onFr.total).toBe(1);
      expect(onFr.shops).toBe(2);
      expect(onFr.items).toEqual([expect.objectContaining({ slug: fr.slug, shopsCount: 2, minPriceXaf: 3000, languages: ['fr', 'en'], matchedAlias: null })]);
      const onEn = await find({ q: 'profondeur quinzaine', lang: 'en' });
      expect(onEn.items).toEqual([expect.objectContaining({ slug: en.slug, author: 'Cal Quinzaine', languages: ['en', 'fr'] })]);
      // No page language: the oldest printing gives the address, the codes in order.
      expect((await find({ q: 'profondeur quinzaine' })).items).toEqual([expect.objectContaining({ slug: en.slug, languages: ['en', 'fr'] })]);
      const later = await copy(en, third.id, 9000);
      expect((await find({ q: 'profondeur quinzaine' })).items[0]).toMatchObject({ shopsCount: 3 });
      await prisma.listing.delete({ where: { id: later.id } });
    });

    it('criterion 1: a match by one printing only (its publisher, its ISBN) counts every copy of the work', async () => {
      for (const q of ['grandcentral quinzaine', '979-10-95000-00-6', 'alisio quinzaine']) {
        const res = await find({ q, lang: 'fr' });
        expect(res.items, q).toEqual([expect.objectContaining({ slug: fr.slug, shopsCount: 2, minPriceXaf: 3000 })]);
        expect(res.total, q).toBe(1);
      }
    });

    it('criterion 2: the live search says one book and one author row; criterion 4: a shop once everywhere', async () => {
      const live = await suggest('quinzaine', 'fr');
      expect(live.total).toBe(1);
      expect(live.items).toEqual([expect.objectContaining({ slug: fr.slug, shopsCount: 2, languages: ['fr', 'en'] })]);
      // « Cal Quinzaine » and « Quinzaine, Cal » are one row, with the spelling of the oldest printing.
      expect(live.authors).toEqual([{ name: 'Cal Quinzaine', books: 1, shops: 2 }]);
      const res = await find({ q: 'quinzaine' });
      // By count, then by name: each shop holds the one book.
      expect(res.facets!.stores.map((s) => [s.slug, s.count])).toEqual([
        [both.slug, 1],
        [second.slug, 1],
      ]);
      expect(res.facets!.storesTotal).toBe(2);
      expect(res.facets!.cities.find((c) => c.value === 'BAFANG')).toEqual({ value: 'BAFANG', count: 1 });
      expect(res.facets!.languages).toEqual([
        { value: 'en', count: 1 },
        { value: 'fr', count: 1 },
      ]);
      expect(res.facets!.rayons.find((c) => c.value === 'BD_MANGAS')).toEqual({ value: 'BD_MANGAS', count: 1 });
      expect(res.facets!.conditions.map((c) => c.count)).toEqual([1, 1, 0, 0, 1]);
    });

    it.each([
      ['with words', { q: 'profondeur quinzaine' }, true],
      ['from the copies', { rayon: 'BD_MANGAS', city: 'BAFANG' }, false],
      ['from the summary', { rayon: 'BD_MANGAS', city: 'BAFANG' }, true],
    ] as Array<[string, Query, boolean]>)('criterion 5: the language filter counts that language only, %s', async (_, query, fromSummary) => {
      app.get(SearchService).useStockSummary = fromSummary;
      const french = await find({ ...query, language: 'fr', lang: 'en' });
      expect(mine(french)).toEqual([expect.objectContaining({ slug: fr.slug, shopsCount: 2, minPriceXaf: 6000, languages: ['fr'] })]);
      const english = await find({ ...query, language: 'en', lang: 'fr' });
      expect(mine(english)).toEqual([expect.objectContaining({ slug: en.slug, shopsCount: 1, minPriceXaf: 3000, languages: ['en'] })]);
      // « New » only the French printing has: in English, nothing.
      const none = await find({ ...query, language: 'en', condition: 'NEW' });
      expect(mine(none)).toEqual([]);
      // Both printings' counts stay beside the filter: it can be changed.
      expect(english.facets!.languages.find((l) => l.value === 'fr')!.count).toBeGreaterThan(0);
    });

    it('criterion 6: never two books in one result', async () => {
      const one = await printing('traction-a', 'Traction Quinzaine', 'Gabriel Quinzaine-Weinberg', 'en');
      const two = await printing('traction-b', 'Traction Quinzaine', 'Gino Wickman', 'en');
      const collectif = await printing('maths-fr', 'Algèbre Quinzaine', 'Collectif', 'fr');
      const other = await printing('maths-en', 'Algèbre Quinzaine', 'Collectif', 'en');
      const thaler = await printing('nudge-fr', 'Coup De Pouce Quinzaine', 'Thaler et Sunstein', 'fr');
      const and = await printing('nudge-en', 'Coup De Pouce Quinzaine', 'Thaler & Sunstein', 'en');
      for (const [book, price] of [[one, 1000], [two, 1100], [collectif, 1200], [other, 1300], [thaler, 1400], [and, 1500]] as const) await copy(book, third.id, price);
      expect((await find({ q: 'traction quinzaine' })).total).toBe(2);
      expect((await find({ q: 'algebre quinzaine' })).total).toBe(2);
      expect((await find({ q: 'coup de pouce quinzaine' })).total).toBe(1);
    });

    it('« Paru en … sous le titre » only when no printing of the work matched as well by its own text', async () => {
      const own = await printing('alias-en', 'Houseboy Quinzaine', 'Ferdinand Quinzaine', 'en');
      const traduit = await printing('alias-fr', 'Houseboy Quinzaine', 'Ferdinand Quinzaine', 'fr');
      await copy(own, third.id, 2000);
      await copy(traduit, third.id, 2100);
      for (const [bookId, title, language] of [[traduit.id, 'Houseboy Quinzaine Junior', 'en'], [traduit.id, 'Une Vie De Boy Quinzaine', 'de']] as const)
        await prisma.bookTitleAlias.create({ data: { bookId, title, language, source: 'OPEN_LIBRARY', sourceRef: `OL-${title}` } });
      // The English printing holds the words itself: no note, though the French one has them as another title.
      expect((await find({ q: 'houseboy quinzaine', lang: 'fr' })).items).toEqual([expect.objectContaining({ slug: traduit.slug, matchedAlias: null })]);
      // Only another title holds these words: the note names it.
      expect((await find({ q: 'une vie de boy quinzaine', lang: 'fr' })).items).toEqual([
        expect.objectContaining({ slug: traduit.slug, matchedAlias: { title: 'Une Vie De Boy Quinzaine', language: 'de' } }),
      ]);
    });

    it('no « Paru en » either when the printing that matched by its own text is not the one shown', async () => {
      // Only the English printing holds the words itself (its publisher); only the French one, shown on /fr, has them as another title.
      const own = await printing('own-en', 'Calebasse Quinzaine', 'Ada Quinzaine', 'en', { publisher: 'Maison Tamtam Quinzaine' });
      const shown = await printing('own-fr', 'Calebasse Quinzaine', 'Ada Quinzaine', 'fr');
      await copy(own, third.id, 2200);
      await copy(shown, third.id, 2300);
      await prisma.bookTitleAlias.create({ data: { bookId: shown.id, title: 'Quinzaine Tamtam Maison', language: 'de', source: 'OPEN_LIBRARY', sourceRef: 'OL-tamtam' } });
      expect((await find({ q: 'maison tamtam quinzaine', lang: 'fr' })).items).toEqual([expect.objectContaining({ slug: shown.slug, matchedAlias: null })]);
    });

    it('a shop’s own list keeps one card per copy, each with its printing', async () => {
      const res = (await get('/v1/search/copies', { q: 'profondeur quinzaine', store: both.slug })).body as { items: unknown[] };
      const items = res.items as unknown as Array<{ priceXaf: number; book: { slug: string; author: string } }>;
      expect(items.map((i) => [i.book.slug, i.priceXaf]).sort()).toEqual([
        [en.slug, 3000],
        [fr.slug, 6000],
      ]);
    });

    it('criterion 2: 30 works, 10 of them in two printings: 30 results, each once by page and by cursor in every sort', async () => {
      const books: Printing[] = [];
      for (let i = 0; i < 30; i++) {
        const title = `Trentaine Quinzaine ${String(i).padStart(2, '0')}`;
        books.push(await printing(`t${i}-fr`, title, 'Auteur Trentaine', 'fr'));
        if (i % 3 === 0) books.push(await printing(`t${i}-en`, title, 'Auteur Trentaine', 'en'));
      }
      await prisma.listing.createMany({
        data: books.map((b, i) => ({
          bookId: b.id, editionId: b.editionId, storeId: [both, second, third][i % 3]!.id, priceXaf: 1000 + (i % 7) * 100, condition: 'GOOD' as const,
          quantity: 1, createdAt: new Date(Date.UTC(2026, 10, 1 + (i % 5))),
        })),
      });
      for (const sort of ['relevance', 'price-asc', 'price-desc', 'newest']) {
        const first = await find({ q: 'trentaine quinzaine', sort });
        const byPage = await find({ q: 'trentaine quinzaine', sort, page: 2 });
        const byCursor = await find({ q: 'trentaine quinzaine', sort, after: first.next! });
        expect(first.total, sort).toBe(30);
        expect(byPage.items, sort).toHaveLength(6);
        expect(byCursor.items, sort).toEqual(byPage.items);
        const titles = [...first.items, ...byCursor.items].map((i) => i.title);
        expect(new Set(titles).size, sort).toBe(30);
      }
      expect((await suggest('trentaine')).authors).toEqual([{ name: 'Auteur Trentaine', books: 30, shops: 3 }]);
    });
  });

  describe('filters, facets and sort (story 06-02)', () => {
    type Query = Record<string, string | number | string[] | undefined>;
    const find = async (query: Query) => (await request(app.getHttpServer()).get('/v1/search').query(query).expect(200)).body as Results;
    const refusal = async (query: Query) => (await request(app.getHttpServer()).get('/v1/search').query(query).expect(400)).body.error as { code: string; message: string };
    const counts = (list: Count[]) => Object.fromEntries(list.map((c) => [c.value, c.count]));
    let yaounde: { id: string; slug: string };
    let douala: { slug: string };

    beforeAll(async () => {
      const a = await store('Filtre Yaoundé', 'Bastos', 'YAOUNDE');
      const b = await store('Filtre Douala', 'Akwa', 'DOUALA');
      yaounde = a;
      douala = b;
      const roman = await createWork(prisma, { slug: `${PREFIX}zephyrin-un`, title: 'Zéphyrin Filtré Un', author: 'Auteur Facette', rayon: 'ROMANS' });
      const school = await createWork(prisma, { slug: `${PREFIX}zephyrin-deux`, title: 'Zéphyrin Filtré Deux', author: 'Auteur Facette', rayon: 'SCOLAIRE', language: 'en' });
      const copy = (
        { id: bookId, editionId }: { id: string; editionId: string },
        storeId: string,
        priceXaf: number,
        condition: 'NEW' | 'LIKE_NEW' | 'VERY_GOOD' | 'GOOD' | 'ACCEPTABLE',
        quantity = 1,
      ) => prisma.listing.create({ data: { bookId, editionId, storeId, priceXaf, condition, quantity } });
      await copy(roman, a.id, 4000, 'NEW');
      await copy(roman, a.id, 2500, 'VERY_GOOD');
      await copy(roman, b.id, 3000, 'GOOD');
      await copy(roman, b.id, 1500, 'ACCEPTABLE');
      await copy(school, a.id, 2800, 'LIKE_NEW');
      await copy(school, b.id, 3500, 'VERY_GOOD');
      await copy(school, a.id, 900, 'GOOD', 0); // sold out: never counted
    });

    it('conditions and price filter, facets keep the other filters', async () => {
      const res = await find({ q: 'zephyrin filtre', condition: ['VERY_GOOD', 'GOOD'], priceMax: 3000 });
      // One book: its very good copy at 2 500 F (Yaoundé) and its good one at 3 000 F (Douala).
      expect(res.items.map((i) => [i.slug, i.shopsCount, i.minPriceXaf])).toEqual([[`${PREFIX}zephyrin-un`, 2, 2500]]);
      expect(res).toMatchObject({ query: 'zephyrin filtre', total: 1, shops: 2 });
      // Each family counted in books with the OTHER filters applied: every condition at 3 000 F or less,
      // shown even at 0 (the reader sees why), in the brief's order.
      expect(res.facets!.conditions).toEqual([
        { value: 'NEW', count: 0 },
        { value: 'LIKE_NEW', count: 1 },
        { value: 'VERY_GOOD', count: 1 },
        { value: 'GOOD', count: 1 },
        { value: 'ACCEPTABLE', count: 1 },
      ]);
      // The price range of the copies the other filters leave, so the slider can widen again.
      expect(res.facets!.price).toEqual({ min: 2500, max: 3500 });
      expect(counts(res.facets!.rayons)).toEqual({ ROMANS: 1, SCOLAIRE: 0, JEUNESSE: 0, BUSINESS: 0, BD_MANGAS: 0, RELIGION: 0, ESSAIS: 0 });
      // Every launch city, in their order, a city without a copy at 0.
      expect(res.facets!.cities.map((c) => c.value)).toEqual(['DOUALA', 'YAOUNDE', 'KRIBI', 'LIMBE', 'BUEA', 'BAFANG', 'BAFOUSSAM']);
      expect(counts(res.facets!.cities)).toEqual({ YAOUNDE: 1, DOUALA: 1, KRIBI: 0, LIMBE: 0, BUEA: 0, BAFANG: 0, BAFOUSSAM: 0 });
      expect(counts(res.facets!.languages)).toEqual({ fr: 1, en: 0 });
      expect(res.facets!.stores).toEqual([
        { slug: douala.slug, name: 'Filtre Douala', count: 1 },
        { slug: yaounde.slug, name: 'Filtre Yaoundé', count: 1 },
      ]);

      // Each other family narrows on its own; a family's own filter never narrows its own counts.
      const inDouala = await find({ q: 'zephyrin filtre', city: 'DOUALA' });
      // Each card counts only the Douala copies: the novel's 1 500 F one, the school book's 3 500 F one.
      expect(inDouala.items.map((i) => [i.slug, i.shopsCount, i.minPriceXaf])).toEqual([
        [`${PREFIX}zephyrin-un`, 1, 1500],
        [`${PREFIX}zephyrin-deux`, 1, 3500],
      ]);
      expect(counts(inDouala.facets!.cities)).toEqual({ YAOUNDE: 2, DOUALA: 2, KRIBI: 0, LIMBE: 0, BUEA: 0, BAFANG: 0, BAFOUSSAM: 0 });
      const english = await find({ q: 'zephyrin filtre', language: 'en' });
      expect(english.items.map((i) => [i.slug, i.shopsCount, i.minPriceXaf])).toEqual([[`${PREFIX}zephyrin-deux`, 2, 2800]]);
      // The language family is counted without the language filter (review 06-02, P2-1).
      expect(counts(english.facets!.languages)).toEqual({ fr: 1, en: 1 });
      const oneShop = await find({ q: 'zephyrin filtre', store: yaounde.slug, rayon: 'ROMANS' });
      expect(oneShop.items.map((i) => [i.shopsCount, i.minPriceXaf])).toEqual([[1, 2500]]);
      // The rayons under the shop, without the rayon filter: that shop's school book still counts.
      expect(counts(oneShop.facets!.rayons)).toMatchObject({ ROMANS: 1, SCOLAIRE: 1 });
      // The cities under a shop: what that shop has, in its city.
      expect(counts(oneShop.facets!.cities)).toEqual({ YAOUNDE: 1, DOUALA: 0, KRIBI: 0, LIMBE: 0, BUEA: 0, BAFANG: 0, BAFOUSSAM: 0 });
      expect(counts((await find({ q: 'zephyrin filtre', store: douala.slug })).facets!.cities)).toEqual({ YAOUNDE: 0, DOUALA: 2, KRIBI: 0, LIMBE: 0, BUEA: 0, BAFANG: 0, BAFOUSSAM: 0 });
      // A single result: its price is the whole range.
      const single = await find({ q: 'zephyrin filtre', condition: 'NEW' });
      expect(single.total).toBe(1);
      expect(single.facets!.price).toEqual({ min: 4000, max: 4000 });
      expect((await find({ q: 'zephyrin filtre', condition: 'ACCEPTABLE', city: 'DOUALA' })).facets!.price).toEqual({ min: 1500, max: 1500 });
    });

    it('filters narrow the offers a card counts (story 04-10)', async () => {
      // « Zéphyrin Filtré Un » is at two shops, 1 500 to 4 000 F; only its 4 000 F copy is new.
      const all = await find({ q: 'zephyrin filtre' });
      expect(all.items.find((i) => i.slug === `${PREFIX}zephyrin-un`)).toMatchObject({ shopsCount: 2, minPriceXaf: 1500 });
      const fresh = await find({ q: 'zephyrin filtre', condition: 'NEW' });
      expect(fresh.items).toEqual([
        { slug: `${PREFIX}zephyrin-un`, title: 'Zéphyrin Filtré Un', author: 'Auteur Facette', photoUrl: null, photoIsCover: false, shopsCount: 1, minPriceXaf: 4000, languages: ['fr'], titleLanguage: 'fr', matchedAlias: null },
      ]);
      expect(fresh).toMatchObject({ total: 1, shops: 1 });
      // The condition facet counts books: the novel has a copy in four conditions, the school book in two;
      // two copies in one condition (very good: one of each book) count two books, not two copies of one.
      expect(counts(fresh.facets!.conditions)).toEqual({ NEW: 1, LIKE_NEW: 1, VERY_GOOD: 2, GOOD: 1, ACCEPTABLE: 1 });
      expect(counts(fresh.facets!.rayons)).toMatchObject({ ROMANS: 1, SCOLAIRE: 0 });
      // A book whose only kept copy a filter removes has no card at all (no card at zero).
      expect((await find({ q: 'zephyrin filtre', condition: 'NEW', city: 'DOUALA' }))).toMatchObject({ total: 0, items: [] });
      // The price range stays over copies: every copy every other filter keeps.
      expect(all.facets!.price).toEqual({ min: 1500, max: 4000 });
    });

    it('a book without genre or language (story 04-07) is counted under no rayon or language, and left out by those filters', async () => {
      const bare = await createWork(prisma, { slug: `${PREFIX}zephyrin-nu`, title: 'Zéphyrin Filtré Nu', author: 'Auteur Facette', rayon: null, language: null });
      await prisma.listing.create({ data: { bookId: bare.id, editionId: bare.editionId, storeId: yaounde.id, priceXaf: 2000, condition: 'GOOD', quantity: 1 } });
      try {
        const all = await find({ q: 'zephyrin filtre' });
        expect(all.items.map((i) => i.slug)).toContain(`${PREFIX}zephyrin-nu`);
        // 3 books in stock, the bare one included; the rayons and languages add up to 2: it is in none.
        expect(all.total).toBe(3);
        expect(counts(all.facets!.rayons)).toEqual({ ROMANS: 1, SCOLAIRE: 1, JEUNESSE: 0, BUSINESS: 0, BD_MANGAS: 0, RELIGION: 0, ESSAIS: 0 });
        expect(counts(all.facets!.languages)).toEqual({ fr: 1, en: 1 });
        expect(all.facets!.languages.every((l) => typeof l.value === 'string')).toBe(true);
        // Its condition still counts.
        expect(counts(all.facets!.conditions)).toMatchObject({ GOOD: 2 });
        expect((await find({ q: 'zephyrin filtre', rayon: 'ROMANS' })).items.map((i) => i.slug)).not.toContain(`${PREFIX}zephyrin-nu`);
        expect((await find({ q: 'zephyrin filtre', language: 'fr' })).items.map((i) => i.slug)).not.toContain(`${PREFIX}zephyrin-nu`);
      } finally {
        await prisma.listing.deleteMany({ where: { bookId: bare.id } });
        await prisma.book.delete({ where: { id: bare.id } });
      }
    });

    it('a launch city past the first two (Kribi): its copies only, counted in the city facet', async () => {
      const kribi = await store('Filtre Kribi', 'Centre', 'KRIBI');
      const bafoussam = await store('Filtre Bafoussam', 'Tamdja', 'BAFOUSSAM');
      const book = await createWork(prisma, { slug: `${PREFIX}ondine`, title: 'Ondine Balnéaire', author: 'Auteur Côte' });
      await prisma.listing.createMany({
        data: [
          { bookId: book.id, editionId: book.editionId, storeId: kribi.id, priceXaf: 2000, condition: 'GOOD', quantity: 1 },
          { bookId: book.id, editionId: book.editionId, storeId: kribi.id, priceXaf: 2500, condition: 'NEW', quantity: 1 },
          { bookId: book.id, editionId: book.editionId, storeId: bafoussam.id, priceXaf: 3000, condition: 'GOOD', quantity: 1 },
        ],
      });

      const inKribi = await find({ q: 'ondine balneaire', city: 'KRIBI' });
      // The book once, counted over its two Kribi copies (one shop), not the Bafoussam one.
      expect(inKribi.total).toBe(1);
      expect(inKribi.items.map((i) => [i.shopsCount, i.minPriceXaf])).toEqual([[1, 2000]]);
      expect(counts(inKribi.facets!.cities)).toEqual({ DOUALA: 0, YAOUNDE: 0, KRIBI: 1, LIMBE: 0, BUEA: 0, BAFANG: 0, BAFOUSSAM: 1 });
      // A city with no copy of it: nothing, not an error.
      expect(await find({ q: 'ondine balneaire', city: 'LIMBE' })).toMatchObject({ total: 0, items: [] });
    });

    it('a book in two shops of one city counts once in that city, and once in each shop (review P2-2)', async () => {
      const akwa = await store('Deux Akwa', 'Akwa', 'DOUALA');
      const bonapriso = await store('Deux Bonapriso', 'Bonapriso', 'DOUALA');
      const book = await createWork(prisma, { slug: `${PREFIX}ysolde`, title: 'Ysolde Littorale', author: 'Auteur Wouri' });
      await prisma.listing.createMany({
        data: [
          // Two copies at Akwa (two conditions), one at Bonapriso: three copies, two shops, one city.
          { bookId: book.id, editionId: book.editionId, storeId: akwa.id, priceXaf: 2000, condition: 'GOOD', quantity: 1 },
          { bookId: book.id, editionId: book.editionId, storeId: akwa.id, priceXaf: 3000, condition: 'NEW', quantity: 2 },
          { bookId: book.id, editionId: book.editionId, storeId: bonapriso.id, priceXaf: 2500, condition: 'GOOD', quantity: 1 },
        ],
      });

      // At the service: the file's HTTP calls already sit near the route's 120 a minute.
      const filtered: Array<Partial<SearchFilters>> = [{}, { city: 'DOUALA' }, { conditions: ['GOOD'] }];
      for (const filters of filtered) {
        const res = await app.get(SearchService).search(readSearchQuery('ysolde littorale')!, 1, { filters: { ...NO_FILTERS, ...filters } });
        const label = JSON.stringify(filters);
        expect(res, label).toMatchObject({ total: 1, shops: 2 });
        expect(res.items.map((i) => [i.shopsCount, i.minPriceXaf]), label).toEqual([[2, 2000]]);
        expect(counts(res.facets!.cities), label).toEqual({ DOUALA: 1, YAOUNDE: 0, KRIBI: 0, LIMBE: 0, BUEA: 0, BAFANG: 0, BAFOUSSAM: 0 });
        expect(res.facets!.stores.map((s) => [s.name, s.count]), label).toEqual([['Deux Akwa', 1], ['Deux Bonapriso', 1]]);
        expect(res.facets!.storesTotal, label).toBe(2);
      }
    });

    it('an unknown shop leaves no result, not an error; nothing matches, the facets still answer', async () => {
      const res = await find({ q: 'zephyrin filtre', store: `${PREFIX}nulle-part` });
      expect(res).toMatchObject({ total: 0, items: [], next: null });
      expect(counts(res.facets!.conditions)).toMatchObject({ NEW: 0, VERY_GOOD: 0 });
      // The shop family is counted without the shop filter: both shops, with what they have.
      expect(res.facets!.stores.map((s) => s.count)).toEqual([2, 2]);
    });

    it('rayon alone, nothing at all refused', async () => {
      const res = await find({ rayon: 'SCOLAIRE' });
      expect(res.query).toBeNull();
      expect(res.total).toBeGreaterThan(0);
      const books = await prisma.book.findMany({
        where: { slug: { in: res.items.map((i) => i.slug) }, rayon: 'SCOLAIRE', listings: { some: { quantity: { gt: 0 } } } },
        select: { slug: true },
      });
      expect(books).toHaveLength(res.items.length);
      // The first page may hold only perf books (they share the rayon): find the seed's book with a
      // second filter, still without words. Its sold-out copy stays out.
      const inShop = await find({ rayon: 'SCOLAIRE', store: yaounde.slug });
      expect(inShop.query).toBeNull();
      expect(inShop.items.map((i) => [i.slug, i.minPriceXaf])).toEqual([[`${PREFIX}zephyrin-deux`, 2800]]);
      // Every school work with a copy in stock, the seed's included: one result per book (story
      // 15-11), however many printings it has. Raw SQL: Prisma does not filter on the work's columns.
      const [inStock] = await prisma.$queryRaw<Array<{ works: number }>>`
        SELECT count(DISTINCT b."workId")::int AS "works" FROM "Book" b
        WHERE b."workRayon" = 'SCOLAIRE' AND EXISTS (SELECT 1 FROM "Listing" l WHERE l."bookId" = b."id" AND l."quantity" > 0)`;
      expect(res.total).toBe(inStock!.works);

      for (const query of [{}, { sort: 'price-asc' }, { q: '   ' }]) {
        const error = await refusal(query);
        expect(error.code, JSON.stringify(query)).toBe('INVALID_QUERY');
      }
    });

    it('the shop facet: the 30 shops with the most books, the chosen one too, and how many there are (review 06-02, P2-2)', async () => {
      const book = await createWork(prisma, { slug: `${PREFIX}ombelline`, title: 'Ombelline Cappée', author: 'Auteur Cap' });
      const second = await createWork(prisma, { slug: `${PREFIX}ombelline-bis`, title: 'Ombelline Cappée Bis', author: 'Auteur Cap' });
      // 32 shops, alternating cities; every shop has the first book (twice in the first two shops),
      // and the first five the second book too.
      const shops = [];
      for (let k = 0; k < 32; k++) shops.push(await store(`Cap ${String(k).padStart(2, '0')}`, 'Centre', k % 2 === 0 ? 'YAOUNDE' : 'DOUALA'));
      const copy = (b: { id: string; editionId: string }, storeId: string) => ({ bookId: b.id, editionId: b.editionId, storeId, priceXaf: 2000, condition: 'GOOD' as const, quantity: 1 });
      await prisma.listing.createMany({
        data: shops.flatMap((shop, k) => [
          ...Array.from({ length: k < 2 ? 2 : 1 }, () => copy(book, shop.id)),
          ...(k < 5 ? [copy(second, shop.id)] : []),
        ]),
      });

      const res = await find({ q: 'ombelline' });
      expect(res.total).toBe(2);
      expect(res.facets!.storesTotal).toBe(32);
      // The most books first (two copies of one book count one), then by name; the last two (« Cap 30 », « Cap 31 ») are left out.
      expect(res.facets!.stores).toHaveLength(30);
      expect(res.facets!.stores.slice(0, 5).map((s) => [s.name, s.count])).toEqual(
        ['00', '01', '02', '03', '04'].map((n) => [`Cap ${n}`, 2]),
      );
      expect(res.facets!.stores.map((s) => s.name)).not.toContain('Cap 30');
      // The cities count books, from every shop, those left out of the list included: a book in
      // sixteen Yaoundé shops counts once there.
      expect(counts(res.facets!.cities)).toEqual({ YAOUNDE: 2, DOUALA: 2, KRIBI: 0, LIMBE: 0, BUEA: 0, BAFANG: 0, BAFOUSSAM: 0 });

      // A chosen shop is always listed, even past the 30.
      const chosen = await find({ q: 'ombelline', store: `${PREFIX}cap-31` });
      expect(chosen.facets!.stores).toHaveLength(31);
      expect(chosen.facets!.stores.slice(0, 2).map((s) => [s.name, s.count])).toEqual([['Cap 00', 2], ['Cap 01', 2]]);
      expect(chosen.facets!.stores.find((s) => s.slug === `${PREFIX}cap-31`)).toEqual({ slug: `${PREFIX}cap-31`, name: 'Cap 31', count: 1 });
      expect(counts(chosen.facets!.cities)).toEqual({ YAOUNDE: 0, DOUALA: 1, KRIBI: 0, LIMBE: 0, BUEA: 0, BAFANG: 0, BAFOUSSAM: 0 });
      // A shop with no copy here, chosen: listed at 0, never counted in the total.
      const empty = await find({ q: 'ombelline', store: yaounde.slug });
      expect(empty.facets!.stores.find((s) => s.slug === yaounde.slug)).toEqual({ slug: yaounde.slug, name: 'Filtre Yaoundé', count: 0 });
      expect(empty.facets!.storesTotal).toBe(32);
    });

    it('the contract states the shop slug\'s pattern and the shop facet\'s cap (review 06-02, P3-6, P2-2)', () => {
      const document = buildOpenApiDocument(app) as {
        paths: Record<string, { get: { parameters: Array<{ name: string; schema: { pattern?: string } }> } }>;
        components: { schemas: Record<string, { required?: string[]; properties: Record<string, unknown> }> };
      };
      const store = document.paths['/v1/search']!.get.parameters.find((p) => p.name === 'store');
      expect(store?.schema.pattern).toBe('^[a-z0-9-]+$');
      expect(document.components.schemas.SearchFacetsDto!.required).toContain('storesTotal');
    });

    it('price bounds at the edges (review 06-02, P3-2)', async () => {
      // Both bounds inclusive: a minimum equal to the maximum keeps that price.
      expect((await find({ q: 'zephyrin filtre', priceMin: 2500, priceMax: 2500 })).items.map((i) => i.minPriceXaf)).toEqual([2500]);
      // A minimum alone (each book « dès » its cheapest copy in range), a maximum alone, and the highest maximum there is.
      expect((await find({ q: 'zephyrin filtre', priceMin: 3000, sort: 'price-asc' })).items.map((i) => i.minPriceXaf)).toEqual([3000, 3500]);
      expect((await find({ q: 'zephyrin filtre', priceMax: 1500 })).items.map((i) => i.minPriceXaf)).toEqual([1500]);
      expect((await find({ q: 'zephyrin filtre', priceMax: 100_000_000 })).total).toBe(2);
      expect((await refusal({ q: 'zephyrin filtre', priceMax: 100_000_001 })).code).toBe('INVALID_FILTER');
      // A price given twice: refused, and the message says why (P3-9).
      const twice = await refusal({ q: 'zephyrin filtre', priceMin: ['1000', '2000'] });
      expect(twice).toMatchObject({ code: 'INVALID_FILTER', message: expect.stringMatching(/une seule fois/) });
    });

    it('unknown condition and inverted price range refused', async () => {
      for (const query of [
        { q: 'oyono', condition: 'MINT' },
        { q: 'oyono', condition: ['NEW', 'MINT'] },
        { condition: 'MINT' },
        { q: 'oyono', priceMin: 5000, priceMax: 1000 },
        { q: 'oyono', priceMax: 'trois mille' },
        { q: 'oyono', rayon: 'POESIE' },
        { q: 'oyono', sort: 'price' },
        { q: 'oyono', city: ['YAOUNDE', 'DOUALA'] },
        { q: 'oyono', city: 'GAROUA' },
        { q: 'oyono', city: 'Kribi' },
      ]) {
        const error = await refusal(query);
        expect(error.code, JSON.stringify(query)).toBe('INVALID_FILTER');
        expect(error.message, JSON.stringify(query)).toMatch(/filtre|prix/);
      }
      // A bracketed field is not read as an object: it is an unknown field.
      expect((await refusal({ q: 'oyono', 'store[slug]': 'page-237' })).code).toBe('VALIDATION_FAILED');
    });

    it('every sort across pages, by lowest price and by newest copy', async () => {
      const shop = await store('Tri Prix');
      const other = await store('Tri Prix Bis');
      // 30 books, one or two copies each, prices out of order and some equal (the book id breaks those ties).
      const books = await Promise.all(
        Array.from({ length: 30 }, (_, i) => createWork(prisma, { slug: `${PREFIX}tri-${i}`, title: `Quenouille Triée ${i}`, author: 'Auteur Tri' })),
      );
      await prisma.listing.createMany({
        data: books.flatMap((book, i) => [
          {
            bookId: book.id, editionId: book.editionId, storeId: shop.id,
            priceXaf: 1000 + ((i * 7) % 13) * 250, condition: 'GOOD' as const, quantity: 1,
            // Ten publication times, three books each: ties across the page boundary (review 06-02, P3-3).
            createdAt: new Date(Date.UTC(2026, 10, 1, 0, Math.floor(((i * 11) % 30) / 3))),
          },
          // Every third book has a dearer, older copy elsewhere: it never sets the price nor the date.
          ...(i % 3 === 0
            ? [{ bookId: book.id, editionId: book.editionId, storeId: other.id, priceXaf: 9000, condition: 'NEW' as const, quantity: 1, createdAt: new Date(Date.UTC(2026, 9, 1)) }]
            : []),
        ]),
      });
      const all = async (sort: string) => {
        const first = await find({ q: 'quenouille', sort });
        expect(first.items).toHaveLength(24);
        expect(first.facets).not.toBeNull();
        const second = (await request(app.getHttpServer()).get('/v1/search').query({ q: 'quenouille', sort, after: first.next! }).expect(200)).body as Results;
        expect(second).toMatchObject({ page: 2, next: null });
        // Facets are the address's: a continued page does not count them again.
        expect(second.facets).toBeNull();
        const items = [...first.items, ...second.items];
        expect(new Set(items.map((i) => i.slug)).size).toBe(30);
        return items;
      };
      const ascending = (await all('price-asc')).map((i) => i.minPriceXaf);
      expect(ascending).toEqual([...ascending].sort((x, y) => x - y));
      const descending = (await all('price-desc')).map((i) => i.minPriceXaf);
      expect(descending).toEqual([...descending].sort((x, y) => y - x));
      expect(Math.max(...descending)).toBeLessThan(9000);
      const newest = await all('newest');
      const ids = new Map(books.map((b) => [b.slug, b.id]));
      const created = await prisma.listing.groupBy({ by: ['bookId'], where: { bookId: { in: books.map((b) => b.id) } }, _max: { createdAt: true } });
      const at = new Map(created.map((l) => [l.bookId, l._max.createdAt!.getTime()]));
      // Newest copy first; within a publication time, the book id ascending: the order the cursor continues.
      const keys = newest.map((i) => [at.get(ids.get(i.slug)!)!, ids.get(i.slug)!] as const);
      expect(keys).toEqual([...keys].sort((x, y) => y[0] - x[0] || (x[1] < y[1] ? -1 : 1)));

      // A continued page keeps the filters (review 06-02, P3-2): 28 books from 1 250 F, in two pages:
      // 27 whose cheap copy is in range, and book 0, whose 1 000 F copy is not but its 9 000 F one is
      // (its card then reads « dès 9 000 F »: the price follows the filters).
      const fromPrice = await find({ q: 'quenouille', sort: 'price-asc', priceMin: 1250 });
      expect(fromPrice).toMatchObject({ total: 28 });
      const rest = await find({ q: 'quenouille', sort: 'price-asc', priceMin: 1250, after: fromPrice.next! });
      expect(rest.items).toHaveLength(4);
      expect(rest.items.at(-1)).toMatchObject({ slug: `${PREFIX}tri-0`, minPriceXaf: 9000 });
      const filteredPrices = [...fromPrice.items, ...rest.items].map((i) => i.minPriceXaf);
      expect(filteredPrices.every((p) => p >= 1250)).toBe(true);
      expect(filteredPrices).toEqual([...filteredPrices].sort((x, y) => x - y));

      // A cursor belongs to its search: under other filters or other words it is refused (P3-4).
      expect((await refusal({ q: 'quenouille', sort: 'price-asc', priceMin: 2000, after: fromPrice.next! })).code).toBe('INVALID_CURSOR');
      expect((await refusal({ q: 'quenouille', sort: 'price-asc', after: fromPrice.next! })).code).toBe('INVALID_CURSOR');
      expect((await refusal({ q: 'quenouille triee', sort: 'price-asc', priceMin: 1250, after: fromPrice.next! })).code).toBe('INVALID_CURSOR');
      // The same search in other case or accents is the same search.
      expect((await find({ q: 'QUENOUILLE', sort: 'price-asc', priceMin: 1250, after: fromPrice.next! })).items).toHaveLength(4);

      // A cursor continues the order it was made for, never another one.
      const first = await find({ q: 'quenouille', sort: 'price-asc' });
      const mixed = await refusal({ q: 'quenouille', sort: 'price-desc', after: first.next! });
      expect(mixed.code).toBe('INVALID_CURSOR');
      expect((await refusal({ q: 'quenouille', after: first.next! })).code).toBe('INVALID_CURSOR');
    });
  });

  describe('GET /v1/search/suggest', () => {
    type Suggest = { query: string; total: number; items: Item[]; authors: Array<{ name: string; books: number; shops: number }> };
    const suggest = async (q: string) =>
      (await request(app.getHttpServer()).get('/v1/search/suggest').query({ q }).expect(200)).body as Suggest;

    it('suggest returns 4 books, 2 authors, total; one character refused', async () => {
      // Two authors whose names hold « Zorvak », and a third book whose title does: three shops.
      const shops = [await store('Suggest Un'), await store('Suggest Deux'), await store('Suggest Trois')];
      const titles = ['Premier Fleuve', 'Second Fleuve', 'Troisième Fleuve', 'Quatrième Fleuve'];
      for (const [n, title] of titles.entries()) {
        const book = await createWork(prisma, { slug: `${PREFIX}suggest-${n}`, title, author: 'Amina Zorvakian' });
        for (const shop of shops.slice(0, n === 0 ? 3 : 1))
          await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: shop.id, priceXaf: 1000 + n * 100, condition: 'GOOD', quantity: 1 } });
      }
      const other = await createWork(prisma, { slug: `${PREFIX}suggest-other`, title: 'Le Cinquième Pont', author: 'Pierre Zorvak' });
      await prisma.listing.create({ data: { bookId: other.id, editionId: other.editionId, storeId: shops[1]!.id, priceXaf: 900, condition: 'NEW', quantity: 2 } });
      const titled = await createWork(prisma, { slug: `${PREFIX}suggest-titled`, title: 'Zorvak le Grand', author: 'Personne Autre' });
      await prisma.listing.create({ data: { bookId: titled.id, editionId: titled.editionId, storeId: shops[2]!.id, priceXaf: 800, condition: 'NEW', quantity: 1 } });
      // Sold out: never counted, for the copies nor the authors.
      const gone = await createWork(prisma, { slug: `${PREFIX}suggest-gone`, title: 'Fleuve Épuisé', author: 'Jean Zorvakis' });
      await prisma.listing.create({ data: { bookId: gone.id, editionId: gone.editionId, storeId: shops[0]!.id, priceXaf: 500, condition: 'GOOD', quantity: 0 } });

      const full = await search('zorvak');
      const live = await suggest('  ZORVAK ');
      expect(live.query).toBe('ZORVAK');
      expect(live.total).toBe(full.total);
      // Six books (one of them at three shops), counted as books, as the full search counts them.
      expect(full.total).toBe(6);
      // The full search's first four books, in its order, as its items: each book once.
      expect(live.items).toEqual(full.items.slice(0, 4));
      expect(new Set(live.items.map((i) => i.slug)).size).toBe(live.items.length);
      expect(full.items.find((i) => i.title === 'Premier Fleuve')).toMatchObject({ shopsCount: 3, minPriceXaf: 1000 });
      expect(live.authors).toEqual([
        { name: 'Amina Zorvakian', books: 4, shops: 3 },
        { name: 'Pierre Zorvak', books: 1, shops: 1 },
      ]);
      // Small payload: no facets, no paging.
      expect(Object.keys(live).sort()).toEqual(['authors', 'items', 'query', 'total']);

      // Two characters are enough: word starts, as the search reads them.
      const two = await suggest('zo');
      expect(two.items.length).toBeLessThanOrEqual(4);
      expect(two.authors.length).toBeLessThanOrEqual(2);
      expect(two.total).toBe((await search('zo')).total);

      // A word of the title only: books, no author row.
      const title = await suggest('fleuve');
      expect(title.items.length).toBe(4);
      expect(title.authors).toEqual([]);

      for (const q of ['m', ' m ', '', 'a'.repeat(101)]) {
        const res = await request(app.getHttpServer()).get('/v1/search/suggest').query({ q }).expect(400);
        expect(res.body.error).toMatchObject({ code: 'INVALID_QUERY', message: expect.stringMatching(/entre 2 et 100/) });
      }
      expect((await request(app.getHttpServer()).get('/v1/search/suggest').expect(400)).body.error.code).toBe('INVALID_QUERY');
      expect((await request(app.getHttpServer()).get('/v1/search/suggest').query({ q: 'mo', page: 2 }).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    });

    it('a control character is refused (a NUL byte was a 500 and a server error log)', async () => {
      for (const q of ['ab\u0000', 'mongo\u0000beti', 'ab\u001f']) {
        const res = await request(app.getHttpServer()).get('/v1/search/suggest').query({ q }).expect(400);
        expect(res.body.error.code).toBe('INVALID_QUERY');
      }
    });

    it('an answer may be reused for 30 s by the browser and shared caches; a refusal is not', async () => {
      const ok = await request(app.getHttpServer()).get('/v1/search/suggest').query({ q: 'zorvak' }).expect(200);
      expect(ok.headers['cache-control']).toBe('public, max-age=30, s-maxage=30');
      const refused = await request(app.getHttpServer()).get('/v1/search/suggest').query({ q: 'm' }).expect(400);
      expect(refused.headers['cache-control'] ?? '').not.toMatch(/public|max-age/);
    });

    it('a suggestion the database stops at its own short limit answers 503, not a crash', async () => {
      const service = app.get(SearchService);
      expect(service.suggestTimeoutMs).toBeLessThan(service.statementTimeoutMs);
      const limit = service.suggestTimeoutMs;
      service.suggestTimeoutMs = 1;
      try {
        const res = await request(app.getHttpServer()).get('/v1/search/suggest').query({ q: 'oyonno beyalla medalle mongoo' });
        expect(res.status).toBe(503);
        expect(res.body.error).toMatchObject({ code: 'SEARCH_TOO_SLOW', message: expect.stringMatching(/recherche/i) });
        expect(res.headers['cache-control'] ?? '').not.toMatch(/public|max-age/);
      } finally {
        service.suggestTimeoutMs = limit;
      }
      await suggest('zorvak');
    });

    it('an author row is a name: digits of an ISBN never make one', async () => {
      const shop = await store('Suggest Isbn');
      const book = await createWork(prisma, { slug: `${PREFIX}suggest-isbn`, title: 'Le Livre Chiffré', author: 'Awa Ndiaye' }, { isbn: '9780000009771' });
      await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: shop.id, priceXaf: 1500, condition: 'GOOD', quantity: 1 } });
      const digits = await suggest('97800');
      expect(digits.items.map((i) => i.title)).toContain('Le Livre Chiffré');
      expect(digits.authors).toEqual([]);
      // Words of the name with digits of the ISBN: not this author either.
      expect((await suggest('ndiaye 000977')).authors).toEqual([]);
      // The name itself still is.
      expect((await suggest('ndiaye')).authors).toEqual([{ name: 'Awa Ndiaye', books: 1, shops: 1 }]);
    });

    it('an ISBN suggests its book and no author; LIKE characters are literal', async () => {
      const isbn = await suggest('978-2-266-01232-0');
      expect(isbn.authors).toEqual([]);
      const like = await suggest('%_');
      expect(like.total).toBe(0);
      expect(like.items).toEqual([]);
      expect(like.authors).toEqual([]);
    });
  });
});
