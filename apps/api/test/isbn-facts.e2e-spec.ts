import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { AccountShareSpent, BookFactsSource, BookFactsUnavailable, type FoundFacts, IsbnFactsService, OPEN_LIBRARY_ACCOUNT_SHARES } from '../src/catalog/public/index.js';
import type { Role as UserRole } from '../src/generated/prisma/enums.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { proveSecondFactor } from './fixtures/second-factor.js';
import { forcedDeadlock, whileWorkKeyHeld } from './fixtures/forced-deadlock.js';
import { createWork } from './fixtures/works.js';
import { TERMS_VERSION } from '../src/identity/public/index.js';

/** Everything this file creates starts with this prefix, or carries one of its ISBNs, and is deleted by it. */
const PREFIX = 'e2e-isbn-facts-';
const PASS = 'lecture8';
const PROOF = process.env.EDGE_PROXY_SECRET!;

let ipCount = 0;
const nextIp = () => `10.48.${Math.floor(++ipCount / 250)}.${ipCount % 250}`;

function cookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown;
  const all = Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  return all.map((c) => c.split(';')[0]).join('; ');
}

/** A fresh ISBN-13 (979, then 9 random digits, then its check digit): each test its own books. */
const usedIsbns: string[] = [];
function newIsbn(): string {
  const first12 = `979${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(first12[i]) * (i % 2 === 0 ? 1 : 3);
  const isbn = `${first12}${(10 - (sum % 10)) % 10}`;
  usedIsbns.push(isbn);
  return isbn;
}

/** Open Library's facts, played: per ISBN some facts, none, or down. Records each ISBN asked. */
class FakeFacts extends BookFactsSource {
  configured = true;
  asked: string[] = [];
  /** `slow`: down, after 2 s (review round 3, P2-2: the catalogue's answer never waits for it). */
  answers = new Map<string, FoundFacts | null | 'down' | 'slow'>();

  /**
   * The requests the real adapter sends, each taken from the asking account's share (review rounds 1
   * and 2): the `/isbn` redirect and the edition, then one per author (at most 3) when it has some;
   * unknown (404) or down, the first request only (review round 3, P3).
   */
  async find(isbn13: string, _deadline?: AbortSignal, allowance?: { take(): boolean }): Promise<FoundFacts | null> {
    const answer = this.answers.get(isbn13) ?? null;
    const requests = answer && answer !== 'down' && answer !== 'slow' ? 2 + Math.min(3, answer.facts.author.split(', ').length) : 1;
    for (let request = 0; request < requests; request++) if (allowance && !allowance.take()) throw new AccountShareSpent('account share spent');
    this.asked.push(isbn13);
    if (answer === 'slow') await new Promise((resolve) => setTimeout(resolve, 2_000));
    if (answer === 'down' || answer === 'slow') throw new BookFactsUnavailable('timeout');
    return answer;
  }
}

const GOGGINS = {
  title: "Can't Hurt Me",
  author: 'David Goggins, Adam Skolnick',
  publisher: 'Lioncrest Publishing',
  publishedYear: 2018,
  pages: 366,
  language: 'en',
};

describe('the ISBN first (story 15-07): lookup, lock, reports and correction', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const facts = new FakeFacts();
  let ip = nextIp();
  const http = () => {
    const agent = request(app.getHttpServer());
    const at = <T extends request.Test>(test: T) => test.set('x-binah-client-ip', ip).set('x-binah-edge', PROOF);
    return {
      get: (url: string) => at(agent.get(url)),
      post: (url: string) => at(agent.post(url)),
      put: (url: string) => at(agent.put(url)),
      patch: (url: string) => at(agent.patch(url)),
    };
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(BookFactsSource)
      .useValue(facts)
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
  });

  beforeEach(() => {
    ip = nextIp();
    facts.configured = true;
  });

  afterAll(async () => {
    const stores = await prisma.store.findMany({ where: { slug: { startsWith: PREFIX } }, select: { id: true } });
    const storeIds = stores.map((s) => s.id);
    const editions = await prisma.bookEdition.findMany({ where: { OR: [{ isbn: { in: usedIsbns } }, { proposedByStoreId: { in: storeIds } }] }, select: { id: true, bookId: true } });
    const bookIds = [...new Set(editions.map((e) => e.bookId))];
    const listings = await prisma.listing.findMany({ where: { OR: [{ storeId: { in: storeIds } }, { bookId: { in: bookIds } }] }, select: { id: true } });
    await prisma.stockMovement.deleteMany({ where: { listingId: { in: listings.map((l) => l.id) } } });
    await prisma.listing.deleteMany({ where: { id: { in: listings.map((l) => l.id) } } });
    await prisma.listingDraft.deleteMany({ where: { storeId: { in: storeIds } } });
    await prisma.photoUpload.deleteMany({ where: { storeId: { in: storeIds } } });
    const users = await prisma.user.findMany({ where: { email: { startsWith: PREFIX, endsWith: '@example.com' } }, select: { id: true } });
    const userIds = users.map((u) => u.id);
    await prisma.auditEntry.deleteMany({ where: { actorId: { in: userIds } } });
    await prisma.bookRequest.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.isbnFactsReport.deleteMany({ where: { isbn: { in: usedIsbns } } });
    await prisma.book.deleteMany({ where: { OR: [{ id: { in: bookIds } }, { slug: { startsWith: PREFIX } }] } });
    await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
    await prisma.isbnFacts.deleteMany({ where: { isbn: { in: usedIsbns } } });
    await prisma.editionCover.deleteMany({ where: { isbn: { in: usedIsbns } } });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  /** An account; an admin's email is confirmed (story 02-04: refused otherwise). */
  async function account(label: string, role: UserRole = 'READER') {
    const email = `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
    const res = await http().post('/v1/auth/register').send({ name: label, email, password: PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
    const user = await prisma.user.update({ where: { email }, data: { role, ...(role === 'ADMIN' && { emailVerifiedAt: new Date() }) }, select: { id: true } });
    // The admin routes want the second factor (story 10-07).
    if (role === 'ADMIN') await proveSecondFactor(prisma, user.id);
    return { id: user.id, cookie: cookieHeader(res) };
  }

  async function seller(label: string) {
    const who = await account(label, 'SELLER');
    const store = await prisma.store.create({
      data: { slug: `${PREFIX}${label}-${randomUUID().slice(0, 8)}`, name: `Boutique ${label}`, district: 'Bastos', ownerId: who.id, status: 'APPROVED', reviewedAt: new Date(), reviewedById: who.id },
    });
    return { ...who, store };
  }
  type Seller = Awaited<ReturnType<typeof seller>>;

  /** A ready photo of the shop (story 04-03), held by no copy. */
  const upload = (storeId: string) =>
    prisma.photoUpload.create({
      data: { storeId, publicId: `${process.env.CLOUDINARY_FOLDER}/listings/${randomUUID()}`, status: 'READY', bytes: 1000, format: 'jpg', width: 1500, height: 2000, version: 1796411361n, readyAt: new Date() },
    });

  const lookup = (me: { cookie: string }, isbn: string) => http().get(`/v1/seller/editions/by-isbn?isbn=${encodeURIComponent(isbn)}`).set('Cookie', me.cookie);
  const report = (me: { cookie: string }, isbn: string, body: object) => http().post(`/v1/seller/isbn-facts/${isbn}/reports`).set('Cookie', me.cookie).send(body);
  /** The source knows `isbn`: Goggins' facts unless others are given. */
  const sourceHas = (isbn: string, over: Partial<FoundFacts['facts']> = {}, key = '/books/OL27198431M') =>
    facts.answers.set(isbn, { facts: { ...GOGGINS, ...over }, sourceId: key });

  /** `POST /v1/seller/listings`, a draft copy (no photo needed) of the book typed. */
  const create = (me: Seller, book: Record<string, unknown>) =>
    http().post('/v1/seller/listings').set('Cookie', me.cookie).send({ book, condition: 'GOOD', priceXaf: 2500, publish: false });
  const editionOf = async (listingId: string) => {
    const { editionId } = await prisma.listing.findUniqueOrThrow({ where: { id: listingId }, select: { editionId: true } });
    return prisma.bookEdition.findUniqueOrThrow({ where: { id: editionId }, include: { book: true } });
  };

  /** A draft of a new copy holding `book`, complete, published through the studio's route. */
  async function publishDraft(me: Seller, book: Record<string, unknown>, status: number) {
    const draft = (await http().post('/v1/seller/drafts').set('Cookie', me.cookie).expect(201)).body;
    const photo = await upload(me.store.id);
    await http()
      .patch(`/v1/seller/drafts/${draft.id}`)
      .set('Cookie', me.cookie)
      .send({ revision: draft.revision, book, copy: { condition: 'GOOD', priceXaf: 2500 }, photoUploadIds: [photo.id] })
      .expect(200);
    return http().post(`/v1/seller/drafts/${draft.id}/publish`).set('Cookie', me.cookie).expect(status);
  }

  it('criterion 2: an ISBN of an edition Binah knows is CATALOGUE, its facts locked, Open Library never asked', async () => {
    const me = await seller('catalogue');
    const isbn = newIsbn();
    const work = await createWork(
      prisma,
      { slug: `${PREFIX}ville-${randomUUID().slice(0, 8)}`, title: 'Ville cruelle', author: 'Eza Boto', language: 'fr' },
      { isbn, publisher: 'Présence Africaine', publishedYear: 1954, pages: 220 },
    );
    const asked = facts.asked.length;
    const res = await lookup(me, `${isbn.slice(0, 3)}-${isbn.slice(3)}`).expect(200);
    expect(res.body).toMatchObject({
      isbn13: isbn,
      status: 'CATALOGUE',
      source: 'CATALOGUE',
      edition: { id: work.editionId, title: 'Ville cruelle', author: 'Eza Boto' },
      facts: { title: 'Ville cruelle', author: 'Eza Boto', publisher: 'Présence Africaine', publishedYear: 1954, pages: 220, language: 'fr' },
      locked: ['title', 'author', 'publisher', 'publishedYear', 'pages', 'language'],
    });
    expect(facts.asked.length).toBe(asked);
  });

  it('criterion 3: an ISBN the source knows is FOUND with « A, B », kept with its key and date, never asked again', async () => {
    const me = await seller('trouve');
    const isbn = newIsbn();
    sourceHas(isbn);
    const res = await lookup(me, isbn).expect(200);
    expect(res.body).toMatchObject({ isbn13: isbn, status: 'FOUND', source: 'OPEN_LIBRARY', edition: null, facts: GOGGINS });
    expect(res.body.facts.author).toBe('David Goggins, Adam Skolnick');
    const row = await prisma.isbnFacts.findUniqueOrThrow({ where: { isbn } });
    expect(row).toMatchObject({ status: 'FOUND', source: 'OPEN_LIBRARY', sourceId: '/books/OL27198431M', ...GOGGINS });
    expect(row.checkedAt).toBeInstanceOf(Date);
    // Owner 13/12: a lookup is a cache, never the catalogue — no edition, no work.
    expect(await prisma.bookEdition.findUnique({ where: { isbn } })).toBeNull();
    const asked = facts.asked.length;
    expect((await lookup(me, isbn).expect(200)).body.status).toBe('FOUND');
    expect(facts.asked.length).toBe(asked);
  });

  it('criterion 4: facts without a page count lock exactly the facts with a value', async () => {
    const me = await seller('sans-pages');
    const isbn = newIsbn();
    sourceHas(isbn, { pages: null, publisher: null });
    const res = await lookup(me, isbn).expect(200);
    expect(res.body.locked).toEqual(['title', 'author', 'publishedYear', 'language']);
  });

  it('criterion 5: an ISBN nobody knows is NONE, kept, and asked again only after 30 days', async () => {
    const me = await seller('aucun');
    const isbn = newIsbn();
    expect((await lookup(me, isbn).expect(200)).body).toMatchObject({ status: 'NONE', source: null, facts: null, locked: [] });
    expect(await prisma.isbnFacts.findUniqueOrThrow({ where: { isbn } })).toMatchObject({ status: 'NONE', source: null, title: null });
    const asked = facts.asked.length;
    await lookup(me, isbn).expect(200);
    expect(facts.asked.length).toBe(asked);
    // 30 days later, asked again (and found this time).
    await prisma.isbnFacts.update({ where: { isbn }, data: { checkedAt: new Date(Date.now() - 31 * 24 * 3600 * 1000) } });
    sourceHas(isbn);
    expect((await lookup(me, isbn).expect(200)).body.status).toBe('FOUND');
    expect(facts.asked.length).toBe(asked + 1);
    expect((await prisma.isbnFacts.findUniqueOrThrow({ where: { isbn } })).status).toBe('FOUND');
  });

  it('criterion 6: the source down, slow or past its budget is UNKNOWN, nothing kept; not configured, nothing asked', async () => {
    const me = await seller('inconnu');
    const isbn = newIsbn();
    facts.answers.set(isbn, 'down');
    expect((await lookup(me, isbn).expect(200)).body).toMatchObject({ status: 'UNKNOWN', source: null, facts: null, locked: [] });
    expect(await prisma.isbnFacts.findUnique({ where: { isbn } })).toBeNull();
    // Asked again next time: the answer comes this time.
    sourceHas(isbn);
    expect((await lookup(me, isbn).expect(200)).body.status).toBe('FOUND');
    const other = newIsbn();
    facts.configured = false;
    const asked = facts.asked.length;
    expect((await lookup(me, other).expect(200)).body.status).toBe('UNKNOWN');
    expect(facts.asked.length).toBe(asked);
    expect(await prisma.isbnFacts.findUnique({ where: { isbn: other } })).toBeNull();
  });

  it('criterion 7: with FOUND facts, another title or author is 409 ISBN_OTHER_BOOK, nothing written; the other facts are the source\'s — create, update and draft publish alike', async () => {
    const me = await seller('verrou');
    const isbn = newIsbn();
    sourceHas(isbn);
    await lookup(me, isbn).expect(200);
    const crafted = { isbn, title: 'Un autre livre', author: GOGGINS.author };

    // POST /v1/seller/listings
    const refused = (await create(me, crafted).expect(409)).body.error;
    expect(refused).toMatchObject({ code: 'ISBN_OTHER_BOOK', details: { edition: null, facts: GOGGINS } });
    expect(refused.message).toContain(GOGGINS.title);
    expect(refused.message).toContain(GOGGINS.author);
    expect((await create(me, { isbn, title: GOGGINS.title, author: 'Quelqu’un' }).expect(409)).body.error.code).toBe('ISBN_OTHER_BOOK');
    expect(await prisma.listing.count({ where: { storeId: me.store.id } })).toBe(0);
    expect(await prisma.bookEdition.findUnique({ where: { isbn } })).toBeNull();
    // Case and accents aside (binah_normalise), the source's title; the other facts replaced by the source's.
    const made = (await create(me, { isbn, title: "CAN'T HURT ME", author: GOGGINS.author, publisher: 'Pirate', publishedYear: 1999, pages: 12, language: 'fr' }).expect(201)).body;
    expect(await editionOf(made.id)).toMatchObject({ publisher: GOGGINS.publisher, publishedYear: 2018, pages: 366, book: { title: GOGGINS.title, author: GOGGINS.author, language: 'en' } });

    // PATCH /v1/seller/listings/:id — moving a copy onto another FOUND ISBN.
    const second = newIsbn();
    sourceHas(second, { title: 'Never Finished', author: 'David Goggins', pages: 320 }, '/books/OL50000001M');
    await lookup(me, second).expect(200);
    const plain = (await create(me, { title: `${PREFIX}sans isbn`, author: 'Auteur Témoin' }).expect(201)).body;
    const patch = (book: object) => http().patch(`/v1/seller/listings/${plain.id}`).set('Cookie', me.cookie).send({ book });
    expect((await patch({ isbn: second, title: 'Faux titre', author: 'David Goggins' }).expect(409)).body.error.code).toBe('ISBN_OTHER_BOOK');
    expect((await editionOf(plain.id)).isbn).toBeNull();
    await patch({ isbn: second, title: 'Never Finished', author: 'David Goggins', pages: 9 }).expect(200);
    expect(await editionOf(plain.id)).toMatchObject({ isbn: second, pages: 320, factsSource: 'OPEN_LIBRARY' });

    // POST /v1/seller/drafts/:id/publish
    const third = newIsbn();
    sourceHas(third, { title: 'Le Petit Prince', author: 'Antoine de Saint-Exupéry', language: 'fr', pages: 96 }, '/books/OL50000002M');
    await lookup(me, third).expect(200);
    const drafts = await prisma.listingDraft.count({ where: { storeId: me.store.id } });
    expect((await publishDraft(me, { isbn: third, title: 'Le Grand Prince', author: 'Antoine de Saint-Exupéry' }, 409)).body.error.code).toBe('ISBN_OTHER_BOOK');
    // Nothing written: the draft kept, no edition.
    expect(await prisma.listingDraft.count({ where: { storeId: me.store.id } })).toBe(drafts + 1);
    expect(await prisma.bookEdition.findUnique({ where: { isbn: third } })).toBeNull();
    const published = (await publishDraft(me, { isbn: third, title: 'le petit prince', author: 'Antoine de Saint-Exupéry', pages: 500 }, 200)).body;
    expect(await editionOf(published.id)).toMatchObject({ pages: 96, book: { title: 'Le Petit Prince' } });
  });

  it('criterion 8: an ISBN never looked up is looked up before the write; UNKNOWN leaves the body as typed', async () => {
    const me = await seller('avant');
    const isbn = newIsbn();
    sourceHas(isbn, { title: 'Atomic Habits', author: 'James Clear', pages: 320 }, '/books/OL50000003M');
    const asked = facts.asked.length;
    expect((await create(me, { isbn, title: 'Mauvais titre', author: 'James Clear' }).expect(409)).body.error.code).toBe('ISBN_OTHER_BOOK');
    expect(facts.asked.length).toBe(asked + 1);
    expect((await prisma.isbnFacts.findUniqueOrThrow({ where: { isbn } })).status).toBe('FOUND');

    // The draft publish looks it up too.
    const viaDraft = newIsbn();
    sourceHas(viaDraft, { title: 'Deep Work', author: 'Cal Newport' }, '/books/OL50000004M');
    expect((await publishDraft(me, { isbn: viaDraft, title: 'Shallow Work', author: 'Cal Newport' }, 409)).body.error.code).toBe('ISBN_OTHER_BOOK');

    const down = newIsbn();
    facts.answers.set(down, 'down');
    const made = (await create(me, { isbn: down, title: `${PREFIX}tel que tape`, author: 'Auteur Témoin', pages: 77 }).expect(201)).body;
    expect(await editionOf(made.id)).toMatchObject({ pages: 77, factsSource: 'SELLER', factsSourceId: null, book: { title: `${PREFIX}tel que tape` } });
    expect(await prisma.isbnFacts.findUnique({ where: { isbn: down } })).toBeNull();
  });

  it('criterion 9: a copy from source facts makes an OPEN_LIBRARY edition with its key; a French title on /en is kept as given; a second shop joins it', async () => {
    const me = await seller('provenance');
    const isbn = newIsbn();
    sourceHas(isbn, { title: 'L’Étranger', author: 'Albert Camus', language: 'fr', publisher: 'Gallimard', pages: 186 }, '/books/OL50000005M');
    await lookup(me, isbn).expect(200);
    const published = (await publishDraft(me, { isbn, title: 'L’Étranger', author: 'Albert Camus' }, 200)).body;
    const edition = await editionOf(published.id);
    expect(edition).toMatchObject({ factsSource: 'OPEN_LIBRARY', factsSourceId: '/books/OL50000005M', book: { title: 'L’Étranger', author: 'Albert Camus', language: 'fr' } });
    const page = (await http().get(`/v1/books/${edition.book.slug}`).set('Accept-Language', 'en').expect(200)).body;
    expect(page.title).toBe('L’Étranger');

    const other = await seller('provenance-2');
    // Owner 13/12: published once, the next seller gets the catalogue's facts, Open Library not asked.
    const asked = facts.asked.length;
    expect((await lookup(other, isbn).expect(200)).body).toMatchObject({ status: 'CATALOGUE', source: 'CATALOGUE', edition: { id: edition.id } });
    expect(facts.asked.length).toBe(asked);
    const again = (await create(other, { isbn, title: 'L’Étranger', author: 'Albert Camus' }).expect(201)).body;
    const joined = await editionOf(again.id);
    expect(joined.id).toBe(edition.id);
    expect(joined.bookId).toBe(edition.bookId);
  });

  it('criterion 10: without an ISBN, manual entry works as today and the edition is SELLER', async () => {
    const me = await seller('manuel');
    const asked = facts.asked.length;
    const made = (await create(me, { title: `${PREFIX}manuel`, author: 'Auteur Témoin', publisher: 'Clé', pages: 120 }).expect(201)).body;
    expect(await editionOf(made.id)).toMatchObject({ isbn: null, publisher: 'Clé', pages: 120, factsSource: 'SELLER', factsSourceId: null });
    expect(facts.asked.length).toBe(asked);
  });

  it('the draft keeps what the lookup said, for another device', async () => {
    const me = await seller('brouillon');
    const draft = (await http().post('/v1/seller/drafts').set('Cookie', me.cookie).expect(201)).body;
    expect(draft.isbnLookup).toBeNull();
    const saved = (
      await http().patch(`/v1/seller/drafts/${draft.id}`).set('Cookie', me.cookie).send({ revision: draft.revision, isbnLookup: { status: 'FOUND', source: 'OPEN_LIBRARY' } }).expect(200)
    ).body;
    expect(saved.isbnLookup).toEqual({ status: 'FOUND', source: 'OPEN_LIBRARY' });
    // Owner 13/12: a draft holding a found ISBN writes nothing to the catalogue.
    const isbn = newIsbn();
    sourceHas(isbn);
    await lookup(me, isbn).expect(200);
    const withIsbn = (await http().patch(`/v1/seller/drafts/${draft.id}`).set('Cookie', me.cookie).send({ revision: saved.revision, book: { isbn, title: GOGGINS.title, author: GOGGINS.author } }).expect(200)).body;
    expect(await prisma.bookEdition.findUnique({ where: { isbn } })).toBeNull();
    saved.revision = withIsbn.revision;
    expect((await http().get(`/v1/seller/drafts/${draft.id}`).set('Cookie', me.cookie).expect(200)).body.isbnLookup).toEqual({ status: 'FOUND', source: 'OPEN_LIBRARY' });
    const cleared = (await http().patch(`/v1/seller/drafts/${draft.id}`).set('Cookie', me.cookie).send({ revision: saved.revision, isbnLookup: null }).expect(200)).body;
    expect(cleared.isbnLookup).toBeNull();
    await http().patch(`/v1/seller/drafts/${draft.id}`).set('Cookie', me.cookie).send({ revision: cleared.revision, isbnLookup: { status: 'MAYBE', source: null } }).expect(400);
  });

  it('criterion 12: « Signaler une erreur » is 201, 200 again from the same shop (one report), guarded, and 10 a day; the seller still publishes', async () => {
    const me = await seller('signale');
    const isbn = newIsbn();
    sourceHas(isbn);
    await lookup(me, isbn).expect(200);
    await report(me, isbn, { fields: ['title'], note: 'Le titre est en anglais' }).expect(201);
    await report(me, isbn, { fields: ['title', 'pages'], note: 'Le titre et les pages' }).expect(200);
    const open = await prisma.isbnFactsReport.findMany({ where: { isbn, status: 'OPEN' } });
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({ storeId: me.store.id, reportedById: me.id, fields: ['title', 'pages'], note: 'Le titre et les pages' });

    const admin = await account('guichet-liste', 'ADMIN');
    const rows = (await http().get('/v1/admin/isbn-facts/reports').set('Cookie', admin.cookie).expect(200)).body.items;
    expect(rows.find((r: { isbn13: string }) => r.isbn13 === isbn)).toMatchObject({
      isbn13: isbn,
      facts: { title: GOGGINS.title },
      source: 'OPEN_LIBRARY',
      editionsOfWork: 0,
      fields: [
        { field: 'title', shops: 1 },
        { field: 'pages', shops: 1 },
      ],
      shops: 1,
      notes: ['Le titre et les pages'],
    });

    // The 14-02 guard on the note; no fact named; an unknown one.
    const phone = (await report(me, isbn, { fields: ['title'], note: 'Appelez le 6 77 12 34 56' }).expect(400)).body.error;
    expect(phone).toMatchObject({ code: 'VALIDATION_FAILED', details: [{ field: 'note', rules: ['TEXT_CONTAINS_PHONE'] }] });
    expect((await report(me, isbn, { fields: [] }).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    expect((await report(me, isbn, { fields: ['price'] }).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    await report(me, isbn, { fields: ['title'], note: 'x'.repeat(301) }).expect(400);
    // An ISBN whose facts Binah does not show: nothing to report.
    expect((await report(me, newIsbn(), { fields: ['title'] }).expect(404)).body.error.code).toBe('FACTS_NOT_FOUND');
    expect((await report(me, '123', { fields: ['title'] }).expect(400)).body.error.code).toBe('ISBN_INVALID');

    // Meanwhile the seller still publishes with the source's facts.
    await create(me, { isbn, title: GOGGINS.title, author: GOGGINS.author }).expect(201);
  });

  it('criterion 12: the 11th report of the day is 429', async () => {
    const saved = process.env.FACTS_REPORT_ACCOUNT_LIMIT;
    delete process.env.FACTS_REPORT_ACCOUNT_LIMIT;
    try {
      const me = await seller('quota');
      const isbn = newIsbn();
      sourceHas(isbn);
      await lookup(me, isbn).expect(200);
      for (let i = 0; i < 10; i++) await report(me, isbn, { fields: ['title'] }).expect(i === 0 ? 201 : 200);
      expect((await report(me, isbn, { fields: ['title'] }).expect(429)).body.error.code).toBe('RATE_LIMITED');
    } finally {
      process.env.FACTS_REPORT_ACCOUNT_LIMIT = saved;
    }
  });

  it('criterion 13: « Corriger » with a reason changes the work for every edition (slug kept), journals once, closes the reports; next lookups say « D’après Binah »', async () => {
    const me = await seller('corrige');
    const other = await seller('corrige-2');
    const isbn = newIsbn();
    sourceHas(isbn, { title: 'Wrong Title', author: 'David Goggins' }, '/books/OL50000006M');
    await lookup(me, isbn).expect(200);
    const made = (await create(me, { isbn, title: 'Wrong Title', author: 'David Goggins' }).expect(201)).body;
    const edition = await editionOf(made.id);
    // A second edition of the same work (no ISBN): the title changes there too.
    const sibling = await prisma.bookEdition.create({ data: { bookId: edition.bookId, publisher: 'Autre' } });
    await report(me, isbn, { fields: ['title'], note: 'Le vrai titre est Can’t Hurt Me' }).expect(201);
    await report(other, isbn, { fields: ['title', 'pages'] }).expect(201);

    const admin = await account('guichet', 'ADMIN');
    const correct = (body: object) => http().put(`/v1/admin/isbn-facts/${isbn}`).set('Cookie', admin.cookie).send(body);
    const corrected = { ...GOGGINS, author: 'David Goggins' };
    // A reason is required.
    expect((await correct(corrected).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    await correct({ ...corrected, reason: '   ' }).expect(400);
    const asked = facts.asked.length;
    await correct({ ...corrected, reason: 'Titre lu sur la couverture' }).expect(204);

    const work = await prisma.book.findUniqueOrThrow({ where: { id: edition.bookId } });
    expect(work).toMatchObject({ title: GOGGINS.title, author: 'David Goggins', language: 'en', slug: edition.book.slug });
    expect(await prisma.bookEdition.findUniqueOrThrow({ where: { id: edition.id } })).toMatchObject({ factsSource: 'ADMIN', publisher: GOGGINS.publisher, pages: 366 });
    expect((await prisma.bookEdition.findUniqueOrThrow({ where: { id: sibling.id } })).bookId).toBe(edition.bookId);
    expect(await prisma.isbnFacts.findUniqueOrThrow({ where: { isbn } })).toMatchObject({ status: 'FOUND', source: 'ADMIN', title: GOGGINS.title });
    expect(await prisma.isbnFactsReport.findMany({ where: { isbn }, select: { status: true, closedById: true } })).toEqual([
      { status: 'CORRECTED', closedById: admin.id },
      { status: 'CORRECTED', closedById: admin.id },
    ]);
    const lines = await prisma.auditEntry.findMany({ where: { action: 'ISBN_FACTS_CORRECTED', subjectId: edition.id } });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      actorId: admin.id,
      subjectType: 'BookEdition',
      reason: 'Titre lu sur la couverture',
      before: { isbn, title: 'Wrong Title' },
      after: { isbn, title: GOGGINS.title },
    });
    // The next seller typing it: the corrected title, « D'après Binah », nothing asked.
    expect((await lookup(other, isbn).expect(200)).body).toMatchObject({ status: 'CATALOGUE', source: 'ADMIN', facts: { title: GOGGINS.title } });
    expect(facts.asked.length).toBe(asked);
    // Closed: nothing left to correct.
    expect((await correct({ ...corrected, reason: 'Encore' }).expect(404)).body.error.code).toBe('FACTS_REPORT_NOT_FOUND');
  });

  it('story 15-11 (criterion 13): « Corriger » blocked by a write holding its work\'s key is run again and succeeds', async () => {
    const me = await seller('croise');
    const isbn = newIsbn();
    const work = await createWork(prisma, { slug: `${PREFIX}croise-${randomUUID().slice(0, 8)}`, title: `${PREFIX}croise avant ${randomUUID().slice(0, 6)}`, author: 'David Goggins' }, { isbn });
    await report(me, isbn, { fields: ['title'] }).expect(201);
    const admin = await account('croise-admin', 'ADMIN');
    const fixed = `${PREFIX}croise après ${randomUUID().slice(0, 6)}`;
    const { answer, victimWasTheWrite } = await forcedDeadlock(work.id, { sql: 'SELECT 1 FROM "IsbnFactsReport" WHERE "isbn" = $1 FOR UPDATE', params: [isbn] }, () =>
      http()
        .put(`/v1/admin/isbn-facts/${isbn}`)
        .set('Cookie', admin.cookie)
        .send({ ...GOGGINS, title: fixed, author: 'David Goggins', reason: 'Titre lu sur la couverture' })
        .then((res) => res),
    );
    expect(victimWasTheWrite, 'the correction was the one cancelled').toBe(true);
    expect(answer.status).toBe(204);
    expect(await prisma.book.findUniqueOrThrow({ where: { id: work.id } })).toMatchObject({ title: fixed });
    expect(await prisma.auditEntry.count({ where: { action: 'ISBN_FACTS_CORRECTED', subjectId: work.editionId } })).toBe(1);
  });

  it('story 15-11: « Corriger » takes its works\' keys before it locks the book', async () => {
    const me = await seller('ordre');
    const isbn = newIsbn();
    const work = await createWork(prisma, { slug: `${PREFIX}ordre-${randomUUID().slice(0, 8)}`, title: `${PREFIX}ordre avant ${randomUUID().slice(0, 6)}`, author: 'David Goggins' }, { isbn });
    await report(me, isbn, { fields: ['title'] }).expect(201);
    const admin = await account('ordre-admin', 'ADMIN');
    const fixed = `${PREFIX}ordre après ${randomUUID().slice(0, 6)}`;
    const { answer, bookRowFree } = await whileWorkKeyHeld(work.id, () =>
      http()
        .put(`/v1/admin/isbn-facts/${isbn}`)
        .set('Cookie', admin.cookie)
        .send({ ...GOGGINS, title: fixed, author: 'David Goggins', reason: 'Titre lu sur la couverture' })
        .then((res) => res),
    );
    expect(bookRowFree, 'the book was not locked while the correction waited for its key').toBe(true);
    expect(answer.status).toBe(204);
    expect(await prisma.book.findUniqueOrThrow({ where: { id: work.id } })).toMatchObject({ title: fixed });
  });

  it('review P2: a correction made while a publish holds the old facts waits for it, then corrects the edition it made', async () => {
    const me = await seller('course');
    const isbn = newIsbn();
    sourceHas(isbn, { title: 'Wrong Title', author: 'David Goggins' }, '/books/OL60000014M');
    await lookup(me, isbn).expect(200);
    await report(me, isbn, { fields: ['title'] }).expect(201);
    const admin = await account('course-admin', 'ADMIN');
    // A title no other work of this file has (a correction to another work's is 409).
    const fixed = `${PREFIX}course ${randomUUID().slice(0, 6)}`;
    let corrected: Promise<request.Response> | undefined;
    let bookId = '';
    // A publish in flight: it read the facts (`withSourceFacts`, FOR SHARE) and writes the edition.
    await prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock_shared(hashtext('isbn-facts:' || ${isbn}))::text`;
        const work = await tx.book.create({ data: { slug: `${PREFIX}course-${randomUUID().slice(0, 8)}`, title: 'Wrong Title', author: 'David Goggins' } });
        bookId = work.id;
        await tx.bookEdition.create({ data: { bookId: work.id, isbn, factsSource: 'OPEN_LIBRARY', factsSourceId: '/books/OL60000014M', proposedByStoreId: me.store.id } });
        corrected = http().put(`/v1/admin/isbn-facts/${isbn}`).set('Cookie', admin.cookie).send({ ...GOGGINS, title: fixed, author: 'David Goggins', reason: 'Titre lu sur la couverture' }).then((res) => res);
        await new Promise((resolve) => setTimeout(resolve, 600));
      },
      { timeout: 10_000 },
    );
    expect((await corrected!).status).toBe(204);
    expect(await prisma.book.findUniqueOrThrow({ where: { id: bookId } })).toMatchObject({ title: fixed });
    expect(await prisma.bookEdition.findUniqueOrThrow({ where: { isbn } })).toMatchObject({ factsSource: 'ADMIN' });
  });

  it('review round 2 (P3): a real publish waits for a correction holding the ISBN\'s facts, with or without a stored row', async () => {
    const me = await seller('course-publication');
    for (const stored of [true, false]) {
      const isbn = newIsbn();
      if (stored) {
        sourceHas(isbn, { title: `${PREFIX}course ${randomUUID().slice(0, 6)}`, author: 'David Goggins' }, '/books/OL60000019M');
        await lookup(me, isbn).expect(200);
      }
      // Without a stored row: the source cannot be asked, nothing is kept, the copy is written as typed.
      facts.configured = stored;
      const title = stored ? (await prisma.isbnFacts.findUniqueOrThrow({ where: { isbn } })).title! : `${PREFIX}sans fiche ${randomUUID().slice(0, 6)}`;
      let publishing: Promise<request.Response> | undefined;
      let doneWhileHeld = false;
      // The owner's correction holds the ISBN's facts (`correct`: the lock exclusive).
      await prisma.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('isbn-facts:' || ${isbn}))::text`;
          publishing = create(me, { isbn, title, author: 'David Goggins' }).then((res) => {
            doneWhileHeld = true;
            return res;
          });
          await new Promise((resolve) => setTimeout(resolve, 700));
          expect(doneWhileHeld).toBe(false);
        },
        { timeout: 10_000 },
      );
      expect((await publishing!).status).toBe(201);
      if (!stored) expect(await prisma.isbnFacts.findUnique({ where: { isbn } })).toBeNull();
    }
  });

  it('criterion 13: without an edition only the stored facts change; « Ignorer » dismisses and journals', async () => {
    const me = await seller('sans-edition');
    const isbn = newIsbn();
    sourceHas(isbn, { title: 'Wrong', author: 'Someone' }, '/books/OL50000007M');
    await lookup(me, isbn).expect(200);
    await report(me, isbn, { fields: ['title'] }).expect(201);
    const admin = await account('guichet-2', 'ADMIN');
    await http()
      .put(`/v1/admin/isbn-facts/${isbn}`)
      .set('Cookie', admin.cookie)
      .send({ title: 'Right', author: 'Someone', publisher: null, publishedYear: null, pages: null, language: null, reason: 'Vérifié' })
      .expect(204);
    expect(await prisma.isbnFacts.findUniqueOrThrow({ where: { isbn } })).toMatchObject({ source: 'ADMIN', title: 'Right', publisher: null });
    expect(await prisma.bookEdition.findUnique({ where: { isbn } })).toBeNull();
    const report0 = await prisma.isbnFactsReport.findFirstOrThrow({ where: { isbn } });
    expect(await prisma.auditEntry.count({ where: { action: 'ISBN_FACTS_CORRECTED', subjectType: 'IsbnFactsReport', subjectId: report0.id } })).toBe(1);
    expect((await lookup(me, isbn).expect(200)).body).toMatchObject({ status: 'FOUND', source: 'ADMIN', facts: { title: 'Right' } });

    // « Ignorer »
    const dismissed = newIsbn();
    sourceHas(dismissed, {}, '/books/OL50000008M');
    await lookup(me, dismissed).expect(200);
    await report(me, dismissed, { fields: ['pages'] }).expect(201);
    await http().post(`/v1/admin/isbn-facts/${dismissed}/dismiss`).set('Cookie', admin.cookie).send({}).expect(204);
    const closed = await prisma.isbnFactsReport.findFirstOrThrow({ where: { isbn: dismissed } });
    expect(closed).toMatchObject({ status: 'DISMISSED', closedById: admin.id });
    expect(await prisma.auditEntry.count({ where: { action: 'ISBN_FACTS_REPORT_DISMISSED', subjectId: closed.id } })).toBe(1);
    expect((await prisma.isbnFacts.findUniqueOrThrow({ where: { isbn: dismissed } })).source).toBe('OPEN_LIBRARY');
    await http().post(`/v1/admin/isbn-facts/${dismissed}/dismiss`).set('Cookie', admin.cookie).send({}).expect(404);
    // Reported again after a dismissal: a new open report.
    await report(me, dismissed, { fields: ['pages'] }).expect(201);
  });

  it('review P1: another shop\'s copy or draft, or an unknown id, asks no source; the answer is 404', async () => {
    const owner = await seller('portee');
    const intruder = await seller('portee-2');
    const mine = (await create(owner, { title: `${PREFIX}portee`, author: 'Auteur Témoin' }).expect(201)).body;
    const draft = (await http().post('/v1/seller/drafts').set('Cookie', owner.cookie).expect(201)).body;
    const isbn = newIsbn();
    sourceHas(isbn);
    await http().patch(`/v1/seller/drafts/${draft.id}`).set('Cookie', owner.cookie).send({ revision: draft.revision, book: { isbn, title: GOGGINS.title, author: GOGGINS.author } }).expect(200);
    const asked = facts.asked.length;
    await http().patch(`/v1/seller/listings/${mine.id}`).set('Cookie', intruder.cookie).send({ book: { isbn, title: GOGGINS.title, author: GOGGINS.author } }).expect(404);
    await http().patch(`/v1/seller/listings/${randomUUID()}`).set('Cookie', intruder.cookie).send({ book: { isbn, title: GOGGINS.title, author: GOGGINS.author } }).expect(404);
    await http().post(`/v1/seller/drafts/${draft.id}/publish`).set('Cookie', intruder.cookie).expect(404);
    await http().post(`/v1/seller/drafts/${randomUUID()}/publish`).set('Cookie', intruder.cookie).expect(404);
    expect(facts.asked.length).toBe(asked);
    expect(await prisma.isbnFacts.findUnique({ where: { isbn } })).toBeNull();
  });

  it('review P1 and round 2: an account gets 3 lookups of a one-author book a minute (3 requests each, of its 10), then UNKNOWN; another account still gets FOUND', async () => {
    const greedy = await seller('part');
    const fair = await seller('part-2');
    for (let i = 0; i < 3; i++) {
      const isbn = newIsbn();
      sourceHas(isbn, { author: 'David Goggins' }, `/books/OL6000000${i}M`);
      expect((await lookup(greedy, isbn).expect(200)).body.status).toBe('FOUND');
    }
    const past = newIsbn();
    sourceHas(past, { author: 'David Goggins' }, '/books/OL60000009M');
    expect((await lookup(greedy, past).expect(200)).body.status).toBe('UNKNOWN');
    expect(await prisma.isbnFacts.findUnique({ where: { isbn: past } })).toBeNull();
    expect((await lookup(fair, past).expect(200)).body.status).toBe('FOUND');
  });

  it('review round 2 (P2): a write whose lookup the caller\'s own share stopped is 429, nothing written — create, update and draft publish alike; the source down still writes as typed', async () => {
    const greedy = await seller('part-ecrit');
    const mine = (await create(greedy, { title: `${PREFIX}part-ecrit`, author: 'Auteur Témoin' }).expect(201)).body;
    const draft = (await http().post('/v1/seller/drafts').set('Cookie', greedy.cookie).expect(201)).body;
    const photo = await upload(greedy.store.id);
    const typed = newIsbn();
    sourceHas(typed, {}, '/books/OL60000010M');
    await http()
      .patch(`/v1/seller/drafts/${draft.id}`)
      .set('Cookie', greedy.cookie)
      .send({ revision: draft.revision, book: { isbn: typed, title: 'Titre faux', author: 'Auteur Faux' }, copy: { condition: 'GOOD', priceXaf: 2500 }, photoUploadIds: [photo.id] })
      .expect(200);
    // The account spent its own share on purpose (random ISBNs).
    const share = OPEN_LIBRARY_ACCOUNT_SHARES.for(greedy.id);
    while (share.take());
    const wrong = { isbn: typed, title: 'Titre faux', author: 'Auteur Faux' };
    expect((await create(greedy, wrong).expect(429)).body.error.code).toBe('RATE_LIMITED');
    expect((await http().patch(`/v1/seller/listings/${mine.id}`).set('Cookie', greedy.cookie).send({ book: wrong }).expect(429)).body.error.code).toBe('RATE_LIMITED');
    expect((await http().post(`/v1/seller/drafts/${draft.id}/publish`).set('Cookie', greedy.cookie).expect(429)).body.error.code).toBe('RATE_LIMITED');
    expect(await prisma.bookEdition.findUnique({ where: { isbn: typed } })).toBeNull();
    expect(await prisma.listingDraft.findUnique({ where: { id: draft.id } })).not.toBeNull();
    // The source itself down (not the account's share): written as typed, as criterion 8 says.
    const fair = await seller('part-ecrit-2');
    const down = newIsbn();
    facts.answers.set(down, 'down');
    await create(fair, { isbn: down, title: `${PREFIX}en panne`, author: 'Auteur Témoin' }).expect(201);
    expect(await prisma.bookEdition.findUnique({ where: { isbn: down } })).not.toBeNull();
  });

  it('review round 2 (P2): the draft saved with another ISBN while « Publier » looked the first one up is 409 DRAFT_CHANGED, nothing written; publishing again looks the new one up', async () => {
    const me = await seller('course-brouillon');
    const draft = (await http().post('/v1/seller/drafts').set('Cookie', me.cookie).expect(201)).body;
    const photo = await upload(me.store.id);
    const first = newIsbn();
    const second = newIsbn();
    sourceHas(second, {}, '/books/OL60000016M');
    const saved = (
      await http()
        .patch(`/v1/seller/drafts/${draft.id}`)
        .set('Cookie', me.cookie)
        .send({ revision: draft.revision, book: { isbn: first, title: `${PREFIX}premier`, author: 'Auteur Témoin' }, copy: { condition: 'GOOD', priceXaf: 2500 }, photoUploadIds: [photo.id] })
        .expect(200)
    ).body;
    // The lookup of the first ISBN waits on the source; meanwhile the draft takes the second, with a false title.
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    const find = facts.find.bind(facts);
    facts.find = async (isbn13, deadline, allowance) => {
      if (isbn13 === first) await held;
      return find(isbn13, deadline, allowance);
    };
    try {
      const publishing = http().post(`/v1/seller/drafts/${draft.id}/publish`).set('Cookie', me.cookie).then((res) => res);
      await new Promise((resolve) => setTimeout(resolve, 300));
      await http()
        .patch(`/v1/seller/drafts/${draft.id}`)
        .set('Cookie', me.cookie)
        .send({ revision: saved.revision, book: { isbn: second, title: 'Titre faux', author: 'Auteur Faux' } })
        .expect(200);
      release();
      const res = await publishing;
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('DRAFT_CHANGED');
      expect(res.body.error.details.draft.book.isbn).toBe(second);
    } finally {
      facts.find = find;
    }
    expect(await prisma.bookEdition.findUnique({ where: { isbn: second } })).toBeNull();
    // « Publier » again: the second ISBN is looked up first, and the false title is the lock's 409.
    expect((await http().post(`/v1/seller/drafts/${draft.id}/publish`).set('Cookie', me.cookie).expect(409)).body.error.code).toBe('ISBN_OTHER_BOOK');
    expect(await prisma.bookEdition.findUnique({ where: { isbn: second } })).toBeNull();
  });

  it('review round 2 (P2): a source title of 200 characters and authors of 120 still open « Vérification automatique », its note cut to 300; the lookup never fails on it', async () => {
    const first = await seller('longue');
    const next = await seller('longue-2');
    const isbn = newIsbn();
    facts.answers.set(isbn, 'down');
    await create(first, { isbn, title: `${PREFIX}titre court`, author: 'Auteur Témoin' }).expect(201);
    sourceHas(isbn, { title: 'T'.repeat(200), author: `${'A'.repeat(58)}, ${'B'.repeat(60)}` }, '/books/OL60000017M');
    expect((await lookup(next, isbn).expect(200)).body.status).toBe('CATALOGUE');
    await app.get(IsbnFactsService).checksSettled();
    const opened = await prisma.isbnFactsReport.findFirstOrThrow({ where: { isbn, status: 'OPEN' } });
    expect(opened.note!.length).toBeLessThanOrEqual(300);
    expect(opened.note).toContain('Vérification automatique');
  });

  it('review round 2 (P2): editing the only copy of a book whose language the source gave keeps the source\'s language', async () => {
    const me = await seller('langue');
    const isbn = newIsbn();
    sourceHas(isbn, { title: `${PREFIX}langue ${randomUUID().slice(0, 6)}`, author: 'Autrice Langue', language: 'en' }, '/books/OL60000018M');
    const found = (await lookup(me, isbn).expect(200)).body;
    const made = (await create(me, { isbn, title: found.facts.title, author: found.facts.author }).expect(201)).body;
    expect((await editionOf(made.id)).book.language).toBe('en');
    await http()
      .patch(`/v1/seller/listings/${made.id}`)
      .set('Cookie', me.cookie)
      .send({ book: { isbn, title: found.facts.title, author: found.facts.author, language: 'fr' } })
      .expect(200);
    expect((await editionOf(made.id)).book.language).toBe('en');
  });

  it('review P1: an edition typed while the source was down is checked once by the next shop\'s lookup; a different title opens « Vérification automatique »', async () => {
    const first = await seller('panne');
    const next = await seller('panne-2');
    const isbn = newIsbn();
    facts.answers.set(isbn, 'down');
    await create(first, { isbn, title: `${PREFIX}titre faux`, author: 'Auteur Témoin' }).expect(201);
    sourceHas(isbn, {}, '/books/OL60000011M');
    // The shop that typed it is not asked again; the next one is, once.
    expect((await lookup(first, isbn).expect(200)).body.status).toBe('CATALOGUE');
    expect(await prisma.isbnFactsReport.count({ where: { isbn } })).toBe(0);
    const asked = facts.asked.length;
    expect((await lookup(next, isbn).expect(200)).body.status).toBe('CATALOGUE');
    await app.get(IsbnFactsService).checksSettled();
    expect(facts.asked.length).toBe(asked + 1);
    const opened = await prisma.isbnFactsReport.findFirstOrThrow({ where: { isbn, status: 'OPEN' } });
    expect(opened).toMatchObject({ storeId: next.store.id, reportedById: null, fields: ['title', 'author'] });
    expect(opened.note).toContain(GOGGINS.title);
    await lookup(next, isbn).expect(200);
    await app.get(IsbnFactsService).checksSettled();
    expect(facts.asked.length).toBe(asked + 1);
    expect(await prisma.isbnFactsReport.count({ where: { isbn } })).toBe(1);
    // Review round 3 (P3): the check spent none of the asker's own 10 a minute: 3 lookups of a
    // one-author book (3 requests each) still all answer FOUND.
    for (let n = 0; n < 3; n++) {
      const other = newIsbn();
      sourceHas(other, { author: 'Autrice Seule' }, `/books/OL6000009${n}M`);
      expect((await lookup(next, other).expect(200)).body.status).toBe('FOUND');
    }
  });

  it('review round 3 (P2-2): the source down, another shop\'s lookups of a SELLER edition get CATALOGUE at once; Open Library is asked once within the back-off', async () => {
    const first = await seller('lente');
    const next = await seller('lente-2');
    const third = await seller('lente-3');
    const isbn = newIsbn();
    facts.answers.set(isbn, 'down');
    await create(first, { isbn, title: `${PREFIX}titre en panne`, author: 'Auteur Témoin' }).expect(201);
    facts.answers.set(isbn, 'slow');
    const asked = facts.asked.length;
    const started = Date.now();
    expect((await lookup(next, isbn).expect(200)).body.status).toBe('CATALOGUE');
    expect(Date.now() - started).toBeLessThan(1_500);
    await app.get(IsbnFactsService).checksSettled();
    expect(facts.asked.length).toBe(asked + 1);
    expect((await lookup(next, isbn).expect(200)).body.status).toBe('CATALOGUE');
    expect((await lookup(third, isbn).expect(200)).body.status).toBe('CATALOGUE');
    await app.get(IsbnFactsService).checksSettled();
    expect(facts.asked.length).toBe(asked + 1);
    expect(await prisma.isbnFacts.count({ where: { isbn } })).toBe(0);
  });

  it('review P1: a source\'s title or author with contact details is NONE; such a publisher is dropped, never on an edition', async () => {
    const me = await seller('garde');
    const isbn = newIsbn();
    sourceHas(isbn, { publisher: 'Écrivez sur WhatsApp 6 99 99 99 99' }, '/books/OL60000012M');
    const found = (await lookup(me, isbn).expect(200)).body;
    expect(found).toMatchObject({ status: 'FOUND', facts: { title: GOGGINS.title, publisher: null } });
    const made = (await create(me, { isbn, title: GOGGINS.title, author: GOGGINS.author, publisher: 'Lioncrest Publishing' }).expect(201)).body;
    expect((await editionOf(made.id)).publisher).toBe('Lioncrest Publishing');
    const linked = newIsbn();
    sourceHas(linked, { title: 'Achetez sur www.exemple.com' }, '/books/OL60000013M');
    expect((await lookup(me, linked).expect(200)).body.status).toBe('NONE');
  });

  it('review P3: the only copy of an OPEN_LIBRARY or ADMIN edition cannot take another title with its ISBN (409, the ISBN stays)', async () => {
    const me = await seller('seule');
    for (const source of ['OPEN_LIBRARY', 'ADMIN'] as const) {
      const isbn = newIsbn();
      sourceHas(isbn, { title: `Seule ${source}`, author: 'Autrice Source' }, '/books/OL60000015M');
      await lookup(me, isbn).expect(200);
      const made = (await create(me, { isbn, title: `Seule ${source}`, author: 'Autrice Source' }).expect(201)).body;
      const edition = await editionOf(made.id);
      if (source === 'ADMIN') {
        await prisma.bookEdition.update({ where: { id: edition.id }, data: { factsSource: 'ADMIN' } });
        // Not even the stored facts behind it: the edition's provenance alone holds the ISBN.
        await prisma.isbnFacts.delete({ where: { isbn } });
      }
      const refused = await http().patch(`/v1/seller/listings/${made.id}`).set('Cookie', me.cookie).send({ book: { isbn, title: 'Un autre titre', author: 'Autrice Source' } }).expect(409);
      expect(refused.body.error.code).toBe('ISBN_OTHER_BOOK');
      expect(await prisma.bookEdition.findUniqueOrThrow({ where: { id: edition.id } })).toMatchObject({ isbn, factsSource: source });
    }
  });

  it('review P3: an edition without ISBN matching the source\'s facts takes the ISBN and the source\'s provenance', async () => {
    const me = await seller('reprise');
    const isbn = newIsbn();
    const title = `${PREFIX}reprise ${randomUUID().slice(0, 6)}`;
    const typed = (await create(me, { title, author: 'Auteur Témoin', publisher: 'Clé', pages: 120 }).expect(201)).body;
    const before = await editionOf(typed.id);
    expect(before).toMatchObject({ isbn: null, factsSource: 'SELLER' });
    sourceHas(isbn, { title, author: 'Auteur Témoin', publisher: 'Clé', pages: 120, publishedYear: null, language: null }, '/books/OL60000016M');
    await lookup(me, isbn).expect(200);
    const joined = (await create(me, { isbn, title, author: 'Auteur Témoin' }).expect(201)).body;
    const edition = await editionOf(joined.id);
    expect(edition.id).toBe(before.id);
    expect(edition).toMatchObject({ isbn, factsSource: 'OPEN_LIBRARY', factsSourceId: '/books/OL60000016M' });
  });

  it('review P3: a correction to another work\'s title and author is 409 FACTS_SAME_AS_OTHER_BOOK, nothing written', async () => {
    const me = await seller('jumeau');
    const isbn = newIsbn();
    sourceHas(isbn, { title: 'Titre Jumeau Faux', author: 'Auteur Jumeau' }, '/books/OL60000017M');
    await lookup(me, isbn).expect(200);
    const made = (await create(me, { isbn, title: 'Titre Jumeau Faux', author: 'Auteur Jumeau' }).expect(201)).body;
    const other = await createWork(prisma, { slug: `${PREFIX}jumeau-${randomUUID().slice(0, 8)}`, title: `${PREFIX}Titre Jumeau`, author: 'Auteur Jumeau' }, { publisher: 'Autre' });
    await report(me, isbn, { fields: ['title'] }).expect(201);
    const admin = await account('jumeau-admin', 'ADMIN');
    const res = await http().put(`/v1/admin/isbn-facts/${isbn}`).set('Cookie', admin.cookie).send({ ...GOGGINS, title: `${PREFIX}TITRE jumeau`, author: 'auteur jumeau', language: 'fr', reason: 'Titre lu' }).expect(409);
    expect(res.body.error.code).toBe('FACTS_SAME_AS_OTHER_BOOK');
    expect((await editionOf(made.id)).book.title).toBe('Titre Jumeau Faux');
    expect(await prisma.isbnFactsReport.count({ where: { isbn, status: 'OPEN' } })).toBe(1);
    expect(other.editionId).toBeTruthy();
    // Review round 3 (P3): the stored facts stay the source's.
    expect(await prisma.isbnFacts.findUniqueOrThrow({ where: { isbn } })).toMatchObject({ source: 'OPEN_LIBRARY', title: 'Titre Jumeau Faux' });
  });

  it('story 15-13 (criterion 7): a French sheet corrected to the title and author of an English one is 200 and one result; of a French one, or of no known language, 409', async () => {
    const me = await seller('deux-langues');
    const admin = await account('deux-langues-admin', 'ADMIN');
    const word = `Zw${randomUUID().replace(/[^a-f]/g, '').slice(0, 8)}`;
    /** A French sheet typed with an ISBN, reported; its correction to `title` in French. */
    async function sheet(label: string) {
      const isbn = newIsbn();
      const made = (await create(me, { isbn, title: `${PREFIX}${word} ${label} faux`, author: 'Autrice Deux', language: 'fr' }).expect(201)).body;
      await report(me, isbn, { fields: ['title'] }).expect(201);
      const correct = (title: string, language: string | null, status: number) =>
        http().put(`/v1/admin/isbn-facts/${isbn}`).set('Cookie', admin.cookie).send({ title, author: 'Autrice Deux', publisher: null, publishedYear: null, pages: null, language, reason: 'Titre lu' }).expect(status);
      return { made, correct };
    }
    const printing = (title: string, language: string | null) => createWork(prisma, { slug: `${PREFIX}deux-${randomUUID()}`, title, author: 'Autrice Deux', language }, { publisher: 'Autre' });

    const english = await printing(`${PREFIX}${word} un`, 'en');
    const first = await sheet('un');
    await first.correct(english.title, 'fr', 204);
    const corrected = (await editionOf(first.made.id)).book;
    expect(corrected).toMatchObject({ title: english.title, language: 'fr' });
    const [a, b] = await Promise.all([corrected.id, english.id].map((id) => prisma.$queryRaw<Array<{ workId: string }>>`SELECT "workId" FROM "Book" WHERE "id" = ${id}::uuid`));
    expect(a![0]!.workId).toBe(b![0]!.workId);

    for (const [label, twinLanguage, typed] of [
      ['deux', 'fr', 'fr'],
      ['trois', null, 'fr'],
      ['quatre', 'en', null],
    ] as const) {
      const twin = await printing(`${PREFIX}${word} ${label}`, twinLanguage);
      const other = await sheet(label);
      const res = await other.correct(twin.title, typed, 409);
      expect(res.body.error.code, label).toBe('FACTS_SAME_AS_OTHER_BOOK');
      expect((await editionOf(other.made.id)).book.title).toContain('faux');
    }
  });

  /** A title of this file, unlike any other: each story 15-13 case its own printings. */
  const titled = (label: string) => `${PREFIX}${label} ${randomUUID().slice(0, 8)}`;
  /** A printing the catalogue made (its edition names no shop). */
  const catalogued = (title: string, language: string | null, author = 'Cal Newport') =>
    createWork(prisma, { slug: `${PREFIX}tirage-${randomUUID()}`, title, author, language }, { publisher: 'Autre' });
  /** « Signaler » then « Corriger » `isbn`: the sheet as given, its pages and language included. */
  async function corrector(me: Seller, label: string) {
    const admin = await account(`${label}-admin`, 'ADMIN');
    return async (isbn: string, sheet: { title: string; author: string; language: string | null; pages?: number }, status: number) => {
      expect([200, 201]).toContain((await report(me, isbn, { fields: ['pages'] })).status);
      const res = await http()
        .put(`/v1/admin/isbn-facts/${isbn}`)
        .set('Cookie', admin.cookie)
        .send({ publisher: null, publishedYear: null, pages: null, ...sheet, reason: 'Fiche relue' })
        .expect(status);
      if (status === 409) expect(res.body.error.code).toBe('FACTS_SAME_AS_OTHER_BOOK');
    };
  }
  const groupOf = async (id: string) =>
    (await prisma.$queryRaw<Array<{ workKey: string; workId: string }>>`SELECT "workKey", "workId" FROM "Book" WHERE "id" = ${id}::uuid`)[0]!;

  it('story 15-13 (review P1): printings of one title share a language, or one has none: « Corriger » of the pages alone, or of the same author otherwise written, is 204', async () => {
    const me = await seller('pages');
    const correct = await corrector(me, 'pages');
    const title = titled('pages');
    const isbn = newIsbn();
    const made = (await create(me, { isbn, title, author: 'Cal Newport', language: 'fr' }).expect(201)).body;
    await create(me, { title, author: 'Cal Newport', language: 'en' }).expect(201);
    // Listed without a language: a third printing, with none.
    const unsaid = (await create(me, { title, author: 'Cal Newport' }).expect(201)).body;
    expect((await editionOf(unsaid.id)).book.language).toBeNull();

    await correct(isbn, { title, author: 'Cal Newport', language: 'fr', pages: 321 }, 204);
    expect((await editionOf(made.id)).pages).toBe(321);
    // Two printings in one language.
    await catalogued(title, 'fr');
    await correct(isbn, { title, author: 'Cal Newport', language: 'fr', pages: 322 }, 204);
    await correct(isbn, { title: title.toUpperCase(), author: 'Newport, Cal', language: 'fr', pages: 323 }, 204);
    expect(await editionOf(made.id)).toMatchObject({ pages: 323, book: { title: title.toUpperCase(), author: 'Newport, Cal' } });

    // The language alone changes: known languages only are compared.
    await correct(isbn, { title, author: 'Cal Newport', language: 'en' }, 409);
    await correct(isbn, { title, author: 'Cal Newport', language: 'de' }, 204);
    await correct(isbn, { title, author: 'Cal Newport', language: null }, 204);
    await correct(isbn, { title, author: 'Cal Newport', language: 'fr' }, 409);
    expect((await editionOf(made.id)).book.language).toBeNull();
  });

  it('story 15-13 (review P3-3): the twin of a correction is compared as printings are grouped; a « Collectif » one exactly', async () => {
    const me = await seller('cle');
    const correct = await corrector(me, 'cle');
    for (const [typed, twin] of [
      ['Cal Newport', 'Newport, Cal'],
      ['Collectif', 'Collectif'],
    ] as const) {
      const title = titled('cle');
      const isbn = newIsbn();
      const made = (await create(me, { isbn, title: `${title} faux`, author: typed, language: 'fr' }).expect(201)).body;
      await catalogued(title, 'fr', twin);
      await correct(isbn, { title, author: typed, language: 'fr' }, 409);
      expect((await editionOf(made.id)).book.title).toBe(`${title} faux`);
      // Its own title and author again, a twin of them born meanwhile: the pages alone are corrected.
      await catalogued(`${title} faux`, 'fr', typed);
      await correct(isbn, { title: `${title} faux`, author: typed, language: 'fr', pages: 99 }, 204);
    }
  });

  it('story 15-13 (review P2-1): a source’s edition on a printing only shops typed writes the source’s title and author on it; the same facts again are no 409', async () => {
    const [first, second] = [await seller('source-un'), await seller('source-deux')];
    const title = titled('source');
    const typed = (await create(first, { title, author: 'Newport, Cal', language: 'fr' }).expect(201)).body;
    const before = (await editionOf(typed.id)).book;
    const group = await groupOf(before.id);

    const isbn = newIsbn();
    sourceHas(isbn, { title: title.toUpperCase(), author: 'Cal Newport', language: 'fr' }, '/books/OL60000020M');
    for (let copy = 0; copy < 2; copy++) {
      const made = (await create(second, { isbn, title, author: 'Cal Newport' }).expect(201)).body;
      expect((await editionOf(made.id)).book).toMatchObject({ id: before.id, slug: before.slug, title: title.toUpperCase(), author: 'Cal Newport' });
    }
    // The same compared title and author: nothing regroups.
    expect(await groupOf(before.id)).toEqual(group);
  });

  it('story 15-13 (review P2-1): the lone holder adding the ISBN to their typed copy takes the source’s title and author', async () => {
    const me = await seller('source-seul');
    const title = titled('seul');
    const typed = (await create(me, { title, author: 'Newport, Cal', language: 'fr' }).expect(201)).body;
    const before = await editionOf(typed.id);
    const isbn = newIsbn();
    // No publisher, year or pages: the copy's own typed edition takes the ISBN and the source's provenance.
    sourceHas(isbn, { title, author: 'Cal Newport', publisher: null, publishedYear: null, pages: null, language: 'fr' }, '/books/OL60000021M');
    await http()
      .patch(`/v1/seller/listings/${typed.id}`)
      .set('Cookie', me.cookie)
      .send({ book: { isbn, title, author: 'Cal Newport', language: 'fr' } })
      .expect(200);
    expect(await editionOf(typed.id)).toMatchObject({ id: before.id, factsSource: 'OPEN_LIBRARY', book: { id: before.bookId, author: 'Cal Newport' } });
    const again = (await create(me, { isbn, title, author: 'Cal Newport' }).expect(201)).body;
    expect((await editionOf(again.id)).id).toBe(before.id);
  });

  it('story 15-13 (review P2-1): a source’s or the owner’s text on the printing is kept; the facts of another ISBN, spelt otherwise, join it, again and in the studio’s warning', async () => {
    for (const source of ['OPEN_LIBRARY', 'ADMIN'] as const) {
      const [first, second] = [await seller(`garde-${source.toLowerCase()}-un`), await seller(`garde-${source.toLowerCase()}-deux`)];
      const title = titled('garde');
      const [one, two] = [newIsbn(), newIsbn()];
      sourceHas(one, { title, author: 'Newport, Cal', language: 'fr' }, '/books/OL60000022M');
      const held = (await create(first, { isbn: one, title, author: 'Newport, Cal' }).expect(201)).body;
      const printing = (await editionOf(held.id)).book;
      if (source === 'ADMIN') await prisma.bookEdition.updateMany({ where: { isbn: one }, data: { factsSource: 'ADMIN' } });

      sourceHas(two, { title, author: 'Cal Newport', publisher: 'Autre éditeur', language: 'fr' }, '/books/OL60000023M');
      for (let copy = 0; copy < 2; copy++) {
        const made = (await create(second, { isbn: two, title, author: 'Cal Newport' }).expect(201)).body;
        expect((await editionOf(made.id)).book).toMatchObject({ id: printing.id, author: 'Newport, Cal' });
      }
      // Another book's title with that ISBN stays refused.
      const refused = await create(second, { isbn: two, title: `${title} autre`, author: 'Cal Newport' }).expect(409);
      expect(refused.body.error.code).toBe('ISBN_OTHER_BOOK');

      const reader = await account(`garde-${source.toLowerCase()}-lecteur`);
      const asked = await http().post('/v1/requests').set('Cookie', reader.cookie).send({ city: second.store.city, title, bookSlug: printing.slug }).expect(201);
      const draft = (await http().post('/v1/seller/drafts').set('Cookie', second.cookie).expect(201)).body;
      await http()
        .patch(`/v1/seller/drafts/${draft.id}`)
        .set('Cookie', second.cookie)
        .send({ revision: draft.revision, requestId: asked.body.id, book: { isbn: two, title, author: 'Cal Newport', language: 'fr' }, copy: { condition: 'GOOD', priceXaf: 2500 } })
        .expect(200);
      const seen = (await http().get(`/v1/seller/drafts/${draft.id}`).set('Cookie', second.cookie).expect(200)).body;
      expect(seen.request).toMatchObject({ id: asked.body.id, mismatch: null });
    }
  });

  it('story 15-13 (review P3-2): the lone holder of a source’s printing, the ISBN taken out of the form, never respells the source’s author', async () => {
    const me = await seller('auteur-source');
    const isbn = newIsbn();
    const title = titled('auteur');
    sourceHas(isbn, { title, author: 'Cal Newport', publisher: null, publishedYear: null, pages: null, language: 'fr' }, '/books/OL60000024M');
    const made = (await create(me, { isbn, title, author: 'Cal Newport' }).expect(201)).body;
    const before = (await editionOf(made.id)).book;
    await http().patch(`/v1/seller/listings/${made.id}`).set('Cookie', me.cookie).send({ book: { title, author: 'Newport, Cal', language: 'fr' } }).expect(200);
    expect((await editionOf(made.id)).book).toMatchObject({ id: before.id, author: 'Cal Newport' });
  });

  it('story 15-13: the ISBN taken out of the form and another language typed: the copy leaves the source’s printing, which keeps its own', async () => {
    const me = await seller('isbn-retire');
    const isbn = newIsbn();
    const title = `${PREFIX}retire ${randomUUID().slice(0, 6)}`;
    sourceHas(isbn, { title, author: 'Autrice Retrait', language: 'en' }, '/books/OL60000019M');
    await lookup(me, isbn).expect(200);
    const made = (await create(me, { isbn, title, author: 'Autrice Retrait' }).expect(201)).body;
    const source = (await editionOf(made.id)).book;
    await http().patch(`/v1/seller/listings/${made.id}`).set('Cookie', me.cookie).send({ book: { title, author: 'Autrice Retrait', language: 'fr' } }).expect(200);
    const moved = (await editionOf(made.id)).book;
    expect(moved.id).not.toBe(source.id);
    expect(moved.language).toBe('fr');
    expect(await prisma.book.findUniqueOrThrow({ where: { id: source.id } })).toMatchObject({ language: 'en', slug: source.slug });
  });

  it('story 15-13 (review 2, P2-A): a source never rewrites a catalogue printing’s title or author; the same facts again are no 409', async () => {
    const me = await seller('catalogue-texte');
    const tag = randomUUID().slice(0, 6);
    const catalogue = await createWork(prisma, { slug: `${PREFIX}catalogue-${randomUUID()}`, title: `Élan ${tag}`, author: 'Cal Newport', language: 'fr' });
    const isbn = newIsbn();
    const typed = { isbn, title: `ELAN ${tag}`, author: 'newport cal' };
    sourceHas(isbn, { title: typed.title, author: typed.author, language: 'fr' }, '/books/OL60000030M');
    for (let copy = 0; copy < 2; copy++) {
      const made = (await create(me, typed).expect(201)).body;
      expect((await editionOf(made.id)).book).toMatchObject({ id: catalogue.id, title: `Élan ${tag}`, author: 'Cal Newport' });
    }
  });

  it('story 15-13 (review 2, P2-B): a source respells a shared printing; a shop’s unchanged edit with its own ISBN is no 409', async () => {
    const [a, b, c] = [await seller('garde-isbn-a'), await seller('garde-isbn-b'), await seller('garde-isbn-c')];
    const title = titled('respelt');
    const [x, y] = [newIsbn(), newIsbn()];
    const typed = { isbn: x, title, author: 'Newport, Cal', language: 'fr' };
    const mine = (await create(a, typed).expect(201)).body;
    await create(c, typed).expect(201);
    const before = await editionOf(mine.id);

    sourceHas(y, { title, author: 'Cal Newport', publisher: 'Autre éditeur', language: 'fr' }, '/books/OL60000031M');
    const other = (await create(b, { isbn: y, title, author: 'Cal Newport' }).expect(201)).body;
    expect((await editionOf(other.id)).book).toMatchObject({ id: before.bookId, author: 'Cal Newport' });

    await http().patch(`/v1/seller/listings/${mine.id}`).set('Cookie', a.cookie).send({ book: typed }).expect(200);
    expect(await editionOf(mine.id)).toMatchObject({ id: before.id, isbn: x, book: { id: before.bookId, author: 'Cal Newport' } });
  });

  it('story 15-13 (review 2, P3-B): the studio’s warning reads the language the source gives for an ISBN no edition holds yet', async () => {
    const me = await seller('langue-source');
    const title = titled('langue');
    // « Collectif » groups with no other book: only the printing the publish would join answers.
    const fr = await createWork(prisma, { slug: `${PREFIX}langue-${randomUUID()}`, title, author: 'Collectif', language: 'fr' });
    const reader = await account('langue-source-lecteur');
    const asked = await http().post('/v1/requests').set('Cookie', reader.cookie).send({ city: me.store.city, title, bookSlug: fr.slug }).expect(201);
    const isbn = newIsbn();
    sourceHas(isbn, { title, author: 'Collectif', language: 'en' }, '/books/OL60000032M');
    await lookup(me, isbn).expect(200);
    const draft = (await http().post('/v1/seller/drafts').set('Cookie', me.cookie).expect(201)).body;
    await http()
      .patch(`/v1/seller/drafts/${draft.id}`)
      .set('Cookie', me.cookie)
      .send({ revision: draft.revision, requestId: asked.body.id, book: { isbn, title, author: 'Collectif', language: 'fr' }, copy: { condition: 'GOOD', priceXaf: 2500 } })
      .expect(200);
    const seen = (await http().get(`/v1/seller/drafts/${draft.id}`).set('Cookie', me.cookie).expect(200)).body;
    expect(seen.request).toMatchObject({ id: asked.body.id, mismatch: 'BOOK' });
    // As the warning said: the publish makes the English book, which answers nothing.
    const photo = await upload(me.store.id);
    await http().patch(`/v1/seller/drafts/${draft.id}`).set('Cookie', me.cookie).send({ revision: seen.revision, photoUploadIds: [photo.id] }).expect(200);
    await http().post(`/v1/seller/drafts/${draft.id}/publish`).set('Cookie', me.cookie).expect(200);
    expect((await prisma.bookRequest.findUniqueOrThrow({ where: { id: asked.body.id } })).status).toBe('OPEN');
    expect(await prisma.book.findMany({ where: { title }, orderBy: { createdAt: 'asc' }, select: { language: true } })).toEqual([{ language: 'fr' }, { language: 'en' }]);
  });

  it('review round 3 (P3): « Corriger » an ISBN the source said NONE of over an edition typed by hand stores the owner\'s facts as FOUND (ADMIN); a title with a phone is 400 TEXT_CONTAINS_PHONE', async () => {
    const me = await seller('aucune-fiche');
    const isbn = newIsbn();
    facts.answers.set(isbn, null);
    expect((await lookup(me, isbn).expect(200)).body.status).toBe('NONE');
    expect((await prisma.isbnFacts.findUniqueOrThrow({ where: { isbn } })).status).toBe('NONE');
    // NONE alone is nothing to report; the copy typed by hand makes an edition, reported.
    expect((await report(me, isbn, { fields: ['title'] }).expect(404)).body.error.code).toBe('FACTS_NOT_FOUND');
    const made = (await create(me, { isbn, title: `${PREFIX}titre à la main`, author: 'Autrice Vérifiée' }).expect(201)).body;
    await report(me, isbn, { fields: ['title'] }).expect(201);
    const admin = await account('aucune-admin', 'ADMIN');
    const body = { title: 'Titre Vérifié', author: 'Autrice Vérifiée', publisher: null, publishedYear: 2001, pages: null, language: 'fr', reason: 'Livre en main' };
    const phone = (await http().put(`/v1/admin/isbn-facts/${isbn}`).set('Cookie', admin.cookie).send({ ...body, title: 'Appelez le 6 77 12 34 56' }).expect(400)).body.error;
    expect(phone).toMatchObject({ code: 'VALIDATION_FAILED', details: [{ field: 'title', rules: ['TEXT_CONTAINS_PHONE'] }] });
    expect((await prisma.isbnFacts.findUniqueOrThrow({ where: { isbn } })).status).toBe('NONE');
    await http().put(`/v1/admin/isbn-facts/${isbn}`).set('Cookie', admin.cookie).send(body).expect(204);
    expect(await prisma.isbnFacts.findUniqueOrThrow({ where: { isbn } })).toMatchObject({ status: 'FOUND', source: 'ADMIN', title: 'Titre Vérifié', publishedYear: 2001 });
    expect(await editionOf(made.id)).toMatchObject({ factsSource: 'ADMIN', publishedYear: 2001, book: { title: 'Titre Vérifié' } });
    // Never asked again: FOUND (ADMIN), not a NONE past its 30 days.
    await prisma.isbnFacts.update({ where: { isbn }, data: { checkedAt: new Date(Date.now() - 31 * 24 * 3600 * 1000) } });
    const asked = facts.asked.length;
    expect((await lookup(me, isbn).expect(200)).body.edition).toMatchObject({ title: 'Titre Vérifié' });
    await app.get(IsbnFactsService).checksSettled();
    expect(facts.asked.length).toBe(asked);
  });

  it('review round 3 (P3): a report on an ISBN whose edition was deleted stays on the guichet and is corrected on the stored facts only; without facts a new report is 404', async () => {
    const me = await seller('edition-partie');
    const isbn = newIsbn();
    facts.answers.set(isbn, 'down');
    const made = (await create(me, { isbn, title: `${PREFIX}édition partie`, author: 'Auteur Parti' }).expect(201)).body;
    await report(me, isbn, { fields: ['title'], note: 'Titre faux' }).expect(201);
    const edition = await editionOf(made.id);
    await prisma.listing.delete({ where: { id: made.id } });
    await prisma.bookEdition.delete({ where: { id: edition.id } });
    await prisma.book.delete({ where: { id: edition.bookId } });
    // No edition, no stored facts: nothing Binah shows to report.
    expect((await report(me, isbn, { fields: ['author'] }).expect(404)).body.error.code).toBe('FACTS_NOT_FOUND');
    const admin = await account('edition-partie-admin', 'ADMIN');
    const rows = (await http().get('/v1/admin/isbn-facts/reports').set('Cookie', admin.cookie).expect(200)).body.items;
    expect(rows.find((r: { isbn13: string }) => r.isbn13 === isbn)).toMatchObject({ isbn13: isbn, editionsOfWork: 0, shops: 1, notes: ['Titre faux'] });
    await http()
      .put(`/v1/admin/isbn-facts/${isbn}`)
      .set('Cookie', admin.cookie)
      .send({ title: 'Titre Juste', author: 'Auteur Parti', publisher: null, publishedYear: null, pages: null, language: null, reason: 'Vérifié' })
      .expect(204);
    expect(await prisma.isbnFacts.findUniqueOrThrow({ where: { isbn } })).toMatchObject({ status: 'FOUND', source: 'ADMIN', title: 'Titre Juste' });
    expect(await prisma.isbnFactsReport.findFirstOrThrow({ where: { isbn } })).toMatchObject({ status: 'CORRECTED' });
    expect(await prisma.bookEdition.findUnique({ where: { isbn } })).toBeNull();
  });

  it('criterion 14: roles, shops apart, invalid ISBN, and the 11th lookup in a minute is 429', async () => {
    const me = await seller('roles');
    const other = await seller('roles-2');
    const reader = await account('lecteur');
    const isbn = newIsbn();
    sourceHas(isbn);
    // Signed out 401; a reader 403.
    await http().get(`/v1/seller/editions/by-isbn?isbn=${isbn}`).expect(401);
    await http().post(`/v1/seller/isbn-facts/${isbn}/reports`).send({ fields: ['title'] }).expect(401);
    await lookup(reader, isbn).expect(403);
    await report(reader, isbn, { fields: ['title'] }).expect(403);
    // The admin routes hide themselves (story 10-07): 404 to a seller, a reader and the signed out.
    for (const who of [me, reader]) {
      await http().get('/v1/admin/isbn-facts/reports').set('Cookie', who.cookie).expect(404);
      await http().put(`/v1/admin/isbn-facts/${isbn}`).set('Cookie', who.cookie).send({ ...GOGGINS, reason: 'x' }).expect(404);
      await http().post(`/v1/admin/isbn-facts/${isbn}/dismiss`).set('Cookie', who.cookie).send({}).expect(404);
    }
    await http().get('/v1/admin/isbn-facts/reports').expect(404);
    // Invalid ISBN: 400, nothing asked.
    const asked = facts.asked.length;
    for (const typed of ['9782266261547', 'abc', '', '9'.repeat(40)]) expect((await lookup(me, typed).expect(400)).body.error.code).toBe('ISBN_INVALID');
    expect(facts.asked.length).toBe(asked);
    // An ISBN-10 is its ISBN-13.
    expect((await lookup(me, '2070360024').expect(200)).body.isbn13).toBe('9782070360024');
    usedIsbns.push('9782070360024');
    // Shops apart: one shop's report never touches another's.
    await lookup(me, isbn).expect(200);
    await report(me, isbn, { fields: ['title'], note: 'Boutique un' }).expect(201);
    await report(other, isbn, { fields: ['author'] }).expect(201);
    const reports = await prisma.isbnFactsReport.findMany({ where: { isbn, status: 'OPEN' }, orderBy: { createdAt: 'asc' } });
    expect(reports.map((r) => [r.storeId, r.fields, r.note])).toEqual([
      [me.store.id, ['title'], 'Boutique un'],
      [other.store.id, ['author'], null],
    ]);
    // A shop waiting for review cannot look up.
    await prisma.store.update({ where: { id: other.store.id }, data: { status: 'PENDING' } });
    expect((await lookup(other, isbn).expect(403)).body.error.code).toBe('SHOP_NOT_APPROVED');

    // The real limit: 10 lookups a minute per account.
    const saved = process.env.ISBN_LOOKUP_ACCOUNT_LIMIT;
    delete process.env.ISBN_LOOKUP_ACCOUNT_LIMIT;
    try {
      const busy = await seller('limite');
      for (let i = 0; i < 10; i++) await lookup(busy, isbn).expect(200);
      expect((await lookup(busy, isbn).expect(429)).body.error.code).toBe('RATE_LIMITED');
    } finally {
      process.env.ISBN_LOOKUP_ACCOUNT_LIMIT = saved;
    }
  });
});
