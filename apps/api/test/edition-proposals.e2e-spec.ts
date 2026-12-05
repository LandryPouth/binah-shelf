import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PROPOSALS_PER_DAY } from '../src/catalog/public/index.js';
import type { Role as UserRole } from '../src/generated/prisma/enums.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createWork } from './fixtures/works.js';

/** Everything this file creates starts with this prefix (or is a work its shops proposed) and is deleted by it. */
const PREFIX = 'e2e-proposals-';
const READER_PASS = 'lecture8';
const PROOF = process.env.EDGE_PROXY_SECRET!;

let ipCount = 0;
/** One client address per test: the file stays under the 120 requests a minute of one client. */
const nextIp = () => `10.43.${Math.floor(++ipCount / 250)}.${ipCount % 250}`;

function cookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown;
  const all = Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  return all.map((c) => c.split(';')[0]).join('; ');
}

/** A word no other test file uses, so the searches below find only this file's books. */
const unique = (word: string) => `${word}${randomUUID().replace(/[^a-f]/g, '').slice(0, 6)}`;

/**
 * « Neuf », 2 500 F, quantity 1, published. A new copy publishes without photo (story 04-03, merged
 * after 04-04): these tests are about the reference; a used copy's photo rule on a proposal is
 * pinned in « a used copy of a proposed reference needs its photo ».
 */
const COPY = { condition: 'NEW', priceXaf: 2500, quantity: 1, publish: true };

/** Valid ISBNs no seed book has (check digits computed): an ISBN-13 for each test, and an ISBN-10. */
function isbn13(seed: number): string {
  const first12 = `97899${String(seed).padStart(7, '0')}`;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(first12[i]) * (i % 2 === 0 ? 1 : 3);
  return `${first12}${(10 - (sum % 10)) % 10}`;
}
let isbnSeed = Math.floor(Math.random() * 9_000_000);
const nextIsbn = () => isbn13(++isbnSeed % 10_000_000);

