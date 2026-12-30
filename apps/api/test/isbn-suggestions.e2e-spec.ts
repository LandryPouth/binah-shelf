import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { BookFactsSource, type FoundFacts } from '../src/catalog/public/index.js';
import type { ListingStatus, Role as UserRole } from '../src/generated/prisma/enums.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createWork } from './fixtures/works.js';
import { TERMS_VERSION } from '../src/identity/public/index.js';

/** Everything this file creates starts with this prefix, or carries one of its ISBNs, and is deleted by it. */
const PREFIX = 'e2e-isbn-prefix-';
const PASS = 'lecture8';
const PROOF = process.env.EDGE_PROXY_SECRET!;
const COVER_URL = 'https://res.cloudinary.com/demo/image/upload/binah-test/covers/x.jpg';

let ipCount = 0;
const nextIp = () => `10.49.${Math.floor(++ipCount / 250)}.${ipCount % 250}`;

function cookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown;
  const all = Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  return all.map((c) => c.split(';')[0]).join('; ');
}

function checkDigit13(first12: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(first12[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (sum % 10)) % 10;
}

const usedIsbns: string[] = [];
/** The valid ISBN-13 `first12` + its check digit, remembered for the cleanup. */
function isbnOf(first12: string): string {
  const isbn = `${first12}${checkDigit13(first12)}`;
  usedIsbns.push(isbn);
  return isbn;
}

/** A fresh prefix of `length` digits starting with `start`, so no other test's ISBN starts with it. */
function freshPrefix(start: string, length: number): string {
  let digits = start;
  while (digits.length < length) digits += String(Math.floor(Math.random() * 10));
  return digits;
}

/** Open Library, never to be asked here (criterion 6). */
class NeverAsked extends BookFactsSource {
  configured = true;
  asked = 0;
  async find(): Promise<FoundFacts | null> {
    this.asked += 1;
    return null;
  }
}

describe('the ISBN completes as you type (story 15-09)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const source = new NeverAsked();
  let ip = nextIp();
  const get = (url: string, cookie?: string) => {
    const test = request(app.getHttpServer()).get(url).set('x-binah-client-ip', ip).set('x-binah-edge', PROOF);
    return cookie ? test.set('Cookie', cookie) : test;
  };
  const suggest = (who: { cookie: string }, digits: string) => get(`/v1/seller/editions/isbn-prefix?digits=${encodeURIComponent(digits)}`, who.cookie);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(BookFactsSource).useValue(source).compile();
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
    const listings = await prisma.listing.findMany({ where: { OR: [{ storeId: { in: storeIds } }, { bookId: { in: bookIds } }] }, select: { id: true } });
    await prisma.stockMovement.deleteMany({ where: { listingId: { in: listings.map((l) => l.id) } } });
    await prisma.listing.deleteMany({ where: { id: { in: listings.map((l) => l.id) } } });
    await prisma.book.deleteMany({ where: { id: { in: bookIds } } });
    await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
    await prisma.isbnFacts.deleteMany({ where: { isbn: { in: usedIsbns } } });
    await prisma.editionCover.deleteMany({ where: { isbn: { in: usedIsbns } } });
    const users = await prisma.user.findMany({ where: { email: { startsWith: PREFIX, endsWith: '@example.com' } }, select: { id: true } });
    const userIds = users.map((u) => u.id);
    await prisma.auditEntry.deleteMany({ where: { actorId: { in: userIds } } });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  async function account(label: string, role: UserRole = 'READER') {
    const email = `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
    const res = await request(app.getHttpServer())
      .post('/v1/auth/register')
      .set('x-binah-client-ip', ip)
      .set('x-binah-edge', PROOF)
      .send({ name: label, email, password: PASS, acceptTerms: true, termsVersion: TERMS_VERSION })
      .expect(201);
    const user = await prisma.user.update({ where: { email }, data: { role }, select: { id: true } });
    return { id: user.id, cookie: cookieHeader(res) };
  }

  async function seller(label: string) {
    const who = await account(label, 'SELLER');
    const store = await prisma.store.create({
      data: { slug: `${PREFIX}${label}-${randomUUID().slice(0, 8)}`, name: `Boutique ${label}`, district: 'Bastos', ownerId: who.id, status: 'APPROVED', reviewedAt: new Date(), reviewedById: who.id },
    });
    return { ...who, store };
  }

  /** A catalogue edition with this ISBN (its own work). */
  async function edition(isbn: string | null, data: { title?: string; publishedYear?: number | null; publisher?: string | null } = {}) {
    const work = await createWork(
      prisma,
      { slug: `${PREFIX}${randomUUID().slice(0, 12)}`, title: data.title ?? `Livre ${isbn}`, author: 'Auteur Test' },
      { isbn, publishedYear: data.publishedYear ?? null, publisher: data.publisher ?? 'Éditions Test' },
    );
    return work;
  }

  /** A copy of `work` in `storeId`. */
  async function copy(work: { id: string; editionId: string }, storeId: string, status: ListingStatus = 'PUBLISHED', quantity = 1) {
    return prisma.listing.create({ data: { bookId: work.id, editionId: work.editionId, storeId, condition: 'GOOD', priceXaf: 2500, quantity, status } });
  }

  it('criterion 1: from 4 digits, at most 3 catalogue editions whose ISBN starts with them; fewer, or not digits, is 400', async () => {
    const me = await seller('one');
    const prefix = freshPrefix('979', 8);
    const isbns = ['1001', '1002', '1003', '1004'].map((tail) => isbnOf(`${prefix}${tail}`));
    for (const isbn of isbns) await edition(isbn);
    const res = await suggest(me, prefix).expect(200);
    expect(res.body.suggestions).toHaveLength(3);
    for (const s of res.body.suggestions) expect(isbns).toContain(s.isbn);
    expect(res.body.typoOf).toBeNull();
    // Spaces and hyphens are dropped (a pasted ISBN).
    const spaced = `${prefix.slice(0, 3)}-${prefix.slice(3, 5)} ${prefix.slice(5)}`;
    expect((await suggest(me, spaced).expect(200)).body.suggestions).toHaveLength(3);
    for (const typed of ['979', '97a2', '9782%', '9782_', '', '9'.repeat(14), '08044X'])
      expect((await suggest(me, typed).expect(400)).body.error.code).toBe('ISBN_PREFIX_INVALID');
    expect((await get('/v1/seller/editions/isbn-prefix', me.cookie).expect(400)).body.error.code).toBe('ISBN_PREFIX_INVALID');
  });

  it('criterion 2: digits not starting with 978/979 also match 978 + digits; a complete valid ISBN-10 matches its ISBN-13', async () => {
    const me = await seller('ten');
    // An ISBN-10 body: 2 then 8 digits (the 9th digit and the check digit added below).
    const body = freshPrefix('2', 8);
    const isbn = isbnOf(`978${body}5`);
    await edition(isbn);
    const typedStart = body.slice(0, 6);
    expect((await suggest(me, typedStart).expect(200)).body.suggestions.map((s: { isbn: string }) => s.isbn)).toContain(isbn);
    // The complete ISBN-10 of that edition: 9 digits + its own check digit.
    const nine = `${body}5`;
    let sum = 0;
    for (let i = 0; i < 9; i++) sum += (10 - i) * Number(nine[i]);
    const check10 = (11 - (sum % 11)) % 11;
    const isbn10 = `${nine}${check10 === 10 ? 'X' : check10}`;
    const exact = await suggest(me, isbn10).expect(200);
    expect(exact.body.suggestions.map((s: { isbn: string }) => s.isbn)).toEqual([isbn]);
    expect(exact.body.typoOf).toBeNull();
    // A complete valid ISBN-13: itself only.
    expect((await suggest(me, isbn).expect(200)).body.suggestions.map((s: { isbn: string }) => s.isbn)).toEqual([isbn]);
  });

  it('criterion 2 (review): an ISBN-10 of group 978 (Nigeria) is found while typed and, complete, its edition comes first', async () => {
    const me = await seller('nigeria');
    // An ISBN-10 « 978 xxxxxx c »: its ISBN-13 is 978 + « 978xxxxxx » + check.
    let nine = '';
    let isbn10 = '';
    for (;;) {
      nine = freshPrefix('978', 9);
      let sum = 0;
      for (let i = 0; i < 9; i++) sum += (10 - i) * Number(nine[i]);
      const check10 = (11 - (sum % 11)) % 11;
      if (check10 === 10) continue;
      isbn10 = `${nine}${check10}`;
      break;
    }
    const isbn = isbnOf(`978${nine}`);
    await edition(isbn);
    expect((await suggest(me, nine).expect(200)).body.suggestions.map((s: { isbn: string }) => s.isbn)).toContain(isbn);
    const complete = await suggest(me, isbn10).expect(200);
    expect(complete.body.suggestions[0].isbn).toBe(isbn);
    expect(complete.body.typoOf).toBeNull();
  });

  it('criterion 3: the shop\'s own (sold included) first, then the most copies on Binah, then the newest, then the ISBN', async () => {
    const me = await seller('order');
    const others = [await seller('order-b'), await seller('order-c'), await seller('order-d')];
    const prefix = freshPrefix('979', 8);
    const own = await edition(isbnOf(`${prefix}1001`), { publishedYear: 1990 });
    const popular = await edition(isbnOf(`${prefix}1002`), { publishedYear: 1980 });
    const lonely = await edition(isbnOf(`${prefix}1003`), { publishedYear: 1970 });
    const none = await edition(isbnOf(`${prefix}1004`), { publishedYear: 2024 });
    // The shop's only copy was sold: published, none left.
    await copy(own, me.store.id, 'PUBLISHED', 0);
    for (const o of others) await copy(popular, o.store.id);
    await copy(lonely, others[0]!.store.id);
    // A withdrawn copy elsewhere is not a published one.
    await copy(none, others[1]!.store.id, 'WITHDRAWN');
    const res = await suggest(me, prefix).expect(200);
    expect(res.body.suggestions.map((s: { ownShop: boolean }) => s.ownShop)).toEqual([true, false, false]);
    expect(res.body.suggestions.map((s: { editionId: string }) => s.editionId)).toEqual([own.editionId, popular.editionId, lonely.editionId]);
    // A withdrawn own copy still makes it the shop's own.
    const own2 = await seller('order-own2');
    await copy(none, own2.store.id, 'WITHDRAWN');
    expect((await suggest(own2, prefix).expect(200)).body.suggestions[0].editionId).toBe(none.editionId);

    // No copies anywhere: the newest first, then the ISBN.
    const prefix2 = freshPrefix('979', 8);
    const old = await edition(isbnOf(`${prefix2}2001`), { publishedYear: 1999 });
    const recent = await edition(isbnOf(`${prefix2}2002`), { publishedYear: 2022 });
    const undated = await edition(isbnOf(`${prefix2}2000`), { publishedYear: null });
    expect((await suggest(me, prefix2).expect(200)).body.suggestions.map((s: { editionId: string }) => s.editionId)).toEqual([recent.editionId, old.editionId, undated.editionId]);
  });

  it('criterion 4: more than 50 matches and none the shop\'s own is empty; the shop\'s own are always given', async () => {
    const me = await seller('vague');
    const prefix = freshPrefix('979', 8);
    const works = [];
    for (let i = 0; i < 51; i++) works.push(await edition(isbnOf(`${prefix}${String(i).padStart(4, '0')}`)));
    expect((await suggest(me, prefix).expect(200)).body.suggestions).toEqual([]);
    await copy(works[37]!, me.store.id, 'PUBLISHED', 0);
    const res = await suggest(me, prefix).expect(200);
    expect(res.body.suggestions.map((s: { editionId: string; ownShop: boolean }) => [s.editionId, s.ownShop])).toEqual([[works[37]!.editionId, true]]);
    // Exactly 50: not too vague.
    const prefix2 = freshPrefix('979', 8);
    for (let i = 0; i < 50; i++) await edition(isbnOf(`${prefix2}${String(i).padStart(4, '0')}`));
    expect((await suggest(me, prefix2).expect(200)).body.suggestions).toHaveLength(3);
  });

  it('criterion 5: a complete ISBN with a wrong check digit gives the catalogue ISBNs one typo away, typoOf set', async () => {
    const me = await seller('typo');
    const prefix = freshPrefix('979', 8);
    const right = isbnOf(`${prefix}3141`);
    await edition(right);
    // The last digit wrong.
    const wrongLast = `${right.slice(0, 12)}${(Number(right[12]) + 1) % 10}`;
    const res = await suggest(me, wrongLast).expect(200);
    expect(res.body.typoOf).toBe(wrongLast);
    expect(res.body.suggestions.map((s: { isbn: string }) => s.isbn)).toEqual([right]);
    // Two neighbours swapped (9th and 10th digits differ: 3 and 1).
    const swapped = `${right.slice(0, 8)}${right[9]}${right[8]}${right.slice(10)}`;
    if (swapped !== right && checkDigit13(swapped.slice(0, 12)) !== Number(swapped[12])) {
      const swap = await suggest(me, swapped).expect(200);
      expect(swap.body.typoOf).toBe(swapped);
      expect(swap.body.suggestions.map((s: { isbn: string }) => s.isbn)).toContain(right);
    }
    // Nothing one typo away in the catalogue: empty, still typoOf.
    const lone = `${freshPrefix('979', 12)}`;
    const loneWrong = `${lone}${(checkDigit13(lone) + 1) % 10}`;
    const empty = await suggest(me, loneWrong).expect(200);
    expect(empty.body).toEqual({ suggestions: [], typoOf: loneWrong });
  });

  it('criterion 6: never IsbnFacts nor Open Library, nothing about another shop (the DTO keys)', async () => {
    const me = await seller('keys');
    const other = await seller('keys-other');
    const prefix = freshPrefix('979', 8);
    // Facts kept from Open Library for an ISBN nobody published: never suggested.
    const factsOnly = isbnOf(`${prefix}5001`);
    await prisma.isbnFacts.create({ data: { isbn: factsOnly, status: 'FOUND', source: 'OPEN_LIBRARY', title: 'Jamais publié', author: 'Personne', checkedAt: new Date() } });
    const known = await edition(isbnOf(`${prefix}5002`), { title: 'Ville cruelle', publishedYear: 1954, publisher: 'Présence Africaine' });
    await copy(known, other.store.id);
    const coverIsbn = usedIsbns.at(-1)!;
    await prisma.editionCover.create({
      data: { isbn: coverIsbn, status: 'FOUND', source: 'OPEN_LIBRARY', sourceId: '42', url: COVER_URL, publicId: `binah-test/covers/${coverIsbn}`, width: 600, height: 900, checkedAt: new Date() },
    });
    // An edition without an ISBN is never suggested (nothing to match anyway).
    await edition(null, { title: `${prefix} sans ISBN` });
    const asked = source.asked;
    const res = await suggest(me, prefix).expect(200);
    expect(source.asked).toBe(asked);
    expect(res.body.suggestions).toHaveLength(1);
    const [s] = res.body.suggestions;
    expect(Object.keys(res.body).sort()).toEqual(['suggestions', 'typoOf']);
    expect(Object.keys(s).sort()).toEqual(['author', 'coverUrl', 'editionId', 'isbn', 'ownShop', 'publishedYear', 'publisher', 'title']);
    expect(s).toEqual({
      editionId: known.editionId,
      isbn: usedIsbns.at(-1),
      title: 'Ville cruelle',
      author: 'Auteur Test',
      publisher: 'Présence Africaine',
      publishedYear: 1954,
      coverUrl: COVER_URL,
      ownShop: false,
    });
    // The other shop sees it as its own; the first shop never does.
    expect((await suggest(other, prefix).expect(200)).body.suggestions[0].ownShop).toBe(true);
    // A cover taken down is no cover.
    await prisma.editionCover.update({ where: { isbn: usedIsbns.at(-1)! }, data: { status: 'REMOVED', url: null, publicId: null } });
    expect((await suggest(me, prefix).expect(200)).body.suggestions[0].coverUrl).toBeNull();
  });

  it('criterion 7: signed out 401, a reader 403, a shop not approved 403, and the 121st in a minute is 429', async () => {
    const reader = await account('lecteur');
    const pending = await seller('pending');
    await prisma.store.update({ where: { id: pending.store.id }, data: { status: 'PENDING' } });
    await get('/v1/seller/editions/isbn-prefix?digits=9782').expect(401);
    await suggest(reader, '9782').expect(403);
    expect((await suggest(pending, '9782').expect(403)).body.error.code).toBe('SHOP_NOT_APPROVED');
    // A seller without a shop.
    const shopless = await account('sans-boutique', 'SELLER');
    await suggest(shopless, '9782').expect(403);

    const saved = process.env.ISBN_PREFIX_ACCOUNT_LIMIT;
    delete process.env.ISBN_PREFIX_ACCOUNT_LIMIT;
    try {
      const busy = await seller('limite');
      const prefix = freshPrefix('979', 9);
      // A new address each time: the account's own limit, never the address's.
      for (let i = 0; i < 120; i++) {
        ip = nextIp();
        await suggest(busy, prefix).expect(200);
      }
      ip = nextIp();
      expect((await suggest(busy, prefix).expect(429)).body.error.code).toBe('RATE_LIMITED');
    } finally {
      // Never the string « undefined » when it was unset (review 15-09).
      if (saved === undefined) delete process.env.ISBN_PREFIX_ACCOUNT_LIMIT;
      else process.env.ISBN_PREFIX_ACCOUNT_LIMIT = saved;
    }
  });

  it('the prefix is read through its index (EXPLAIN), never a scan of the table', async () => {
    const plan = await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('SET LOCAL enable_seqscan = off');
      return tx.$queryRaw<{ 'QUERY PLAN': string }[]>`EXPLAIN SELECT 1 FROM "BookEdition" e WHERE e."isbn" LIKE ${'9782070%'}`;
    });
    expect(plan.map((row) => row['QUERY PLAN']).join('\n')).toContain('BookEdition_isbn_prefix_idx');
  });
});
