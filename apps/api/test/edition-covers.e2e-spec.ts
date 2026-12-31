import { createHash, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import {
  COVER_BUDGET,
  COVER_CLAIM_TTL_MS,
  COVER_FETCH_DEADLINE_MS,
  COVER_RETRY_DELAY_MS,
  COVER_SWEEP_JOB,
  CoverCandidates,
  CoverSource,
  CoverSourceUnavailable,
  CoverSweep,
  type FoundCover,
  OpenLibraryBudget,
  removedCovers,
} from '../src/listings/public/index.js';
import { AssetStore, ImageHostUnavailable, type AssetReport } from '../src/common/images/cloudinary-client.js';
import type { Role as UserRole } from '../src/generated/prisma/enums.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createWork } from './fixtures/works.js';
import { proveSecondFactor } from './fixtures/second-factor.js';
import { AccountShareSpent, BookFactsSource, type FoundFacts, OPEN_LIBRARY_ACCOUNT_SHARES, OPEN_LIBRARY_REQUESTS_PER_ACCOUNT_MINUTE } from '../src/catalog/public/index.js';
import { TERMS_VERSION } from '../src/identity/public/index.js';

/** Everything this file creates starts with this prefix and is deleted by it. */
const PREFIX = 'e2e-covers-';
const PASS = 'lecture8';
const PROOF = process.env.EDGE_PROXY_SECRET!;
const SECRET = process.env.CLOUDINARY_API_SECRET!;
const CLOUD = process.env.CLOUDINARY_CLOUD_NAME!;
const FOLDER = process.env.CLOUDINARY_FOLDER!;
const ARCHIVE = (id: string) => `https://archive.org/download/olcovers213/olcovers213-L.zip/${id}-L.jpg`;

let ipCount = 0;
const nextIp = () => `10.47.${Math.floor(++ipCount / 250)}.${ipCount % 250}`;

function cookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown;
  const all = Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  return all.map((c) => c.split(';')[0]).join('; ');
}