describe('a seller proposes a missing book: /v1/seller/editions (story 04-04)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ip = nextIp();
  const storeIds: string[] = [];
  const http = () => {
    const agent = request(app.getHttpServer());
    const at = <T extends request.Test>(test: T) => test.set('x-binah-client-ip', ip).set('x-binah-edge', PROOF);
    return {
      get: (url: string) => at(agent.get(url)),
      post: (url: string) => at(agent.post(url)),
      patch: (url: string) => at(agent.patch(url)),
      put: (url: string) => at(agent.put(url)),
    };
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
  });

  beforeEach(() => {
    ip = nextIp();
  });

  afterAll(async () => {
    const proposed = await prisma.bookEdition.findMany({ where: { proposedByStoreId: { in: storeIds } }, select: { id: true, bookId: true } });
    const books = await prisma.book.findMany({ where: { slug: { startsWith: PREFIX } }, select: { id: true } });
    const bookIds = [...books.map((b) => b.id), ...proposed.map((e) => e.bookId)];
    await prisma.listing.deleteMany({ where: { OR: [{ storeId: { in: storeIds } }, { bookId: { in: bookIds } }] } });
    await prisma.photoUpload.deleteMany({ where: { storeId: { in: storeIds } } });
    await prisma.bookEdition.deleteMany({ where: { OR: [{ id: { in: proposed.map((e) => e.id) } }, { bookId: { in: bookIds } }] } });
    await prisma.book.deleteMany({ where: { id: { in: bookIds } } });
    await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
    const users = await prisma.user.findMany({ where: { email: { startsWith: PREFIX, endsWith: '@example.com' } }, select: { id: true } });
    const userIds = users.map((u) => u.id);
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  async function account(label: string, role: UserRole = 'READER') {
    const email = `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
    const res = await http().post('/v1/auth/register').send({ name: label, email, password: READER_PASS }).expect(201);
    const user = await prisma.user.update({ where: { email }, data: { role }, select: { id: true } });
    return { id: user.id, cookie: cookieHeader(res) };
  }

  /** A SELLER account owning an approved shop. */
  async function seller(label: string) {
    const who = await account(label, 'SELLER');
    const store = await prisma.store.create({
      data: {
        slug: `${PREFIX}${label}-${randomUUID().slice(0, 8)}`,
        name: `Boutique ${label}`,
        district: 'Bastos',
        ownerId: who.id,
        status: 'APPROVED',
        reviewedAt: new Date(),
        reviewedById: who.id,
      },
    });
    storeIds.push(store.id);
    return { ...who, store };
  }

  /** An approved work of the catalogue with its one edition. */
  async function catalogueWork(title: string, author: string, edition: Parameters<typeof createWork>[2] = {}) {
    return createWork(prisma, { slug: `${PREFIX}${randomUUID().slice(0, 8)}`, title, author }, edition);
  }

  const propose = (cookie: string, body: Record<string, unknown>) =>
    http().post('/v1/seller/editions').set('Cookie', cookie).send({ copy: COPY, ...body });
  const newBook = (title: string, author: string, edition: Record<string, unknown> = {}) => ({
    work: { title, author, language: 'fr', rayon: 'ROMANS' },
    edition,
  });
  const readerSearch = (q: string) => http().get('/v1/search').query({ q }).expect(200);
  const sellerSearch = (cookie: string, q: string) => http().get('/v1/seller/editions').query({ q }).set('Cookie', cookie).expect(200);
  /** Approved as the desk will (story 04-05), set directly: the edition and its work. */
  const approve = async (editionId: string) => {
    const edition = await prisma.bookEdition.update({ where: { id: editionId }, data: { status: 'APPROVED', reviewedAt: new Date() } });
    await prisma.book.update({ where: { id: edition.bookId }, data: { status: 'APPROVED' } });
  };

  it('a proposal waits and its copy is hidden', async () => {
    const me = await seller('orage');
    const title = `Sous l'orage ${unique('zq')}`;
    const res = await propose(me.cookie, newBook(title, 'Seydou Badian')).expect(201);
    expect(res.body).toMatchObject({
      outcome: 'PROPOSED',
      edition: { title, author: 'Seydou Badian', status: 'PENDING_REVIEW', isbn: null },
      listing: { status: 'PUBLISHED', waitingReview: true },
    });

    const edition = await prisma.bookEdition.findUniqueOrThrow({ where: { id: res.body.edition.id }, include: { book: true } });
    expect(edition).toMatchObject({ status: 'PENDING_REVIEW', proposedByStoreId: me.store.id, duplicateOfEditionId: null, duplicateScore: null });
    expect(edition.submittedAt).toBeInstanceOf(Date);
    expect(edition.book).toMatchObject({ status: 'PENDING_REVIEW', title, author: 'Seydou Badian', language: 'fr', rayon: 'ROMANS' });
    const [listing] = await prisma.listing.findMany({ where: { storeId: me.store.id } });
    expect(listing).toMatchObject({ id: res.body.listing.id, editionId: edition.id, status: 'PUBLISHED' });

    // In no reader answer: the search, the live search, the book page, the shop's page.
    const words = title.split(' ').at(-1)!;
    expect((await readerSearch(words)).body.items).toEqual([]);
    expect((await http().get('/v1/search/suggest').query({ q: words }).expect(200)).body.items).toEqual([]);
    await http().get(`/v1/books/${edition.book.slug}`).expect(404);
    const shopPage = await http().get('/v1/search').query({ store: me.store.slug }).expect(200);
    expect(shopPage.body.items).toEqual([]);
  });

  it('ISBN-10 stored as 13, bad checksum refused', async () => {
    const me = await seller('isbn');
    // 2-7087-0123-1 is the ISBN-10 of 978-2-7087-0123-6; checked first that no seed edition holds it.
    const held = await prisma.bookEdition.findUnique({ where: { isbn: '9782708701236' } });
    const isbn10 = held ? null : '2-7087-0123-1';
    if (isbn10) {
      const res = await propose(me.cookie, newBook(`Livre ${unique('isbndix')}`, 'Auteur Isbn', { isbn: isbn10 })).expect(201);
      expect(res.body.edition.isbn).toBe('9782708701236');
      expect((await prisma.bookEdition.findUniqueOrThrow({ where: { id: res.body.edition.id } })).isbn).toBe('9782708701236');
    }
    const before = await prisma.bookEdition.count();
    const bad = await propose(me.cookie, newBook(`Livre ${unique('isbnfaux')}`, 'Auteur Isbn', { isbn: '2-7087-0123-0' })).expect(400);
    expect(bad.body.error.code).toBe('ISBN_INVALID');
    const bad13 = await propose(me.cookie, newBook(`Livre ${unique('isbnfaux')}`, 'Auteur Isbn', { isbn: '9782708701231' })).expect(400);
    expect(bad13.body.error.code).toBe('ISBN_INVALID');
    expect(await prisma.bookEdition.count()).toBe(before);
    expect(isbn10).not.toBeNull();
  });

  it('a known ISBN forces its edition', async () => {
    const me = await seller('connu');
    const isbn = nextIsbn();
    const known = await catalogueWork(`Ville ${unique('connue')}`, 'Eza Boto', { isbn, publisher: 'Présence Africaine' });
    const [books, editions, listings] = await Promise.all([prisma.book.count(), prisma.bookEdition.count(), prisma.listing.count()]);
    const res = await propose(me.cookie, newBook('Un autre titre', 'Quelqu’un', { isbn: `${isbn.slice(0, 3)}-${isbn.slice(3)}` })).expect(409);
    expect(res.body.error.code).toBe('ISBN_EXISTS');
    expect(res.body.error.details.edition).toMatchObject({ id: known.editionId, workId: known.id, title: known.title, isbn, status: 'APPROVED' });
    expect([await prisma.book.count(), await prisma.bookEdition.count(), await prisma.listing.count()]).toEqual([books, editions, listings]);
  });

  it('a pending ISBN attaches the copy and reveals nothing', async () => {
    const shopA = await seller('premier');
    const shopB = await seller('second');
    const isbn = nextIsbn();
    const title = `Secret ${unique('titre')}`;
    const first = await propose(shopA.cookie, newBook(title, 'Auteur Secret', { isbn, publisher: 'Éditeur Secret', publishedYear: 1999 })).expect(201);
    const pendingId = first.body.edition.id as string;
    const editions = await prisma.bookEdition.count();

    const res = await propose(shopB.cookie, newBook('Titre de B', 'Auteur de B', { isbn })).expect(201);
    expect(res.body).toEqual({ outcome: 'ISBN_UNDER_REVIEW', edition: null, listing: { id: expect.any(String), status: 'PUBLISHED', waitingReview: true } });
    expect(await prisma.bookEdition.count()).toBe(editions);
    const [copyOfB] = await prisma.listing.findMany({ where: { storeId: shopB.store.id } });
    expect(copyOfB).toMatchObject({ id: res.body.listing.id, editionId: pendingId, status: 'PUBLISHED' });
    const text = JSON.stringify(res.body);
    for (const secret of [pendingId, title, 'Auteur Secret', 'Éditeur Secret', '1999', shopA.store.slug, shopA.store.name, shopA.store.id, isbn])
      expect(text).not.toContain(secret);
    // The pending reference stays hidden from shop B, even by its ISBN.
    expect((await sellerSearch(shopB.cookie, isbn)).body.items).toEqual([]);
    // Shop B cannot list a second copy of it by its id either.
    const direct = await http().post('/v1/seller/listings').set('Cookie', shopB.cookie).send({ ...COPY, editionId: pendingId }).expect(404);
    expect(direct.body.error.code).toBe('EDITION_NOT_FOUND');
    // Nor read it through the copy's work: no reader answer has it.
    expect((await readerSearch(title.split(' ')[1]!)).body.items).toEqual([]);
  });

  it('similar works must be dismissed', async () => {
    const me = await seller('similaire');
    const word = unique('cruelle');
    const known = await catalogueWork(`Ville ${word}`, 'Eza Boto');
    const typo = `Ville ${word.slice(0, -1)}`;
    const before = await prisma.bookEdition.count();
    const res = await propose(me.cookie, newBook(typo, 'Eza Boto')).expect(409);
    expect(res.body.error.code).toBe('SIMILAR_EXISTS');
    const suggestions = res.body.error.details.suggestions as Array<{ id: string }>;
    expect(suggestions.length).toBeGreaterThan(0);
    expect(suggestions.length).toBeLessThanOrEqual(5);
    expect(suggestions.map((s) => s.id)).toContain(known.editionId);
    expect(await prisma.bookEdition.count()).toBe(before);

    const created = await propose(me.cookie, { ...newBook(typo, 'Eza Boto'), notADuplicate: true }).expect(201);
    const edition = await prisma.bookEdition.findUniqueOrThrow({ where: { id: created.body.edition.id } });
    expect(edition.duplicateOfEditionId).toBe(known.editionId);
    expect(edition.duplicateScore).toBeGreaterThanOrEqual(50);
    expect(edition.duplicateScore).toBeLessThan(100);
  });

  it('another shop\'s pending reference is never a suggestion, but is the desk\'s duplicate', async () => {
    const shopA = await seller('doublon-a');
    const shopB = await seller('doublon-b');
    const title = `Doublon ${unique('jour')}`;
    const first = await propose(shopA.cookie, newBook(title, 'Auteur Doublon')).expect(201);
    // Shop B proposes the same book the same day: no suggestion names A's, and both wait.
    const second = await propose(shopB.cookie, newBook(title, 'Auteur Doublon')).expect(201);
    expect(JSON.stringify(second.body)).not.toContain(first.body.edition.id);
    const edition = await prisma.bookEdition.findUniqueOrThrow({ where: { id: second.body.edition.id } });
    expect(edition).toMatchObject({ status: 'PENDING_REVIEW', duplicateOfEditionId: first.body.edition.id, duplicateScore: 100 });
    // Shop A's own pending one is suggested to shop A.
    const again = await propose(shopA.cookie, newBook(title, 'Auteur Doublon')).expect(409);
    expect(again.body.error.details.suggestions).toEqual([expect.objectContaining({ id: first.body.edition.id, status: 'PENDING_REVIEW' })]);
  });

  it('pending is visible to its shop only', async () => {
    const shopA = await seller('visible-a');
    const shopB = await seller('visible-b');
    const word = unique('visible');
    const res = await propose(shopA.cookie, newBook(`Fiche ${word}`, 'Auteur Visible')).expect(201);
    const mine = await sellerSearch(shopA.cookie, word);
    expect(mine.body.items).toEqual([expect.objectContaining({ id: res.body.edition.id, status: 'PENDING_REVIEW', title: `Fiche ${word}` })]);
    expect((await sellerSearch(shopB.cookie, word)).body.items).toEqual([]);
    expect((await readerSearch(word)).body.items).toEqual([]);
    // Shop A lists a second copy of its own pending edition: it waits too.
    const second = await http().post('/v1/seller/listings').set('Cookie', shopA.cookie).send({ ...COPY, editionId: res.body.edition.id }).expect(201);
    expect(second.body).toMatchObject({ status: 'PUBLISHED', waitingReview: true });
  });

  it('only the proposer edits, only while pending', async () => {
    const shopA = await seller('edite-a');
    const shopB = await seller('edite-b');
    const reader = await account('edite-lecteur');
    const res = await propose(shopA.cookie, newBook(`Corrige ${unique('moi')}`, 'Auteur Faute')).expect(201);
    const id = res.body.edition.id as string;
    const url = `/v1/seller/editions/${id}`;

    await http().patch(url).set('Cookie', shopB.cookie).send({ author: 'Pirate' }).expect(403);
    await http().patch(url).set('Cookie', reader.cookie).send({ author: 'Pirate' }).expect(403);
    await http().patch(url).send({ author: 'Pirate' }).expect(401);

    const isbn = nextIsbn();
    const ok = await http().patch(url).set('Cookie', shopA.cookie).send({ author: 'Auteur Juste', isbn, pages: 180 }).expect(200);
    expect(ok.body).toMatchObject({ id, author: 'Auteur Juste', isbn, status: 'PENDING_REVIEW' });
    const stored = await prisma.bookEdition.findUniqueOrThrow({ where: { id }, include: { book: true } });
    expect(stored).toMatchObject({ isbn, pages: 180, book: { author: 'Auteur Juste' } });
    const badIsbn = await http().patch(url).set('Cookie', shopA.cookie).send({ isbn: '9782708701231' }).expect(400);
    expect(badIsbn.body.error.code).toBe('ISBN_INVALID');

    await approve(id);
    const late = await http().patch(url).set('Cookie', shopA.cookie).send({ author: 'Trop tard' }).expect(409);
    expect(late.body.error.code).toBe('NOT_PENDING');
    expect((await prisma.book.findUniqueOrThrow({ where: { id: stored.bookId } })).author).toBe('Auteur Juste');
  });

  it('approval publishes waiting copies', async () => {
    const me = await seller('approuve');
    const word = unique('approuve');
    const res = await propose(me.cookie, newBook(`Attente ${word}`, 'Auteur Approuve')).expect(201);
    const draft = await propose(me.cookie, { ...newBook(`Brouillon ${word}`, 'Autre Auteur'), copy: { ...COPY, publish: false } }).expect(201);
    expect(draft.body.listing).toEqual({ id: expect.any(String), status: 'DRAFT', waitingReview: false });
    expect((await readerSearch(word)).body.items).toEqual([]);

    const listingsBefore = await prisma.listing.findMany({ where: { storeId: me.store.id }, orderBy: { id: 'asc' } });
    await approve(res.body.edition.id);
    await approve(draft.body.edition.id);
    const found = await readerSearch(word);
    // The published copy is public by itself; the draft stays a draft.
    expect(found.body.items).toEqual([expect.objectContaining({ listingId: res.body.listing.id })]);
    // No write on the copies.
    expect(await prisma.listing.findMany({ where: { storeId: me.store.id }, orderBy: { id: 'asc' } })).toEqual(listingsBefore);
    const slug = (await prisma.book.findFirstOrThrow({ where: { editions: { some: { id: res.body.edition.id } } } })).slug;
    await http().get(`/v1/books/${slug}`).expect(200);
  });

  it('« une autre édition » of an approved work waits, and its ISBN finds nothing until approved', async () => {
    const me = await seller('autre');
    const other = await seller('autre-lecteur');
    const work = await catalogueWork(`Oeuvre ${unique('edition')}`, 'Auteur Oeuvre', { publisher: 'Premier Éditeur' });
    // A copy of the approved edition, by another shop: the work is public.
    await http().post('/v1/seller/listings').set('Cookie', other.cookie).send({ ...COPY, editionId: work.editionId }).expect(201);
    const isbn = nextIsbn();
    const res = await propose(me.cookie, { workId: work.id, edition: { isbn, publisher: 'Éditeur Inconnu', format: 'POCHE' } }).expect(201);
    expect(res.body.edition).toMatchObject({ workId: work.id, status: 'PENDING_REVIEW', isbn });
    expect(await prisma.book.findUniqueOrThrow({ where: { id: work.id } })).toMatchObject({ status: 'APPROVED' });

    // Readers: the pending ISBN and publisher find nothing; the book page names only the approved edition.
    expect((await readerSearch(isbn)).body.items).toEqual([]);
    expect((await readerSearch('Éditeur Inconnu')).body.items.filter((i: { book: { slug: string } }) => i.book.slug === work.slug)).toEqual([]);
    const page = await http().get(`/v1/books/${work.slug}`).expect(200);
    expect(JSON.stringify(page.body)).not.toMatch(new RegExp(`${isbn}|Éditeur Inconnu|${res.body.listing.id}`));
    expect(page.body).toMatchObject({ publisher: 'Premier Éditeur' });

    // The work's fields are not the proposer's to change: the work is approved.
    const late = await http().patch(`/v1/seller/editions/${res.body.edition.id}`).set('Cookie', me.cookie).send({ title: 'Autre titre' }).expect(409);
    expect(late.body.error.code).toBe('NOT_PENDING');

    await approve(res.body.edition.id);
    const found = await readerSearch(isbn);
    expect(found.body.items.map((i: { listingId: string }) => i.listingId)).toContain(res.body.listing.id);
  });

  /** Shop A proposes a new book with an ISBN; shop B's copy of the same ISBN attaches to it. */
  async function sharedPending(label: string) {
    const shopA = await seller(`${label}-a`);
    const shopB = await seller(`${label}-b`);
    const isbn = nextIsbn();
    // Fully random words: the test database keeps earlier runs' proposals, and a shared
    // prefix (« Partage … ») would make them similar (409 SIMILAR_EXISTS) on the next run.
    const title = `T${randomUUID().replace(/-/g, '')}`;
    const author = `A${randomUUID().replace(/-/g, '')}`;
    const first = await propose(shopA.cookie, newBook(title, author, { isbn, publisher: 'Éditeur Partage', format: 'POCHE' })).expect(201);
    const second = await propose(shopB.cookie, newBook('Titre de B', 'Auteur de B', { isbn })).expect(201);
    expect(second.body.outcome).toBe('ISBN_UNDER_REVIEW');
    return { shopA, shopB, isbn, title, author, editionId: first.body.edition.id as string, listingA: first.body.listing.id as string, listingB: second.body.listing.id as string };
  }

  it('the shelf neither keeps nor shows a copy of a pending reference (review 04-04, P1)', async () => {
    const { shopA, shopB, isbn, title, author, editionId, listingA, listingB } = await sharedPending('etagere');
    // Shop B holds the id of its own copy, and A's: neither may be kept.
    for (const id of [listingB, listingA]) {
      const res = await http().put(`/v1/shelf/${id}`).set('Cookie', shopB.cookie).send({}).expect(404);
      expect(res.body.error.code).toBe('LISTING_NOT_FOUND');
    }
    // A shelf row kept before (or written past the API) shows nothing of shop A's proposal.
    const reader = await account('etagere-lecteur');
    await prisma.shelfItem.create({ data: { userId: reader.id, listingId: listingA } });
    const shelf = await http().get('/v1/shelf').set('Cookie', reader.cookie).expect(200);
    expect(shelf.body.items).toEqual([]);
    const edition = await prisma.bookEdition.findUniqueOrThrow({ where: { id: editionId }, include: { book: true } });
    const text = JSON.stringify(shelf.body);
    for (const secret of [title, author, edition.book.slug, isbn, '2500', shopA.store.slug, shopA.store.name, listingA]) expect(text).not.toContain(secret);
    // Once approved, the kept row is whole again, and the copy may be kept.
    await approve(editionId);
    const after = await http().get('/v1/shelf').set('Cookie', reader.cookie).expect(200);
    expect(after.body.items).toEqual([expect.objectContaining({ listingId: listingA, book: expect.objectContaining({ title }) })]);
    await http().put(`/v1/shelf/${listingB}`).set('Cookie', shopB.cookie).send({}).expect(201);
  });

  it('a seller\'s ISBN search finds no other shop\'s pending « autre édition » (review 04-04, P2)', async () => {
    const me = await seller('isbn-autre');
    const other = await seller('isbn-autre-b');
    const work = await catalogueWork(`Oeuvre ${unique('isbnautre')}`, 'Auteur Isbn Autre');
    const isbn = nextIsbn();
    const res = await propose(me.cookie, { workId: work.id, edition: { isbn, publisher: 'Éditeur Caché' } }).expect(201);
    // The other shop: the approved work is not tied to that ISBN.
    expect((await sellerSearch(other.cookie, isbn)).body.items).toEqual([]);
    // The proposer finds its own pending edition by it.
    const mine = await sellerSearch(me.cookie, isbn);
    expect(mine.body.items).toEqual(expect.arrayContaining([expect.objectContaining({ id: res.body.edition.id, status: 'PENDING_REVIEW', isbn })]));
  });

  it('a corrected title or author is compared with the catalogue again (review 04-04, P2)', async () => {
    const me = await seller('corrige-sim');
    const word = unique('cruelle');
    const known = await catalogueWork(`Ville ${word}`, 'Eza Boto');
    const res = await propose(me.cookie, newBook(`Sans rapport ${unique('rien')}`, 'Personne Connue')).expect(201);
    const id = res.body.edition.id as string;
    const url = `/v1/seller/editions/${id}`;
    const typo = { title: `Ville ${word.slice(0, -1)}`, author: 'Eza Boto' };

    const similar = await http().patch(url).set('Cookie', me.cookie).send(typo).expect(409);
    expect(similar.body.error.code).toBe('SIMILAR_EXISTS');
    expect(similar.body.error.details.suggestions.map((s: { id: string }) => s.id)).toContain(known.editionId);
    expect(similar.body.error.details.suggestions.map((s: { id: string }) => s.id)).not.toContain(id);
    expect(await prisma.bookEdition.findUniqueOrThrow({ where: { id }, include: { book: true } })).toMatchObject({
      duplicateOfEditionId: null,
      book: { author: 'Personne Connue' },
    });

    await http().patch(url).set('Cookie', me.cookie).send({ ...typo, notADuplicate: true }).expect(200);
    const close = await prisma.bookEdition.findUniqueOrThrow({ where: { id } });
    expect(close.duplicateOfEditionId).toBe(known.editionId);
    expect(close.duplicateScore).toBeGreaterThanOrEqual(50);

    // Back to a title close to nothing: the desk's duplicate is cleared.
    await http().patch(url).set('Cookie', me.cookie).send({ title: `Sans rapport ${unique('rien')}`, author: 'Personne Connue' }).expect(200);
    expect(await prisma.bookEdition.findUniqueOrThrow({ where: { id } })).toMatchObject({ duplicateOfEditionId: null, duplicateScore: null });
  });

  it('a reference another shop copied keeps its identity (review 04-04, P2: REFERENCE_SHARED)', async () => {
    const { shopA, editionId, title, author } = await sharedPending('partage');
    const url = `/v1/seller/editions/${editionId}`;
    for (const change of [{ title: 'Autre titre' }, { author: 'Autre auteur' }, { isbn: nextIsbn() }, { format: 'RELIE' }]) {
      const res = await http().patch(url).set('Cookie', shopA.cookie).send(change).expect(409);
      expect(res.body.error.code).toBe('REFERENCE_SHARED');
    }
    // The same values, and the other fields, stay the proposer's.
    const ok = await http().patch(url).set('Cookie', shopA.cookie).send({ title, format: 'POCHE', pages: 210, publisher: 'Éditeur Corrigé', publishedYear: 2001 }).expect(200);
    expect(ok.body).toMatchObject({ title, format: 'POCHE', publisher: 'Éditeur Corrigé', publishedYear: 2001 });
    expect(await prisma.bookEdition.findUniqueOrThrow({ where: { id: editionId }, include: { book: true } })).toMatchObject({
      pages: 210,
      format: 'POCHE',
      book: { title, author },
    });
  });

  it('an ISBN held elsewhere: given back by a refusal, under review, or in the catalogue (review 04-04, P3; story 04-05)', async () => {
    const me = await seller('isbn-pris');
    const other = await seller('isbn-pris-b');
    // Refused by the desk (story 04-05): the edition gave its ISBN back (`refusedIsbn`).
    const refusedIsbn = nextIsbn();
    const refused = await catalogueWork(`Refusé ${unique('refus')}`, 'Auteur Refusé', { isbn: null });
    await prisma.bookEdition.update({ where: { id: refused.editionId }, data: { status: 'REFUSED', refusedIsbn, reviewedAt: new Date() } });
    // An edition cannot be refused and keep its ISBN (CHECK BookEdition_refused_releases_isbn).
    await expect(prisma.bookEdition.update({ where: { id: refused.editionId }, data: { isbn: refusedIsbn } })).rejects.toThrow();
    const approvedIsbn = nextIsbn();
    const approved = await catalogueWork(`Approuvé ${unique('ok')}`, 'Auteur Approuvé', { isbn: approvedIsbn });
    const reviewIsbn = nextIsbn();
    await propose(other.cookie, newBook(`Revue ${unique('revue')}`, 'Auteur Revue', { isbn: reviewIsbn })).expect(201);

    const mine = await propose(me.cookie, newBook(`Mienne ${unique('mienne')}`, 'Auteur Mien')).expect(201);
    const url = `/v1/seller/editions/${mine.body.edition.id}`;
    const codes: string[] = [];
    for (const isbn of [reviewIsbn, approvedIsbn])
      codes.push((await http().patch(url).set('Cookie', me.cookie).send({ isbn }).expect(409)).body.error.code);
    expect(codes).toEqual(['ISBN_UNDER_REVIEW', 'ISBN_EXISTS']);
    const exists = await http().patch(url).set('Cookie', me.cookie).send({ isbn: approvedIsbn }).expect(409);
    expect(exists.body.error.details.edition).toMatchObject({ id: approved.editionId, status: 'APPROVED' });
    // ISBN_UNDER_REVIEW names nothing of the other shop's reference.
    const underReview = await http().patch(url).set('Cookie', me.cookie).send({ isbn: reviewIsbn }).expect(409);
    expect(JSON.stringify(underReview.body)).not.toMatch(/Revue|Auteur Revue|details/);
    expect((await prisma.bookEdition.findUniqueOrThrow({ where: { id: mine.body.edition.id } })).isbn).toBeNull();

    // The ISBN a refusal gave back: proposed again (no ISBN_REFUSED any more), on a PATCH as on a POST.
    await http().patch(url).set('Cookie', me.cookie).send({ isbn: refusedIsbn }).expect(200);
    await http().patch(url).set('Cookie', me.cookie).send({ isbn: null }).expect(200);
    const again = await propose(me.cookie, newBook(`Nouveau ${unique('nouveau')}`, 'Auteur Nouveau', { isbn: refusedIsbn })).expect(201);
    expect(again.body).toMatchObject({ outcome: 'PROPOSED', edition: { isbn: refusedIsbn, status: 'PENDING_REVIEW' } });
  });

  it('two shops proposing one ISBN at the same instant: the second attaches (retriedOnce, P2002)', async () => {
    const shopA = await seller('course-a');
    const shopB = await seller('course-b');
    const isbn = nextIsbn();
    // Shop A's proposal is written but not committed: shop B reads no edition for the ISBN, then
    // its insert waits on the unique index, and fails (P2002) once A commits.
    let commit!: () => void;
    const committed = new Promise<void>((resolve) => (commit = resolve));
    let written!: () => void;
    const isWritten = new Promise<void>((resolve) => (written = resolve));
    const holder = prisma.$transaction(
      async (tx) => {
        const book = await tx.book.create({ data: { slug: `${PREFIX}${randomUUID().slice(0, 8)}`, title: `Course ${unique('course')}`, author: 'Auteur Course', language: 'fr', rayon: 'ROMANS', status: 'PENDING_REVIEW' } });
        const edition = await tx.bookEdition.create({ data: { bookId: book.id, isbn, status: 'PENDING_REVIEW', proposedByStoreId: shopA.store.id, submittedAt: new Date() } });
        written();
        await committed;
        return edition;
      },
      { timeout: 20_000 },
    );
    await isWritten;
    let blocked = false;
    const second = propose(shopB.cookie, newBook('Titre de B', 'Auteur de B', { isbn })).then((res) => res);
    // Until shop B's insert waits on A's row lock.
    for (let i = 0; i < 100; i++) {
      const [{ waiting }] = await prisma.$queryRaw<[{ waiting: number }]>`
        SELECT count(*)::int AS "waiting" FROM pg_stat_activity WHERE "datname" = current_database() AND "wait_event_type" = 'Lock' AND "query" ILIKE '%INSERT INTO%BookEdition%'`;
      if (waiting > 0) {
        blocked = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    commit();
    const edition = await holder;
    const res = await second;
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ outcome: 'ISBN_UNDER_REVIEW', edition: null });
    // Shop B's first run did wait on A's row: it failed P2002 and its second run attached the copy.
    expect(blocked).toBe(true);
    expect(await prisma.bookEdition.count({ where: { isbn } })).toBe(1);
    expect(await prisma.listing.findUniqueOrThrow({ where: { id: res.body.listing.id } })).toMatchObject({ editionId: edition.id, storeId: shopB.store.id });
  });

  it(`a shop proposes at most ${PROPOSALS_PER_DAY} references a day (review 04-04, P3)`, async () => {
    const me = await seller('limite');
    const other = await seller('limite-b');
    const book = await prisma.book.create({ data: { slug: `${PREFIX}${randomUUID().slice(0, 8)}`, title: `Lot ${unique('lot')}`, author: 'Auteur Lot', language: 'fr', rayon: 'ROMANS', status: 'PENDING_REVIEW' } });
    const now = new Date();
    await prisma.bookEdition.createMany({
      data: Array.from({ length: PROPOSALS_PER_DAY }, () => ({ bookId: book.id, status: 'PENDING_REVIEW' as const, proposedByStoreId: me.store.id, submittedAt: now })),
    });
    const before = await prisma.bookEdition.count();
    const res = await propose(me.cookie, newBook(`Encore ${unique('encore')}`, 'Auteur Encore')).expect(429);
    expect(res.body.error.code).toBe('PROPOSAL_LIMIT');
    expect(await prisma.bookEdition.count()).toBe(before);
    // Attaching a copy to an ISBN under review proposes nothing: still allowed.
    const isbn = nextIsbn();
    await propose(other.cookie, newBook(`Autre ${unique('autre')}`, 'Auteur Autre', { isbn })).expect(201);
    expect((await propose(me.cookie, newBook('Titre', 'Auteur', { isbn })).expect(201)).body.outcome).toBe('ISBN_UNDER_REVIEW');
    // A day later, the shop proposes again.
    await prisma.bookEdition.updateMany({ where: { bookId: book.id }, data: { submittedAt: new Date(now.getTime() - 25 * 60 * 60 * 1000) } });
    await propose(me.cookie, newBook(`Demain ${unique('demain')}`, 'Auteur Demain')).expect(201);
  });

  it('same author, a title sharing one word: suggested at 56, pinned on real SQL (review 04-04, P3)', async () => {
    const me = await seller('meme-auteur');
    // An author no other book has, so the scores below are this pair's only.
    const author = `Auteur ${unique('zx')}`;
    const known = await catalogueWork('Ville cruelle', author);
    // « Ville morte » by the same author: 2 × similarity(title) + 1, over 3 = 56 ≥ 50. Decided: a
    // suggestion only, dismissed in one tap (« Ce n'est pas celui-ci »), so a look is worth it.
    const close = await propose(me.cookie, newBook('Ville morte', author)).expect(409);
    expect(close.body.error.details.suggestions.map((s: { id: string }) => s.id)).toContain(known.editionId);
    const kept = await propose(me.cookie, { ...newBook('Ville morte', author), notADuplicate: true }).expect(201);
    expect(await prisma.bookEdition.findUniqueOrThrow({ where: { id: kept.body.edition.id } })).toMatchObject({
      duplicateOfEditionId: known.editionId,
      duplicateScore: 56,
    });
    // Another book of the author, no title word in common: not suggested, not the desk's duplicate.
    const far = await propose(me.cookie, newBook('Les nuits de Douala', author)).expect(201);
    expect((await prisma.bookEdition.findUniqueOrThrow({ where: { id: far.body.edition.id } })).duplicateOfEditionId).not.toBe(known.editionId);
  });

  it('a used copy of a proposed reference needs its photo (story 04-03)', async () => {
    const me = await seller('photo');
    const used = { ...COPY, condition: 'GOOD' };
    const word = unique('photo');
    const refused = await propose(me.cookie, { ...newBook(`Fiche ${word}`, 'Auteur Photo'), copy: used }).expect(400);
    expect(refused.body.error.code).toBe('PHOTO_REQUIRED');
    // Nothing written: no reference, no copy.
    expect(await prisma.bookEdition.count({ where: { proposedByStoreId: me.store.id } })).toBe(0);
    expect(await prisma.listing.count({ where: { storeId: me.store.id } })).toBe(0);
    // With a ready upload of the shop: proposed, the copy waits with its photo.
    const upload = await prisma.photoUpload.create({
      data: {
        storeId: me.store.id,
        publicId: `${process.env.CLOUDINARY_FOLDER}/listings/${randomUUID()}`,
        status: 'READY',
        bytes: 1000,
        format: 'jpg',
        width: 1500,
        height: 2000,
        version: 1796411361n,
        readyAt: new Date(),
      },
    });
    const res = await propose(me.cookie, { ...newBook(`Fiche ${word}`, 'Auteur Photo'), copy: { ...used, photoUploadIds: [upload.id] } }).expect(201);
    expect(res.body).toMatchObject({ outcome: 'PROPOSED', listing: { status: 'PUBLISHED', waitingReview: true } });
    const listing = await prisma.listing.findUniqueOrThrow({ where: { id: res.body.listing.id }, include: { photos: true } });
    expect(listing.photos.map((p) => p.uploadId)).toEqual([upload.id]);
    expect(listing.photoUrl).toBe(listing.photos[0]!.url);
  });

  it('refuses what a proposal may not carry', async () => {
    const me = await seller('refus');
    const work = await catalogueWork(`Base ${unique('refus')}`, 'Auteur Base');
    const bad = async (body: Record<string, unknown>, fields: string[]) => {
      const res = await http().post('/v1/seller/editions').set('Cookie', me.cookie).send(body).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
      expect(res.body.error.details.map((d: { field: string }) => d.field)).toEqual(expect.arrayContaining(fields));
    };
    const work0 = { title: 'Titre', author: 'Auteur', language: 'fr', rayon: 'ROMANS' };
    await bad({ copy: COPY }, ['work']);
    await bad({ copy: COPY, work: work0, workId: work.id }, ['work']);
    await bad({ copy: COPY, work: { ...work0, title: '   ' } }, ['work.title']);
    await bad({ copy: COPY, work: { ...work0, language: 'fra' } }, ['work.language']);
    await bad({ copy: COPY, work: { ...work0, rayon: 'POESIE' } }, ['work.rayon']);
    await bad({ copy: COPY, work: { ...work0, title: 'x'.repeat(201) } }, ['work.title']);
    await bad({ copy: COPY, work: { ...work0, author: 'Nom‮éliam' } }, ['work.author']);
    await bad({ copy: COPY, work: work0, edition: { publishedYear: 1200, pages: 0 } }, ['edition.publishedYear', 'edition.pages']);
    await bad({ copy: { ...COPY, priceXaf: 50 }, work: work0 }, ['copy.priceXaf']);
    await bad({ copy: COPY, work: work0, storeId: me.store.id }, ['storeId']);
    await bad({ copy: COPY, work: { ...work0, status: 'APPROVED' } }, ['work.status']);
    const missing = await propose(me.cookie, { workId: randomUUID(), edition: {} }).expect(404);
    expect(missing.body.error.code).toBe('WORK_NOT_FOUND');
    // A title with HTML is stored and answered as text.
    const html = `<b>Gras</b> <a href="https://x.example">lien</a> ${unique('html')}`;
    const res = await propose(me.cookie, newBook(html, '<script>alert(1)</script>')).expect(201);
    expect(res.body.edition).toMatchObject({ title: html, author: '<script>alert(1)</script>' });
    // Only an approved seller proposes.
    const reader = await account('refus-lecteur');
    await http().post('/v1/seller/editions').set('Cookie', reader.cookie).send({ copy: COPY, work: work0 }).expect(403);
  });
});