/** A fresh ISBN-13 (978, then 9 random digits, then its check digit): each test its own editions. */
const usedIsbns: string[] = [];
function newIsbn(): string {
  const first12 = `978${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(first12[i]) * (i % 2 === 0 ? 1 : 3);
  const isbn = `${first12}${(10 - (sum % 10)) % 10}`;
  usedIsbns.push(isbn);
  return isbn;
}

/** Open Library, played: per ISBN a cover, none, or down. Records each ISBN asked. */
class FakeCovers extends CoverSource {
  configured = true;
  asked: string[] = [];
  answers = new Map<string, FoundCover | null | 'down'>();

  /** Story 15-08: the next call waits until the test says (Open Library's 30 s), never on a clock. */
  private held: Promise<void> | null = null;
  /** Every gate opened by `holdNext`, so a failing test never leaves the worker waiting. */
  readonly gates: Array<() => void> = [];

  holdNext(): () => void {
    let answer!: () => void;
    this.held = new Promise((resolve) => (answer = resolve));
    this.gates.push(answer);
    return answer;
  }

  async find(isbn13: string): Promise<FoundCover | null> {
    this.asked.push(isbn13);
    const held = this.held;
    this.held = null;
    if (held) await held;
    const answer = this.answers.get(isbn13) ?? null;
    if (answer === 'down') throw new CoverSourceUnavailable('timeout');
    return answer;
  }
}

/**
 * Open Library's facts (story 15-07), played: a one-author book, charged to the asking account's
 * share as the real adapter is (the `/isbn` redirect, the edition, its author: 3 requests).
 */
class OneAuthorFacts extends BookFactsSource {
  configured = true;
  find(isbn13: string, _deadline?: AbortSignal, allowance?: { take(): boolean }): Promise<FoundFacts | null> {
    for (let request = 0; request < 3; request++) if (allowance && !allowance.take()) return Promise.reject(new AccountShareSpent('account share spent'));
    return Promise.resolve({ facts: { title: "Un livre seul", author: "Autrice Seule", publisher: null, publishedYear: null, pages: null, language: null }, sourceId: '/books/OL1M' });
  }
}

/**
 * The bytes the played source hands over for cover id `id` (what Cloudinary is sent: never a URL),
 * padded past 1 KB (story 15-08: a held image is 1 KB to 5 MB).
 */
const coverBytes = (id: string) => Buffer.from(`cover:${id}`.padEnd(2048, ' '));
/** The cover id a played upload carries, its padding left out. */
const sent = (bytes: Buffer) => bytes.toString().trimEnd();

/** Cloudinary, played: what an upload stores (by the bytes sent), what was destroyed. */
class FakeCloudinary extends AssetStore {
  uploads: Array<{ bytes: string; type: string; publicId: string; assetFolder: string }> = [];
  destroyed: string[] = [];
  reports = new Map<string, Partial<AssetReport>>();
  failing = false;
  destroyFailing = false;
  assets = new Map<string, AssetReport>();

  read(publicId: string): Promise<AssetReport | null> {
    return Promise.resolve(this.assets.get(publicId) ?? null);
  }

  destroy(publicId: string): Promise<void> {
    if (this.destroyFailing) return Promise.reject(new ImageHostUnavailable(502));
    this.destroyed.push(publicId);
    return Promise.resolve();
  }

  /** Story 15-08 review round 1: Cloudinary refusing the image itself (a 4xx), and the uploads tried. */
  refusing: number | null = null;
  tried: string[] = [];

  override uploadImage(bytes: Buffer, type: string, publicId: string, assetFolder: string): Promise<AssetReport> {
    this.tried.push(publicId);
    if (this.refusing !== null) return Promise.reject(new ImageHostUnavailable(this.refusing));
    if (this.failing) return Promise.reject(new ImageHostUnavailable(502));
    this.uploads.push({ bytes: sent(bytes), type, publicId, assetFolder });
    return Promise.resolve({ publicId, version: 1796411400, format: 'jpg', bytes: 52_000, width: 600, height: 900, assetFolder, ...this.reports.get(sent(bytes)) });
  }

  /** A seller's photo, sent by the browser (story 04-03): stored, and Cloudinary's signed answer. */
  put(publicId: string) {
    const version = 1796411361;
    this.assets.set(publicId, { publicId, version, format: 'jpg', bytes: 812_000, width: 1500, height: 2000, assetFolder: `${FOLDER}/listings` });
    return { version, signature: createHash('sha1').update(`public_id=${publicId}&version=${version}${SECRET}`).digest('hex') };
  }
}

const coverUrl = (isbn: string, version = 1796411400) =>
  `https://res.cloudinary.com/${CLOUD}/image/upload/c_limit,h_1600,w_1600/e_improve/f_auto,q_auto/v${version}/${FOLDER}/covers/${isbn}`;

describe('edition covers by ISBN (story 15-01), fetched in the background (story 15-08)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const source = new FakeCovers();
  const cloudinary = new FakeCloudinary();
  const budget = { take: (_now?: number) => true } as OpenLibraryBudget;
  let ip = nextIp();
  const http = () => {
    const agent = request(app.getHttpServer());
    const at = <T extends request.Test>(test: T) => test.set('x-binah-client-ip', ip).set('x-binah-edge', PROOF);
    return {
      get: (url: string) => at(agent.get(url)),
      post: (url: string) => at(agent.post(url)),
      patch: (url: string) => at(agent.patch(url)),
      delete: (url: string) => at(agent.delete(url)),
    };
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CoverSource)
      .useValue(source)
      .overrideProvider(AssetStore)
      .useValue(cloudinary)
      .overrideProvider(COVER_BUDGET)
      .useValue(budget)
      .overrideProvider(BookFactsSource)
      .useValue(new OneAuthorFacts())
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    // This app's own minute sweep would fire in the middle of a test on the wall clock: it claims a
    // test's due rows, takes the fake source's held gate and fetches or drops on its own clock (the
    // two CI failures of PR #144). The tests run the sweep and the fetcher themselves.
    await app.get(SchedulerRegistry).getCronJob(COVER_SWEEP_JOB).stop();
  });

  beforeEach(async () => {
    // e2e files run one after another on one database, and other files (drafts, ISBN facts, listing
    // removal…) leave queued rows whose fetch failed without a source. Due before this test's rows,
    // they would fill a fetchDue batch of 10 and this test's ISBNs would never be asked (third CI
    // failure of PR #144). This file owns the queue while it runs: it starts each test empty.
    await prisma.coverCandidate.deleteMany({});
  });

  afterEach(async () => {
    for (const open of source.gates.splice(0)) open();
    await settled();
    // Each test starts with an empty queue: a row left QUEUED by an earlier test (a retry due
    // 2 minutes later, due by the time a slow CI run reaches a later test) would be fetched first by
    // the next unscoped fetchDue or sweep, take its held gate, and never let that test's ISBN be asked.
    await prisma.coverCandidate.deleteMany({ where: { isbn: { in: usedIsbns } } });
  });

  beforeEach(() => {
    ip = nextIp();
    source.configured = true;
    cloudinary.failing = false;
    cloudinary.destroyFailing = false;
    cloudinary.refusing = null;
    budget.take = () => true;
  });

  afterAll(async () => {
    await settled();
    const stores = await prisma.store.findMany({ where: { slug: { startsWith: PREFIX } }, select: { id: true } });
    const storeIds = stores.map((s) => s.id);
    const books = await prisma.book.findMany({ where: { slug: { startsWith: PREFIX } }, select: { id: true } });
    const bookIds = books.map((b) => b.id);
    const listings = await prisma.listing.findMany({ where: { OR: [{ storeId: { in: storeIds } }, { bookId: { in: bookIds } }] }, select: { id: true } });
    await prisma.stockMovement.deleteMany({ where: { listingId: { in: listings.map((l) => l.id) } } });
    await prisma.listing.deleteMany({ where: { id: { in: listings.map((l) => l.id) } } });
    await prisma.photoUpload.deleteMany({ where: { storeId: { in: storeIds } } });
    await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
    const editions = await prisma.bookEdition.findMany({ where: { isbn: { in: usedIsbns } }, select: { id: true, bookId: true } });
    await prisma.auditEntry.deleteMany({ where: { subjectType: 'BookEdition', subjectId: { in: editions.map((e) => e.id) } } });
    await prisma.book.deleteMany({ where: { OR: [{ id: { in: bookIds } }, { id: { in: editions.map((e) => e.bookId) } }] } });
    await prisma.editionCover.deleteMany({ where: { isbn: { in: usedIsbns } } });
    await prisma.coverCandidate.deleteMany({ where: { isbn: { in: usedIsbns } } });
    await prisma.isbnFacts.deleteMany({ where: { isbn: { in: usedIsbns } } });
    const users = await prisma.user.findMany({ where: { email: { startsWith: PREFIX, endsWith: '@example.com' } }, select: { id: true } });
    const userIds = users.map((u) => u.id);
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  /** An account; an admin's email is confirmed (story 02-04: refused otherwise). */
  async function account(label: string, role: UserRole = 'READER') {
    const email = `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
    const res = await http().post('/v1/auth/register').send({ name: label, email, password: PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
    const user = await prisma.user.update({ where: { email }, data: { role, ...(role === 'ADMIN' && { emailVerifiedAt: new Date() }) }, select: { id: true } });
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

  /** A work whose one edition has the ISBN `isbn`. */
  const work = (label: string, isbn: string | null) =>
    createWork(prisma, { slug: `${PREFIX}${label}-${randomUUID().slice(0, 8)}`, title: `Couverture ${label}`, author: 'Auteur Témoin' }, { isbn });

  /** A ready photo of `me`'s shop (story 04-03). */
  async function photo(me: Seller) {
    const ticket = (await http().post('/v1/seller/photo-uploads').set('Cookie', me.cookie).expect(201)).body;
    const answer = cloudinary.put(`${ticket.assetFolder}/${ticket.publicId}`);
    await http().post(`/v1/seller/photo-uploads/${ticket.id}/confirm`).set('Cookie', me.cookie).send(answer).expect(200);
    return ticket.id as string;
  }

  /** The cover found for `isbn` at the source: a 600×900 JPEG, cover id `id`. */
  const sourceHas = (isbn: string, id = '2137711') => source.answers.set(isbn, { imageUrl: ARCHIVE(id), sourceId: id, width: 600, height: 900, bytes: coverBytes(id), type: 'jpeg' });
  const ask = (me: { cookie: string }, isbn: string) => http().get(`/v1/seller/editions/cover?isbn=${encodeURIComponent(isbn)}`).set('Cookie', me.cookie);
  /** Story 15-08: the studio's polling route (never queues). */
  const state = (me: { cookie: string }, isbn: string) => http().get(`/v1/seller/editions/cover/state?isbn=${encodeURIComponent(isbn)}`).set('Cookie', me.cookie);
  const previewOf = (isbn: string) => `/v1/seller/editions/cover/preview?isbn=${isbn}`;
  const candidates = () => app.get(CoverCandidates);
  /** Story 15-08: the fetches and promotions started after a request, settled. */
  const settled = () => candidates().idle();

  it('story 15-08 criteria 1, 2: the lookup answers PENDING at once and queues one row; the worker alone asks the source; the cover found is held, nothing uploaded, then FOUND with a previewUrl', async () => {
    const me = await seller('fond');
    const isbn = newIsbn();
    sourceHas(isbn);
    const uploads = cloudinary.uploads.length;
    // The source answers only when the test says (Open Library's 30 s): the request never waits for it.
    const answer = source.holdNext();
    const started = Date.now();
    expect((await ask(me, `${isbn.slice(0, 3)}-${isbn.slice(3)}`).expect(200)).body).toEqual({ status: 'PENDING', url: null, previewUrl: null });
    expect(Date.now() - started).toBeLessThan(1000);
    expect(await prisma.coverCandidate.findUniqueOrThrow({ where: { isbn } })).toMatchObject({ status: 'QUEUED', attempts: 0, bytes: null });
    // Asked again while it is fetched: PENDING, still one row, the source asked once.
    expect((await ask(me, isbn).expect(200)).body.status).toBe('PENDING');
    answer();
    await settled();
    expect(source.asked.filter((one) => one === isbn)).toHaveLength(1);
    const held = await prisma.coverCandidate.findUniqueOrThrow({ where: { isbn } });
    expect(held).toMatchObject({ status: 'FOUND', attempts: 1, sourceId: '2137711', type: 'jpeg', width: 600, height: 900, bytesDroppedAt: null, claimedAt: null });
    expect(Buffer.from(held.bytes!).equals(coverBytes('2137711'))).toBe(true);
    // Nothing at Cloudinary, nothing in the catalogue: only a published copy writes it (owner, 13/12).
    expect(cloudinary.uploads.length).toBe(uploads);
    expect(await prisma.editionCover.findUnique({ where: { isbn } })).toBeNull();
    const found = { status: 'FOUND', url: null, previewUrl: previewOf(isbn) };
    expect((await ask(me, isbn).expect(200)).body).toEqual(found);
    expect(JSON.stringify(found)).not.toContain('archive.org');
    const polled = await state(me, isbn).expect(200);
    expect(polled.body).toEqual(found);
    // Polled: never served from a cache, or the studio would see an old PENDING (browser check).
    expect(polled.headers['cache-control']).toBe('no-store');
    expect(source.asked.filter((one) => one === isbn)).toHaveLength(1);
  });

  it('story 15-08 criterion 3: the held image to a seller only, with its type and Cache-Control: private; 401, 403, 404, 400', async () => {
    const me = await seller('apercu');
    const isbn = newIsbn();
    sourceHas(isbn);
    await ask(me, isbn).expect(200);
    await settled();
    const res = await http().get(previewOf(isbn)).set('Cookie', me.cookie).buffer(true).expect(200);
    expect(res.headers['content-type']).toBe('image/jpeg');
    expect(res.headers['cache-control']).toBe('private, max-age=3600');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.from(res.body as Buffer).equals(coverBytes('2137711'))).toBe(true);
    await http().get(previewOf(isbn)).expect(401);
    expect((await http().get(previewOf(isbn)).set('Cookie', (await account('lecteur-apercu')).cookie).expect(403)).body.error.code).toBe('FORBIDDEN');
    expect((await http().get(previewOf(newIsbn())).set('Cookie', me.cookie).expect(404)).body.error.code).toBe('COVER_NOT_FOUND');
    expect((await http().get('/v1/seller/editions/cover/preview?isbn=9782266261547').set('Cookie', me.cookie).expect(400)).body.error.code).toBe('ISBN_INVALID');
    // The state route never queues: an ISBN nobody asked stays unknown, no row.
    const unasked = newIsbn();
    expect((await state(me, unasked).expect(200)).body).toEqual({ status: 'UNKNOWN', url: null, previewUrl: null });
    expect(await prisma.coverCandidate.findUnique({ where: { isbn: unasked } })).toBeNull();
    expect((await state(me, '2266261548').expect(400)).body.error.code).toBe('ISBN_INVALID');
  });

  it('story 15-08 criteria 4, 11: a timeout is retried 2 minutes later, then FAILED and UNKNOWN, queued again by a lookup; none is NONE for 30 days; the budget spent counts no attempt; each attempt has 60 s', async () => {
    const me = await seller('echecs');
    const deadline = vi.spyOn(AbortSignal, 'timeout');
    const slow = newIsbn();
    source.answers.set(slow, 'down');
    await ask(me, slow).expect(200);
    await settled();
    // Each attempt is bounded at 60 s (criterion 11).
    expect(deadline).toHaveBeenCalledWith(COVER_FETCH_DEADLINE_MS);
    expect(COVER_FETCH_DEADLINE_MS).toBe(60_000);
    deadline.mockRestore();
    const first = await prisma.coverCandidate.findUniqueOrThrow({ where: { isbn: slow } });
    expect(first).toMatchObject({ status: 'QUEUED', attempts: 1, claimedAt: null });
    expect(first.nextAttemptAt.getTime() - Date.now()).toBeGreaterThan(COVER_RETRY_DELAY_MS - 30_000);
    expect(first.nextAttemptAt.getTime() - Date.now()).toBeLessThanOrEqual(COVER_RETRY_DELAY_MS);
    expect((await ask(me, slow).expect(200)).body.status).toBe('PENDING');
    // Not due yet: not asked again.
    const asked = source.asked.length;
    await candidates().fetchDue(new Date());
    expect(source.asked.length).toBe(asked);
    // 2 minutes later, the retry; a second timeout: FAILED.
    await candidates().fetchDue(new Date(first.nextAttemptAt.getTime() + 1_000));
    expect(source.asked.length).toBe(asked + 1);
    expect(await prisma.coverCandidate.findUniqueOrThrow({ where: { isbn: slow } })).toMatchObject({ status: 'FAILED', attempts: 2 });
    // Said once UNKNOWN, and queued again from the start (« Réessayer »).
    expect((await ask(me, slow).expect(200)).body).toEqual({ status: 'UNKNOWN', url: null, previewUrl: null });
    await settled();
    expect(await prisma.coverCandidate.findUniqueOrThrow({ where: { isbn: slow } })).toMatchObject({ status: 'QUEUED', attempts: 1 });
    expect(source.asked.length).toBe(asked + 2);
    // What the studio reads right after « Réessayer »: the fetch is on its way.
    expect((await state(me, slow).expect(200)).body).toEqual({ status: 'PENDING', url: null, previewUrl: null });

    // None at the source (a 404, or an image the adapter finds too small): NONE, asked again only after 30 days.
    const none = newIsbn();
    await ask(me, none).expect(200);
    await settled();
    expect(await prisma.coverCandidate.findUniqueOrThrow({ where: { isbn: none } })).toMatchObject({ status: 'NONE', bytes: null });
    expect((await ask(me, none).expect(200)).body).toEqual({ status: 'NONE', url: null, previewUrl: null });
    await settled();
    expect(source.asked.filter((one) => one === none)).toHaveLength(1);
    await prisma.coverCandidate.update({ where: { isbn: none }, data: { checkedAt: new Date(Date.now() - 31 * 24 * 3600 * 1000) } });
    sourceHas(none, '99');
    expect((await ask(me, none).expect(200)).body.status).toBe('PENDING');
    await settled();
    expect((await ask(me, none).expect(200)).body).toEqual({ status: 'FOUND', url: null, previewUrl: previewOf(none) });

    // The process's budget spent: queued, the source not asked, no attempt counted.
    budget.take = () => false;
    const waiting = newIsbn();
    const before = source.asked.length;
    expect((await ask(me, waiting).expect(200)).body.status).toBe('PENDING');
    await settled();
    expect(source.asked.length).toBe(before);
    expect(await prisma.coverCandidate.findUniqueOrThrow({ where: { isbn: waiting } })).toMatchObject({ status: 'QUEUED', attempts: 0, claimedAt: null });
    budget.take = () => true;
    await candidates().fetchDue(new Date());
    expect(source.asked).toContain(waiting);
  });

  it('story 15-08 criterion 5: two sellers asking one new ISBN at once, two workers running together: one row, one call to the source', async () => {
    const one = await seller('ensemble-1');
    const two = await seller('ensemble-2');
    const isbn = newIsbn();
    sourceHas(isbn);
    const answer = source.holdNext();
    const [a, b] = await Promise.all([ask(one, isbn).expect(200), ask(two, isbn).expect(200)]);
    expect([a.body.status, b.body.status]).toEqual(['PENDING', 'PENDING']);
    // The trigger's worker holds the row; the sweep and another trigger find it claimed.
    const others = Promise.all([candidates().fetchDue(new Date()), candidates().sweep(new Date())]);
    await others;
    answer();
    await settled();
    expect(await prisma.coverCandidate.count({ where: { isbn } })).toBe(1);
    expect(source.asked.filter((asked) => asked === isbn)).toHaveLength(1);
  });

  it('story 15-08 criterion 6: a FOUND candidate enters the catalogue once a copy keeping it is published (create, edit, draft publish), after the commit; a draft alone writes nothing', async () => {
    const me = await seller('promouvoir');
    const create = (body: object) => http().post('/v1/seller/listings').set('Cookie', me.cookie).send(body);
    const heldFor = async (label: string, id: string) => {
      const isbn = newIsbn();
      sourceHas(isbn, id);
      await ask(me, isbn).expect(200);
      await settled();
      return { isbn, book: await work(label, isbn) };
    };
    const inCatalogue = async (isbn: string, id: string) => {
      expect(await prisma.editionCover.findUniqueOrThrow({ where: { isbn } })).toMatchObject({
        status: 'FOUND',
        source: 'OPEN_LIBRARY',
        sourceId: id,
        url: coverUrl(isbn),
        publicId: `${FOLDER}/covers/${isbn}`,
        width: 600,
        height: 900,
      });
      expect(cloudinary.uploads.filter((u) => u.publicId === `${FOLDER}/covers/${isbn}`)).toEqual([{ bytes: `cover:${id}`, type: 'jpeg', publicId: `${FOLDER}/covers/${isbn}`, assetFolder: `${FOLDER}/covers` }]);
      expect(await prisma.coverCandidate.findUniqueOrThrow({ where: { isbn } })).toMatchObject({ status: 'FOUND', bytes: null, bytesDroppedAt: expect.any(Date) });
    };

    // A draft only: nothing uploaded, the catalogue unchanged.
    const drafted = await heldFor('brouillon', '501');
    await create(copy(drafted.book, { publish: false, useEditionCover: true })).expect(201);
    await settled();
    expect(cloudinary.uploads.some((u) => u.publicId === `${FOLDER}/covers/${drafted.isbn}`)).toBe(false);
    expect(await prisma.editionCover.findUnique({ where: { isbn: drafted.isbn } })).toBeNull();
    // A copy published with the box unchecked promotes nothing either.
    const unchecked = (await create(copy(drafted.book, { useEditionCover: false, photoUploadIds: [await photo(me)] })).expect(201)).body;
    await settled();
    expect(await prisma.editionCover.findUnique({ where: { isbn: drafted.isbn } })).toBeNull();

    // POST: the held cover alone is enough to publish; then copied once to the catalogue.
    const created = await heldFor('creer', '502');
    const listing = (await create(copy(created.book, { useEditionCover: true })).expect(201)).body;
    expect(listing.status).toBe('PUBLISHED');
    await settled();
    await inCatalogue(created.isbn, '502');
    // The book's card shows the cover.
    expect((await http().get(`/v1/books/${created.book.slug}`).expect(200)).body.picture).toBe(coverUrl(created.isbn));
    // A second copy published later: no second upload.
    await create(copy(created.book, { useEditionCover: true })).expect(201);
    await settled();
    await inCatalogue(created.isbn, '502');

    // PATCH: the published copy of `drafted` keeps the box now.
    await http().patch(`/v1/seller/listings/${unchecked.id}`).set('Cookie', me.cookie).send({ useEditionCover: true }).expect(200);
    await settled();
    await inCatalogue(drafted.isbn, '501');

    // A studio draft published (story 15-06).
    const fromDraft = await heldFor('studio', '503');
    const draft = (await http().post('/v1/seller/drafts').set('Cookie', me.cookie).expect(201)).body;
    await http()
      .patch(`/v1/seller/drafts/${draft.id}`)
      .set('Cookie', me.cookie)
      .send({ revision: draft.revision, book: { title: fromDraft.book.title, author: 'Auteur Témoin', isbn: fromDraft.isbn }, copy: { condition: 'GOOD', priceXaf: 2500 }, useEditionCover: true })
      .expect(200);
    await settled();
    expect(await prisma.editionCover.findUnique({ where: { isbn: fromDraft.isbn } })).toBeNull();
    await http().post(`/v1/seller/drafts/${draft.id}/publish`).set('Cookie', me.cookie).expect(200);
    await settled();
    await inCatalogue(fromDraft.isbn, '503');
  });

  it('story 15-08 criterion 7: published with a photo while PENDING, the cover fetched later enters the catalogue; Cloudinary down then, the sweep copies it and the photo shows meanwhile', async () => {
    const me = await seller('plus-tard');
    const isbn = newIsbn();
    sourceHas(isbn, '701');
    const book = await work('plus-tard', isbn);
    const answer = source.holdNext();
    expect((await ask(me, isbn).expect(200)).body.status).toBe('PENDING');
    const own = await photo(me);
    // Cloudinary down when the cover arrives: held, the copy shows its photo.
    cloudinary.failing = true;
    const listing = (await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { useEditionCover: true, photoUploadIds: [own] })).expect(201)).body;
    answer();
    await settled();
    expect(await prisma.editionCover.findUnique({ where: { isbn } })).toBeNull();
    expect(await prisma.coverCandidate.findUniqueOrThrow({ where: { isbn } })).toMatchObject({ status: 'FOUND', bytesDroppedAt: null, claimedAt: null });
    const before = (await http().get(`/v1/books/${book.slug}`).expect(200)).body;
    expect(before.offers.find((o: { listingId: string }) => o.listingId === listing.id)).toMatchObject({ coverIncluded: false });
    expect(before.picture).toBe(listing.photos[0]);
    // The next sweep copies it.
    cloudinary.failing = false;
    expect((await candidates().sweep(new Date())).promoted).toBeGreaterThanOrEqual(1);
    expect((await prisma.editionCover.findUniqueOrThrow({ where: { isbn } })).url).toBe(coverUrl(isbn));
    const after = (await http().get(`/v1/books/${book.slug}`).expect(200)).body;
    expect(after.offers.find((o: { listingId: string }) => o.listingId === listing.id)).toMatchObject({ coverIncluded: true, photos: [listing.photos[0], coverUrl(isbn)] });
    expect(after.picture).toBe(coverUrl(isbn));

    // A cover fetched after the publish, Cloudinary up: copied by the worker itself, no sweep needed.
    const later = newIsbn();
    sourceHas(later, '702');
    const laterBook = await work('plus-tard-2', later);
    const held = source.holdNext();
    await ask(me, later).expect(200);
    await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(laterBook, { useEditionCover: true, photoUploadIds: [await photo(me)] })).expect(201);
    held();
    await settled();
    expect((await prisma.editionCover.findUniqueOrThrow({ where: { isbn: later } })).url).toBe(coverUrl(later));

    // Cloudinary's own report too small at that copy: destroyed, NONE, never in the catalogue.
    const small = newIsbn();
    sourceHas(small, '128');
    cloudinary.reports.set('cover:128', { width: 128, height: 212 });
    const smallBook = await work('petite', small);
    await ask(me, small).expect(200);
    await settled();
    await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(smallBook, { useEditionCover: true, photoUploadIds: [await photo(me)] })).expect(201);
    await settled();
    expect(cloudinary.destroyed).toContain(`${FOLDER}/covers/${small}`);
    expect(await prisma.editionCover.findUnique({ where: { isbn: small } })).toBeNull();
    expect(await prisma.coverCandidate.findUniqueOrThrow({ where: { isbn: small } })).toMatchObject({ status: 'NONE', bytes: null });
  });

  it('story 15-08 review round 1 (P1): a batch outliving its 2 min claim never asks the source twice for one ISBN; each row is claimed again before its attempt', async () => {
    const [first, second, third] = [newIsbn(), newIsbn(), newIsbn()];
    // Written last due first: the table's physical order is then the reverse of the due order, as
    // on a CI database whose deleted rows left free space (the four CI failures of PR #144). The
    // batch still asks them in their due order.
    const dueAt = new Date(Date.now() - 10_000);
    for (const [i, isbn] of [first, second, third].entries()) sourceHas(isbn, `90${i}`);
    for (const [i, isbn] of [...[first, second, third].entries()].reverse()) {
      const due = new Date(dueAt.getTime() + i);
      await prisma.coverCandidate.create({ data: { isbn, status: 'QUEUED', attempts: 0, nextAttemptAt: due, checkedAt: due, updatedAt: due } });
    }
    const real = Date.now.bind(Date);
    let ahead = 0;
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => real() + ahead);
    try {
      const t0 = new Date();
      const gateFirst = source.holdNext();
      const run = candidates().fetchDue(t0);
      await vi.waitFor(() => expect(source.asked).toContain(first));
      // The first attempt takes 90 s; the second is held in its turn.
      ahead = 90_000;
      const gateSecond = source.holdNext();
      gateFirst();
      await vi.waitFor(() => expect(source.asked).toContain(second));
      // 2 min 1 s after the batch's claim, another run (the sweep, a kick): the second row is held
      // by a fresh claim, the third's batch claim has expired and is taken here.
      await candidates().fetchDue(new Date(t0.getTime() + COVER_CLAIM_TTL_MS + 1_000));
      gateSecond();
      await run;
    } finally {
      clock.mockRestore();
    }
    for (const isbn of [first, second, third]) expect({ isbn, asked: source.asked.filter((one) => one === isbn).length }).toEqual({ isbn, asked: 1 });
    for (const isbn of [first, second, third]) expect(await prisma.coverCandidate.findUniqueOrThrow({ where: { isbn } })).toMatchObject({ status: 'FOUND', claimedAt: null });
  });

  it('story 15-08 review round 1 (P3): the retry comes 2 minutes after the failed attempt ends, not after its claim', async () => {
    const me = await seller('reessai');
    const slow = newIsbn();
    source.answers.set(slow, 'down');
    const gate = source.holdNext();
    await ask(me, slow).expect(200);
    await vi.waitFor(() => expect(source.asked).toContain(slow));
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    const failedAt = Date.now();
    gate();
    await settled();
    const row = await prisma.coverCandidate.findUniqueOrThrow({ where: { isbn: slow } });
    expect(row).toMatchObject({ status: 'QUEUED', attempts: 1 });
    expect(row.nextAttemptAt.getTime()).toBeGreaterThanOrEqual(failedAt + COVER_RETRY_DELAY_MS - 100);
  });

  it('story 15-08 review round 1 (P3): Cloudinary refusing the image for good (a 4xx) is NONE, never sent again; down (a 5xx) is tried again', async () => {
    const me = await seller('refus-cloudinary');
    const isbn = newIsbn();
    sourceHas(isbn, '400');
    const book = await work('refus-cloudinary', isbn);
    await ask(me, isbn).expect(200);
    await settled();
    cloudinary.refusing = 400;
    await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { useEditionCover: true, photoUploadIds: [await photo(me)] })).expect(201);
    await settled();
    expect(await prisma.coverCandidate.findUniqueOrThrow({ where: { isbn } })).toMatchObject({ status: 'NONE', bytes: null, claimedAt: null });
    await candidates().sweep(new Date());
    expect(cloudinary.tried.filter((one) => one === `${FOLDER}/covers/${isbn}`)).toHaveLength(1);
    expect(await prisma.editionCover.findUnique({ where: { isbn } })).toBeNull();
    // A 429 is not the image's fault: held, the sweep tries again.
    const busy = newIsbn();
    sourceHas(busy, '429');
    const busyBook = await work('cloudinary-occupe', busy);
    await ask(me, busy).expect(200);
    await settled();
    cloudinary.refusing = 429;
    await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(busyBook, { useEditionCover: true, photoUploadIds: [await photo(me)] })).expect(201);
    await settled();
    expect(await prisma.coverCandidate.findUniqueOrThrow({ where: { isbn: busy } })).toMatchObject({ status: 'FOUND', bytesDroppedAt: null });
    cloudinary.refusing = null;
    await candidates().sweep(new Date());
    expect((await prisma.editionCover.findUniqueOrThrow({ where: { isbn: busy } })).url).toBe(coverUrl(busy));
  });

  it('story 15-08 review round 1 (P3): published with only its held cover, which Cloudinary then finds too small: still published, no picture (the generated cover shows)', async () => {
    const me = await seller('seule-couverture');
    const isbn = newIsbn();
    sourceHas(isbn, '129');
    cloudinary.reports.set('cover:129', { width: 100, height: 150 });
    const book = await work('seule-couverture', isbn);
    await ask(me, isbn).expect(200);
    await settled();
    const listing = (await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { useEditionCover: true })).expect(201)).body;
    expect(listing.status).toBe('PUBLISHED');
    await settled();
    expect(await prisma.coverCandidate.findUniqueOrThrow({ where: { isbn } })).toMatchObject({ status: 'NONE', bytes: null });
    expect(await prisma.editionCover.findUnique({ where: { isbn } })).toBeNull();
    const page = (await http().get(`/v1/books/${book.slug}`).expect(200)).body;
    expect(page.offers.find((o: { listingId: string }) => o.listingId === listing.id)).toMatchObject({ coverIncluded: false, photos: [] });
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } })).status).toBe('PUBLISHED');
  });

  it('story 15-08 review round 1 (P3): an image dropped at 7 days while a copy keeping it was being published is fetched again by the sweep and enters the catalogue', async () => {
    const me = await seller('course-7-jours');
    const isbn = newIsbn();
    sourceHas(isbn, '777');
    const book = await work('course-7-jours', isbn);
    await ask(me, isbn).expect(200);
    await settled();
    // The drop read no published keeper (the publish had not committed yet).
    await prisma.coverCandidate.update({ where: { isbn }, data: { fetchedAt: new Date(Date.now() - 8 * 24 * 3600 * 1000) } });
    await candidates().sweep(new Date());
    expect(await prisma.coverCandidate.findUniqueOrThrow({ where: { isbn } })).toMatchObject({ status: 'FOUND', bytes: null, bytesDroppedAt: expect.any(Date) });
    // The publish commits: nothing held to promote.
    await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { useEditionCover: true, photoUploadIds: [await photo(me)] })).expect(201);
    await settled();
    expect(await prisma.editionCover.findUnique({ where: { isbn } })).toBeNull();
    const asked = source.asked.filter((one) => one === isbn).length;
    // The next sweep queues it again, fetches it and copies it.
    await candidates().sweep(new Date());
    await settled();
    expect(source.asked.filter((one) => one === isbn)).toHaveLength(asked + 1);
    expect((await prisma.editionCover.findUniqueOrThrow({ where: { isbn } })).url).toBe(coverUrl(isbn));
  });

  it('story 15-08 review round 2 (P3): a lookup fetches its own ISBN at once, never other sellers\' due rows (left to the sweep)', async () => {
    const me = await seller('file-propre');
    const other = newIsbn();
    sourceHas(other, '611');
    const due = new Date(Date.now() - 10_000);
    await prisma.coverCandidate.create({ data: { isbn: other, status: 'QUEUED', attempts: 0, nextAttemptAt: due, checkedAt: due, updatedAt: due } });
    const isbn = newIsbn();
    sourceHas(isbn, '612');
    expect((await ask(me, isbn).expect(200)).body.status).toBe('PENDING');
    await settled();
    expect(source.asked).toContain(isbn);
    expect(source.asked).not.toContain(other);
    expect(await prisma.coverCandidate.findUniqueOrThrow({ where: { isbn: other } })).toMatchObject({ status: 'QUEUED', claimedAt: null });
    await candidates().sweep(new Date());
    expect(await prisma.coverCandidate.findUniqueOrThrow({ where: { isbn: other } })).toMatchObject({ status: 'FOUND' });
  });

  it('story 15-08 review round 2 (P3): queued, then the contact unset: UNKNOWN (lookup and polling), never PENDING for ever', async () => {
    const me = await seller('sans-contact');
    const isbn = newIsbn();
    const due = new Date(Date.now() - 10_000);
    await prisma.coverCandidate.create({ data: { isbn, status: 'QUEUED', attempts: 0, nextAttemptAt: due, checkedAt: due, updatedAt: due } });
    source.configured = false;
    expect((await ask(me, isbn).expect(200)).body).toEqual({ status: 'UNKNOWN', url: null, previewUrl: null });
    expect((await state(me, isbn).expect(200)).body).toEqual({ status: 'UNKNOWN', url: null, previewUrl: null });
    source.configured = true;
    expect((await state(me, isbn).expect(200)).body.status).toBe('PENDING');
  });

  it('story 15-08 review round 2 (P3): the sweep\'s later steps read the time its fetches took, never the clock it started with', async () => {
    const me = await seller('horloge');
    const old = newIsbn();
    sourceHas(old, '613');
    await ask(me, old).expect(200);
    await settled();
    await prisma.coverCandidate.update({ where: { isbn: old }, data: { fetchedAt: new Date(Date.now() - 8 * 24 * 3600 * 1000) } });
    const real = Date.now.bind(Date);
    let calls = 0;
    // The sweep's first read of the clock is its start; every later one is 5 minutes on (its fetches took that long).
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => real() + (calls++ === 0 ? 0 : 5 * 60_000));
    const t0 = new Date();
    try {
      await candidates().sweep(t0);
    } finally {
      clock.mockRestore();
    }
    const dropped = (await prisma.coverCandidate.findUniqueOrThrow({ where: { isbn: old } })).bytesDroppedAt!;
    expect(dropped.getTime()).toBeGreaterThanOrEqual(t0.getTime() + 5 * 60_000);
  });

  it('story 15-08 criterion 8: PENDING, UNKNOWN or NONE is no picture to publish with; kept, whatever its state (PENDING, FAILED, NONE), it takes one of the 6 places', async () => {
    const me = await seller('pas-encore');
    const create = (body: object) => http().post('/v1/seller/listings').set('Cookie', me.cookie).send(body);
    const pending = newIsbn();
    sourceHas(pending);
    const pendingBook = await work('en-cours', pending);
    const answer = source.holdNext();
    await ask(me, pending).expect(200);
    const failed = newIsbn();
    await prisma.coverCandidate.create({ data: { isbn: failed, status: 'FAILED', attempts: 2, nextAttemptAt: new Date(), checkedAt: new Date(), updatedAt: new Date() } });
    const none = newIsbn();
    await prisma.coverCandidate.create({ data: { isbn: none, status: 'NONE', attempts: 1, nextAttemptAt: new Date(), checkedAt: new Date(), updatedAt: new Date() } });
    // Letters only in the title: a run of digits may read as a phone number (the contact guard).
    const failedBook = await work('refus-echec', failed);
    const noneBook = await work('refus-aucune', none);
    for (const isbn of [pending, failed, none]) {
      const book = isbn === pending ? pendingBook : isbn === failed ? failedBook : noneBook;
      const res = await create(copy(book, { useEditionCover: true }));
      expect({ isbn: isbn === pending ? 'pending' : isbn === failed ? 'failed' : 'none', status: res.status, body: res.body }).toMatchObject({ status: 400, body: { error: { code: 'PHOTO_REQUIRED' } } });
    }
    // 6 photos with the box kept, whatever the cover's state: refused, the cover counted (review
    // round 1 P1: FAILED and NONE were not counted, so a cover found later made a 7th picture).
    const six = [];
    for (let i = 0; i < 6; i++) six.push(await photo(me));
    for (const [state, book] of [['pending', pendingBook], ['failed', failedBook], ['none', noneBook]] as const) {
      const res = await create(copy(book, { useEditionCover: true, photoUploadIds: six }));
      expect({ state, status: res.status, error: res.body.error }).toMatchObject({
        state,
        status: 400,
        error: { code: 'VALIDATION_FAILED', message: '6 photos au plus, couverture comprise.' },
      });
    }
    // The box not kept: 6 photos are the 6.
    expect((await create(copy(failedBook, { useEditionCover: false, photoUploadIds: six })).expect(201)).body.status).toBe('PUBLISHED');
    answer();
    await settled();
  });

  it('a published copy of 6 photos and its kept cover (7 pictures), the cover not found: its draft lacks no picture and is published; a count that grows is still refused', async () => {
    const me = await seller('sept');
    const isbn = newIsbn();
    await prisma.coverCandidate.create({ data: { isbn, status: 'FAILED', attempts: 2, nextAttemptAt: new Date(), checkedAt: new Date(), updatedAt: new Date() } });
    const book = await work('sept-images', isbn);
    const six = [];
    for (let i = 0; i < 6; i++) six.push(await photo(me));
    const made = (await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { useEditionCover: false, photoUploadIds: six })).expect(201)).body;
    const open = async () => (await http().post(`/v1/seller/listings/${made.id}/draft`).set('Cookie', me.cookie).expect(200)).body;
    const save = (id: string, body: object) => http().patch(`/v1/seller/drafts/${id}`).set('Cookie', me.cookie).send(body).expect(200);
    // The box kept on the 6 photos of a copy that had it unticked: a seventh picture, refused.
    const growing = await open();
    expect((await save(growing.id, { revision: growing.revision, useEditionCover: true })).body.missing).toEqual(['PICTURES']);
    expect((await http().post(`/v1/seller/drafts/${growing.id}/publish`).set('Cookie', me.cookie).expect(409)).body.error.code).toBe('DRAFT_INCOMPLETE');
    await http().delete(`/v1/seller/drafts/${growing.id}`).set('Cookie', me.cookie).expect(204);
    // A copy that already counts 7 (kept in the past): its count does not grow.
    await prisma.listing.update({ where: { id: made.id }, data: { useEditionCover: true } });
    const draft = await open();
    expect(draft).toMatchObject({ useEditionCover: true, missing: [] });
    const list = (await http().get('/v1/seller/drafts').set('Cookie', me.cookie).expect(200)).body.items;
    expect(list.find((item: { id: string }) => item.id === draft.id).missing).toEqual([]);
    await save(draft.id, { revision: draft.revision, copy: { ...draft.copy, priceXaf: 3100 } });
    await http().post(`/v1/seller/drafts/${draft.id}/publish`).set('Cookie', me.cookie).expect(200);
    expect(await prisma.listing.findUniqueOrThrow({ where: { id: made.id } })).toMatchObject({ priceXaf: 3100, useEditionCover: true, status: 'PUBLISHED' });
    expect(await prisma.listingPhoto.count({ where: { listingId: made.id } })).toBe(6);
  });

  it('a draft read again once its cover arrived no longer lacks a picture, at the same revision; the box unticked, it still does', async () => {
    const me = await seller('arrivee');
    const isbn = newIsbn();
    sourceHas(isbn);
    const answer = source.holdNext();
    await ask(me, isbn).expect(200);
    const draft = (await http().post('/v1/seller/drafts').set('Cookie', me.cookie).expect(201)).body;
    const save = (body: object) => http().patch(`/v1/seller/drafts/${draft.id}`).set('Cookie', me.cookie).send(body).expect(200);
    const read = async () => (await http().get(`/v1/seller/drafts/${draft.id}`).set('Cookie', me.cookie).expect(200)).body;
    const saved = (await save({ revision: draft.revision, book: { isbn } })).body;
    expect(saved.missing).toContain('PICTURES');
    answer();
    await settled();
    const arrived = await read();
    expect(arrived.missing).not.toContain('PICTURES');
    expect(arrived.revision).toBe(saved.revision);
    await save({ revision: arrived.revision, useEditionCover: false });
    expect((await read()).missing).toContain('PICTURES');
  });

  it('story 15-08 criterion 9: a cover in the catalogue answers at once, nothing queued; REMOVED is NONE, never queued, fetched or promoted, even with an old candidate', async () => {
    const me = await seller('catalogue');
    const isbn = newIsbn();
    await foundCover(isbn);
    const asked = source.asked.length;
    expect((await ask(me, isbn).expect(200)).body).toEqual({ status: 'FOUND', url: coverUrl(isbn), previewUrl: null });
    await settled();
    expect(await prisma.coverCandidate.findUnique({ where: { isbn } })).toBeNull();
    expect(source.asked.length).toBe(asked);

    const removed = newIsbn();
    const book = await work('retiree', removed);
    await prisma.coverCandidate.create({
      data: { isbn: removed, status: 'FOUND', attempts: 1, nextAttemptAt: new Date(), checkedAt: new Date(), updatedAt: new Date(), sourceId: '9', bytes: coverBytes('9'), type: 'jpeg', width: 600, height: 900, fetchedAt: new Date() },
    });
    await prisma.editionCover.create({ data: { isbn: removed, status: 'REMOVED', checkedAt: new Date() } });
    expect((await ask(me, removed).expect(200)).body).toEqual({ status: 'NONE', url: null, previewUrl: null });
    expect((await http().get(previewOf(removed)).set('Cookie', me.cookie).expect(404)).body.error.code).toBe('COVER_NOT_FOUND');
    // A copy keeping the box is published with a photo: nothing promoted; the sweep drops the candidate.
    const uploads = cloudinary.uploads.length;
    await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { useEditionCover: true, photoUploadIds: [await photo(me)] })).expect(201);
    await settled();
    await candidates().sweep(new Date());
    expect(cloudinary.uploads.length).toBe(uploads);
    expect(await prisma.coverCandidate.findUnique({ where: { isbn: removed } })).toBeNull();
    expect((await prisma.editionCover.findUniqueOrThrow({ where: { isbn: removed } })).status).toBe('REMOVED');
    expect(source.asked).not.toContain(removed);
  });

  it('story 15-08 criterion 10: an image held 7 days with no published copy is dropped by the sweep, and the next lookup fetches it again', async () => {
    const me = await seller('sept-jours');
    const isbn = newIsbn();
    sourceHas(isbn);
    await ask(me, isbn).expect(200);
    await settled();
    // One held 6 days stays.
    const recent = newIsbn();
    sourceHas(recent);
    await ask(me, recent).expect(200);
    await settled();
    await prisma.coverCandidate.update({ where: { isbn }, data: { fetchedAt: new Date(Date.now() - 8 * 24 * 3600 * 1000) } });
    await prisma.coverCandidate.update({ where: { isbn: recent }, data: { fetchedAt: new Date(Date.now() - 6 * 24 * 3600 * 1000) } });
    await candidates().sweep(new Date());
    expect(await prisma.coverCandidate.findUniqueOrThrow({ where: { isbn } })).toMatchObject({ status: 'FOUND', bytes: null, bytesDroppedAt: expect.any(Date) });
    expect((await prisma.coverCandidate.findUniqueOrThrow({ where: { isbn: recent } })).bytes).not.toBeNull();
    const answer = source.holdNext();
    expect((await ask(me, isbn).expect(200)).body).toEqual({ status: 'PENDING', url: null, previewUrl: null });
    answer();
    await settled();
    expect((await ask(me, isbn).expect(200)).body).toEqual({ status: 'FOUND', url: null, previewUrl: previewOf(isbn) });
  });

  it('story 15-08: the minute sweep runs under its cron lock and fetches what was left queued (a restart: a claim older than 2 minutes)', async () => {
    const isbn = newIsbn();
    sourceHas(isbn);
    const stale = new Date(Date.now() - 3 * 60_000);
    await prisma.coverCandidate.create({ data: { isbn, status: 'QUEUED', attempts: 0, nextAttemptAt: stale, claimedAt: stale, checkedAt: stale, updatedAt: stale } });
    // The app's own every-minute run may hold the lock for its 5 s: then the next try runs.
    let run = await app.get(CoverSweep).run();
    for (let tries = 0; run.status === 'skipped' && tries < 5; tries++) {
      await new Promise((resolve) => setTimeout(resolve, 2_000));
      run = await app.get(CoverSweep).run();
    }
    expect(run).toMatchObject({ status: 'ran' });
    expect(await prisma.coverCandidate.findUniqueOrThrow({ where: { isbn } })).toMatchObject({ status: 'FOUND', claimedAt: null });
  });

  it('story 15-07 review round 2 (P2): queuing a cover spends the account\'s Open Library share, the facts lookups\' own; past it UNKNOWN, nothing queued; another account still gets PENDING', async () => {
    const greedy = await seller('part-couverture');
    const fair = await seller('part-couverture-2');
    // The facts lookups of the minute spent the whole share (10 requests).
    const share = OPEN_LIBRARY_ACCOUNT_SHARES.for(greedy.id);
    for (let i = 0; i < OPEN_LIBRARY_REQUESTS_PER_ACCOUNT_MINUTE; i++) expect(share.take()).toBe(true);
    const isbn = newIsbn();
    sourceHas(isbn);
    const asked = source.asked.length;
    expect((await ask(greedy, isbn).expect(200)).body).toEqual({ status: 'UNKNOWN', url: null, previewUrl: null });
    await settled();
    expect(source.asked.length).toBe(asked);
    expect(await prisma.coverCandidate.findUnique({ where: { isbn } })).toBeNull();
    expect((await ask(fair, isbn).expect(200)).body).toEqual({ status: 'PENDING', url: null, previewUrl: null });
    await settled();
  });

  it('story 15-07 review round 3 (P2-3): a studio minute is facts and cover alike: 2 new books (3 + 1 requests each) of the 10, then the third\'s facts and cover are UNKNOWN', async () => {
    const me = await seller('minute-studio');
    const books = [newIsbn(), newIsbn(), newIsbn()];
    for (const isbn of books) sourceHas(isbn);
    const factsOf = (isbn: string) => http().get(`/v1/seller/editions/by-isbn?isbn=${isbn}`).set('Cookie', me.cookie).expect(200);
    for (const isbn of books.slice(0, 2)) {
      expect((await factsOf(isbn)).body.status).toBe('FOUND');
      expect((await ask(me, isbn).expect(200)).body.status).toBe('PENDING');
    }
    // 8 of the 10 spent: the third book's facts do not fit (its first 2 requests take the last 2,
    // the author's finds none, as the adapter takes request by request); its cover neither.
    expect((await factsOf(books[2]!)).body.status).toBe('UNKNOWN');
    expect((await ask(me, books[2]!).expect(200)).body.status).toBe('UNKNOWN');
    await settled();
  });

  it('criterion 3: an invalid ISBN or an ISBN-10 is 400 and nothing is queued; without a contact UNKNOWN and nothing queued; a seller of an approved shop only', async () => {
    const me = await seller('invalide');
    const before = source.asked.length;
    for (const typed of ['9782266261547', '2266261548', '226626154X', 'abc', '', '9'.repeat(41)])
      expect((await ask(me, typed).expect(400)).body.error.code).toBe('ISBN_INVALID');
    await http().get('/v1/seller/editions/cover').set('Cookie', me.cookie).expect(400);
    source.configured = false;
    const unset = newIsbn();
    expect((await ask(me, unset).expect(200)).body).toEqual({ status: 'UNKNOWN', url: null, previewUrl: null });
    await settled();
    expect(await prisma.coverCandidate.findUnique({ where: { isbn: unset } })).toBeNull();
    expect(source.asked.length).toBe(before);
    expect((await ask(await account('lecteur'), newIsbn()).expect(403)).body.error.code).toBe('FORBIDDEN');
    await http().get(`/v1/seller/editions/cover?isbn=${newIsbn()}`).expect(401);
  });

  /** A copy of `book` as « Le livre » sends it once tapped. */
  const copy = (book: { title: string; author: string; editionId: string }, extra: Record<string, unknown> = {}) => ({
    book: { title: book.title, author: book.author },
    fromEditionId: book.editionId,
    condition: 'GOOD',
    priceXaf: 2500,
    publish: true,
    ...extra,
  });

  it('criterion 4: published without a photo only with a FOUND cover kept; create, edit and publish again; the takedown leaves it published', async () => {
    const me = await seller('publier');
    const withCover = newIsbn();
    // In the catalogue already (a copy published with it, story 15-08).
    await foundCover(withCover);
    const covered = await work('avec', withCover);
    const bare = await work('sans', newIsbn());
    const noIsbn = await work('sans-isbn', null);
    const create = (body: object) => http().post('/v1/seller/listings').set('Cookie', me.cookie).send(body);

    // No valid cover, no ISBN, or the box unchecked: PHOTO_REQUIRED as today.
    for (const body of [copy(bare, { useEditionCover: true }), copy(noIsbn, { useEditionCover: true }), copy(covered, { useEditionCover: false }), copy(covered)])
      expect((await create(body).expect(400)).body.error.code).toBe('PHOTO_REQUIRED');
    // A draft needs nothing.
    await create(copy(bare, { publish: false })).expect(201);
    // The FOUND cover kept: published, no photo.
    const published = (await create(copy(covered, { useEditionCover: true })).expect(201)).body;
    expect(published.status).toBe('PUBLISHED');
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: published.id } })).useEditionCover).toBe(true);
    const mine = (await http().get('/v1/seller/listings').set('Cookie', me.cookie).expect(200)).body.items.find((i: { id: string }) => i.id === published.id);
    expect(mine).toMatchObject({ useEditionCover: true, photos: [] });

    // Edit: unchecking the box on a published copy with no photo is refused; publish again likewise.
    expect((await http().patch(`/v1/seller/listings/${published.id}`).set('Cookie', me.cookie).send({ useEditionCover: false }).expect(400)).body.error.code).toBe('PHOTO_REQUIRED');
    await http().post(`/v1/seller/listings/${published.id}/withdraw`).set('Cookie', me.cookie).expect(200);
    await http().patch(`/v1/seller/listings/${published.id}`).set('Cookie', me.cookie).send({ useEditionCover: false }).expect(200);
    expect((await http().post(`/v1/seller/listings/${published.id}/publish`).set('Cookie', me.cookie).expect(400)).body.error.code).toBe('PHOTO_REQUIRED');
    await http().patch(`/v1/seller/listings/${published.id}`).set('Cookie', me.cookie).send({ useEditionCover: true }).expect(200);
    await http().post(`/v1/seller/listings/${published.id}/publish`).set('Cookie', me.cookie).expect(200);
    // A draft of a book without a cover, the box checked: publishing it is refused.
    const draft = (await create(copy(bare, { publish: false, useEditionCover: true })).expect(201)).body;
    expect((await http().post(`/v1/seller/listings/${draft.id}/publish`).set('Cookie', me.cookie).expect(400)).body.error.code).toBe('PHOTO_REQUIRED');

    // The admin removes the cover: the copy stays published.
    const admin = await account('admin-publier', 'ADMIN');
    await http().delete(`/v1/admin/editions/${covered.editionId}/cover`).set('Cookie', admin.cookie).expect(204);
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: published.id } })).status).toBe('PUBLISHED');
  });

  it('criterion 6: between 1 and 6 pictures, the kept cover counting as one', async () => {
    const me = await seller('six');
    const isbn = newIsbn();
    await foundCover(isbn);
    const covered = await work('six', isbn);
    const create = (body: object) => http().post('/v1/seller/listings').set('Cookie', me.cookie).send(body);

    const six = [];
    for (let i = 0; i < 6; i++) six.push(await photo(me));
    const refused = (await create(copy(covered, { useEditionCover: true, photoUploadIds: six })).expect(400)).body.error;
    expect(refused).toMatchObject({
      code: 'VALIDATION_FAILED',
      message: '6 photos au plus, couverture comprise.',
      details: [{ field: 'photoUploadIds', rules: ['picturesWithCover'], limits: { max: 6 } }],
    });
    // Nothing changed: no copy, the uploads still free.
    expect(await prisma.listing.count({ where: { storeId: me.store.id } })).toBe(0);
    expect(await prisma.listingPhoto.count({ where: { uploadId: { in: six } } })).toBe(0);
    // 5 photos and the cover: published.
    const five = (await create(copy(covered, { useEditionCover: true, photoUploadIds: six.slice(0, 5) })).expect(201)).body;
    expect(five.photos).toHaveLength(5);
    // The box unchecked: 6 photos accepted.
    const other = [];
    for (let i = 0; i < 6; i++) other.push(await photo(me));
    await create(copy(covered, { useEditionCover: false, photoUploadIds: other })).expect(201);
    // 7 photos: refused by the list's own limit.
    const seven = [...other.slice(0, 6), randomUUID()];
    expect((await create(copy(covered, { photoUploadIds: seven })).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    // An edit adding a sixth photo to the copy that keeps its cover: refused, nothing changed.
    const extra = await photo(me);
    const kept = (await http().get('/v1/seller/listings').set('Cookie', me.cookie).expect(200)).body.items.find((i: { id: string }) => i.id === five.id);
    const ids = [...kept.photos.map((p: { id: string }) => p.id), extra];
    expect((await http().patch(`/v1/seller/listings/${five.id}`).set('Cookie', me.cookie).send({ photoUploadIds: ids }).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    expect(await prisma.listingPhoto.count({ where: { listingId: five.id } })).toBe(5);
  });

  it('story 11-05: the table of contents is never the main photo by default; the kept cover stays the card\'s picture', async () => {
    const me = await seller('sommaire');
    const isbn = newIsbn();
    sourceHas(isbn);
    await ask(me, isbn).expect(200);
    // The cover is fetched in the background (story 15-08): held before the copy is published.
    await settled();
    const covered = await work('sommaire', isbn);
    const create = (body: object) => http().post('/v1/seller/listings').set('Cookie', me.cookie).send(body);
    const photoUrlOf = async (id: string) => (await prisma.listing.findUniqueOrThrow({ where: { id } })).photoUrl;
    const card = async (id: string) =>
      ((await http().get('/v1/search/copies').query({ store: me.store.slug }).expect(200)).body.items as Array<{ listingId: string; photoUrl: string | null; photoIsCover: boolean }>).find(
        (item) => item.listingId === id,
      );

    // The kept cover and the table of contents only: no main photo, the card shows the cover.
    const tocOnly = (await create(copy(covered, { useEditionCover: true, tableOfContentsUploadId: await photo(me) })).expect(201)).body;
    // The promotion to the catalogue runs after the publish commits (story 15-08).
    await settled();
    expect(await photoUrlOf(tocOnly.id)).toBeNull();
    expect(await card(tocOnly.id)).toMatchObject({ photoUrl: coverUrl(isbn), photoIsCover: true });

    // An edit that removes the last ordinary photo but keeps the table of contents: likewise.
    const own = await photo(me);
    const toc = await photo(me);
    const edited = (await create(copy(covered, { useEditionCover: true, photoUploadIds: [own], tableOfContentsUploadId: toc })).expect(201)).body;
    expect(await photoUrlOf(edited.id)).not.toBeNull();
    await http().patch(`/v1/seller/listings/${edited.id}`).set('Cookie', me.cookie).send({ photoUploadIds: [toc] }).expect(200);
    expect(await photoUrlOf(edited.id)).toBeNull();
    expect(await card(edited.id)).toMatchObject({ photoUrl: coverUrl(isbn), photoIsCover: true });

    // Picked by the seller, it is the main photo.
    const picked = (await create(copy(covered, { useEditionCover: true, tableOfContentsUploadId: await photo(me) })).expect(201)).body;
    const tocPhoto = await prisma.listingPhoto.findFirstOrThrow({ where: { listingId: picked.id } });
    await http().patch(`/v1/seller/listings/${picked.id}`).set('Cookie', me.cookie).send({ mainUploadId: tocPhoto.uploadId }).expect(200);
    expect(await photoUrlOf(picked.id)).toBe(tocPhoto.url);
  });

  /** A seller's photo URL, as the API writes it (story 04-03). */
  const sellerPhoto = (name: string) => `https://res.cloudinary.com/${CLOUD}/image/upload/v1796411361/${FOLDER}/listings/${name}`;
  /** A FOUND cover in the catalogue for `isbn` (as a published copy leaves it, story 15-08). */
  const foundCover = (isbn: string, sourceId = '42') =>
    prisma.editionCover.create({ data: { isbn, status: 'FOUND', source: 'OPEN_LIBRARY', sourceId, url: coverUrl(isbn), publicId: `${FOLDER}/covers/${isbn}`, width: 600, height: 900, checkedAt: new Date() } });
  /** A published copy in stock of `book`'s edition `editionId`, at `priceXaf`, with `photoUrl`. */
  const onSale = (me: Seller, book: { id: string }, editionId: string, priceXaf: number, photoUrl: string | null, useEditionCover = false) =>
    prisma.listing.create({
      data: { bookId: book.id, editionId, storeId: me.store.id, priceXaf, condition: 'GOOD', quantity: 1, status: 'PUBLISHED', publishedAt: new Date(), photoUrl, useEditionCover },
    });
  /** A word no other book has, letters only (the search's words). */
  const word = () => `Zorglaph${Array.from({ length: 8 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('')}`;

  it('criterion 5: a card shows the edition cover first (another edition’s if the cheapest has none), else the cheapest copy’s photo, else none: search, no-word search, live search, home', async () => {
    const me = await seller('cartes');
    const key = word();
    const lang = 'zu';
    const make = async (label: string) => {
      const book = await createWork(prisma, { slug: `${PREFIX}${label}-${randomUUID().slice(0, 8)}`, title: `${key} ${label}`, author: 'Auteur Témoin', language: lang }, { isbn: newIsbn() });
      return book;
    };
    // The cheapest copy has a photo, its edition a cover: the cover.
    const covered = await make('couverte');
    const coveredIsbn = (await prisma.bookEdition.findUniqueOrThrow({ where: { id: covered.editionId } })).isbn!;
    await foundCover(coveredIsbn);
    await onSale(me, covered, covered.editionId, 1500, sellerPhoto('couverte'));
    // Two editions: the cheapest copy's has none, the other's has one: that cover; « dès » stays the cheapest.
    const twoEditions = await make('deux');
    const other = await prisma.bookEdition.create({ data: { bookId: twoEditions.id, isbn: newIsbn() } });
    await foundCover(other.isbn!);
    await onSale(me, twoEditions, twoEditions.editionId, 1000, sellerPhoto('deux'));
    await onSale(me, twoEditions, other.id, 4000, sellerPhoto('deux-autre'));
    // No cover: the cheapest copy's photo.
    const photo = await make('photo');
    await onSale(me, photo, photo.editionId, 2000, sellerPhoto('photo'));
    await onSale(me, photo, photo.editionId, 3000, sellerPhoto('photo-chere'));
    // Neither: none (the generated cover).
    const bare = await make('nue');
    await onSale(me, bare, bare.editionId, 2500, null);

    // Each card's picture, and whether it is the edition's cover (the web then says nothing of a copy's photo).
    const expected = {
      [covered.slug]: [coverUrl(coveredIsbn), true],
      [twoEditions.slug]: [coverUrl(other.isbn!), true],
      [photo.slug]: [sellerPhoto('photo'), false],
      [bare.slug]: [null, false],
    };
    const pictures = (items: Array<{ slug: string; photoUrl: string | null; photoIsCover: boolean }>) =>
      Object.fromEntries(items.filter((i) => i.slug in expected).map((i) => [i.slug, [i.photoUrl, i.photoIsCover]]));
    const search = (query: Record<string, unknown>) => http().get('/v1/search').query(query).expect(200);
    // The search with words.
    expect(pictures((await search({ q: key })).body.items)).toEqual(expected);
    // The no-word search (the stock summary), without and with a condition (its per-offer rows).
    expect(pictures((await search({ language: lang })).body.items)).toEqual(expected);
    expect(pictures((await search({ language: lang, condition: 'GOOD' })).body.items)).toEqual(expected);
    // The live search.
    expect(pictures((await http().get('/v1/search/suggest').query({ q: key }).expect(200)).body.items)).toEqual(expected);
    // The home's arrivals (the newest books: these four).
    expect(pictures((await http().get('/v1/home').expect(200)).body.arrivals.items)).toEqual(expected);
    // « dès » stays the cheapest copy's.
    expect((await search({ q: key })).body.items.find((i: { slug: string }) => i.slug === twoEditions.slug).minPriceXaf).toBe(1000);

    // Criterion 8: the admin removes the cover: the card falls back on the photo.
    const admin = await account('admin-cartes', 'ADMIN');
    await http().delete(`/v1/admin/editions/${covered.editionId}/cover`).set('Cookie', admin.cookie).expect(204);
    expect(pictures((await search({ q: key })).body.items)[covered.slug]).toEqual([sellerPhoto('couverte'), false]);
    expect(pictures((await search({ language: lang })).body.items)[covered.slug]).toEqual([sellerPhoto('couverte'), false]);
  });

  it('criterion 7: the book page shows each offer’s photos then its kept cover, and the cover in its header and Open Graph image, credited to Open Library', async () => {
    const me = await seller('page');
    const book = await work('page', newIsbn());
    const isbn = (await prisma.bookEdition.findUniqueOrThrow({ where: { id: book.editionId } })).isbn!;
    await foundCover(isbn);
    // The cheapest: kept cover alone. Then: 2 photos and the kept cover. Then: a photo, the cover not kept.
    const alone = await onSale(me, book, book.editionId, 1000, null, true);
    const two = await onSale(me, book, book.editionId, 2000, sellerPhoto('p1'), true);
    for (const [position, name] of ['p1', 'p2'].entries()) {
      const upload = await prisma.photoUpload.create({ data: { storeId: me.store.id, publicId: `${FOLDER}/listings/${name}-${randomUUID()}` } });
      await prisma.listingPhoto.create({ data: { listingId: two.id, uploadId: upload.id, position, url: sellerPhoto(name) } });
    }
    const notKept = await onSale(me, book, book.editionId, 3000, sellerPhoto('p3'));

    const page = (await http().get(`/v1/books/${book.slug}`).expect(200)).body;
    const photosOf = (id: string) => page.offers.find((o: { listingId: string }) => o.listingId === id).photos;
    expect(photosOf(alone.id)).toEqual([coverUrl(isbn)]);
    expect(photosOf(two.id)).toEqual([sellerPhoto('p1'), sellerPhoto('p2'), coverUrl(isbn)]);
    expect(photosOf(notKept.id)).toEqual([sellerPhoto('p3')]);
    // Review P2-4: the page knows the last picture is the edition's cover, never « Photo de l'exemplaire ».
    const coverIncluded = (id: string) => page.offers.find((o: { listingId: string }) => o.listingId === id).coverIncluded;
    expect([coverIncluded(alone.id), coverIncluded(two.id), coverIncluded(notKept.id)]).toEqual([true, true, false]);
    // A copy's own picture in a list of copies: the kept cover alone is said to be the cover.
    const copies = (await http().get('/v1/search/copies').query({ store: me.store.slug }).expect(200)).body.items as Array<{ listingId: string; photoUrl: string | null; photoIsCover: boolean }>;
    const itemOf = (id: string) => copies.find((c) => c.listingId === id);
    expect(itemOf(alone.id)).toMatchObject({ photoUrl: coverUrl(isbn), photoIsCover: true });
    expect(itemOf(two.id)).toMatchObject({ photoUrl: sellerPhoto('p1'), photoIsCover: false });
    expect(itemOf(notKept.id)).toMatchObject({ photoUrl: sellerPhoto('p3'), photoIsCover: false });
    expect(page.picture).toBe(coverUrl(isbn));
    expect(page.coverCredit).toEqual({ editionId: book.editionId, openLibraryUrl: `https://openlibrary.org/isbn/${isbn}` });

    // Removed: no credit, the header shows the cheapest offer's main photo (here none: the generated cover).
    const admin = await account('admin-page', 'ADMIN');
    await http().delete(`/v1/admin/editions/${book.editionId}/cover`).set('Cookie', admin.cookie).expect(204);
    const after = (await http().get(`/v1/books/${book.slug}`).expect(200)).body;
    expect(after.coverCredit).toBeNull();
    expect(after.picture).toBeNull();
    expect(after.offers.find((o: { listingId: string }) => o.listingId === alone.id)).toMatchObject({ photos: [], coverIncluded: false });
    expect(after.offers.find((o: { listingId: string }) => o.listingId === two.id).photos).toEqual([sellerPhoto('p1'), sellerPhoto('p2')]);
    // A book with no cover: the cheapest offer's photo, no credit.
    const plain = await work('page-sans', newIsbn());
    await onSale(me, plain, plain.editionId, 1500, sellerPhoto('plain'));
    const plainPage = (await http().get(`/v1/books/${plain.slug}`).expect(200)).body;
    expect(plainPage).toMatchObject({ picture: sellerPhoto('plain'), coverCredit: null });
  });

  it('criterion 8: the admin removes a cover: REMOVED, its copy destroyed, never looked up again, journaled with the admin', async () => {
    const me = await seller('retrait');
    const isbn = newIsbn();
    await foundCover(isbn, '2137711');
    const book = await work('retrait', isbn);
    const admin = await account('admin', 'ADMIN');
    // Cloudinary refusing the destroy: 503, nothing changes, the admin can try again (review P2-5:
    // never a takedown reported done while the image is still public).
    cloudinary.destroyFailing = true;
    const refused = await http().delete(`/v1/admin/editions/${book.editionId}/cover`).set('Cookie', admin.cookie).expect(503);
    expect(refused.body.error.code).toBe('SERVICE_UNAVAILABLE');
    expect(await prisma.editionCover.findUniqueOrThrow({ where: { isbn } })).toMatchObject({ status: 'FOUND', publicId: `${FOLDER}/covers/${isbn}` });
    expect(await prisma.auditEntry.count({ where: { subjectType: 'BookEdition', subjectId: book.editionId } })).toBe(0);
    cloudinary.destroyFailing = false;
    // Only an admin: to anyone else the guichet is a 404 (story 10-07).
    expect((await http().delete(`/v1/admin/editions/${book.editionId}/cover`).set('Cookie', me.cookie).expect(404)).body.error.code).toBe('NOT_FOUND');
    await http().delete(`/v1/admin/editions/${book.editionId}/cover`).expect(404);
    await http().delete(`/v1/admin/editions/${book.editionId}/cover`).set('Cookie', admin.cookie).expect(204);
    expect(await prisma.editionCover.findUniqueOrThrow({ where: { isbn } })).toMatchObject({ status: 'REMOVED', url: null, publicId: null });
    expect(cloudinary.destroyed).toContain(`${FOLDER}/covers/${isbn}`);
    const entry = await prisma.auditEntry.findFirstOrThrow({ where: { subjectType: 'BookEdition', subjectId: book.editionId } });
    expect(entry).toMatchObject({ actorId: admin.id, action: 'EDITION_COVER_REMOVED', after: { status: 'REMOVED' } });
    // The journal names the Cloudinary asset destroyed (review P2-5).
    expect(entry.before).toMatchObject({ isbn, status: 'FOUND', sourceId: '2137711', publicId: `${FOLDER}/covers/${isbn}` });
    // An order bought with that cover draws the generated cover now (review P3): the URL is read as removed; a photo never is.
    expect(await removedCovers(prisma, [coverUrl(isbn), sellerPhoto('commande'), null])).toEqual(new Set([coverUrl(isbn)]));
    // Never looked up again, even 31 days later.
    const asked = source.asked.length;
    await prisma.editionCover.update({ where: { isbn }, data: { checkedAt: new Date(Date.now() - 31 * 24 * 3600 * 1000) } });
    expect((await ask(me, isbn).expect(200)).body).toEqual({ status: 'NONE', url: null, previewUrl: null });
    await settled();
    expect(source.asked.length).toBe(asked);
    expect(await prisma.coverCandidate.findUnique({ where: { isbn } })).toBeNull();
    // An unknown edition, or one without ISBN: 404.
    await http().delete(`/v1/admin/editions/${randomUUID()}/cover`).set('Cookie', admin.cookie).expect(404);
    await http().delete(`/v1/admin/editions/${(await work('retrait-sans', null)).editionId}/cover`).set('Cookie', admin.cookie).expect(404);
  });
});
