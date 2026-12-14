import { createHash, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { COVER_BUDGET, OpenLibraryBudget, CoverSource, CoverSourceUnavailable, type FoundCover, removedCovers } from '../src/listings/public/index.js';
import { AssetStore, ImageHostUnavailable, type AssetReport } from '../src/common/images/cloudinary-client.js';
import type { Role as UserRole } from '../src/generated/prisma/enums.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createWork } from './fixtures/works.js';
import { proveSecondFactor } from './fixtures/second-factor.js';
import { AccountShareSpent, BookFactsSource, type FoundFacts, OPEN_LIBRARY_ACCOUNT_SHARES, OPEN_LIBRARY_REQUESTS_PER_ACCOUNT_MINUTE } from '../src/catalog/public/index.js';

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

  find(isbn13: string): Promise<FoundCover | null> {
    this.asked.push(isbn13);
    const answer = this.answers.get(isbn13) ?? null;
    if (answer === 'down') return Promise.reject(new CoverSourceUnavailable('timeout'));
    return Promise.resolve(answer);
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

/** The bytes the played source hands over for cover id `id` (what Cloudinary is sent: never a URL). */
const coverBytes = (id: string) => Buffer.from(`cover:${id}`);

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

  override uploadImage(bytes: Buffer, type: string, publicId: string, assetFolder: string): Promise<AssetReport> {
    if (this.failing) return Promise.reject(new ImageHostUnavailable(502));
    this.uploads.push({ bytes: bytes.toString(), type, publicId, assetFolder });
    return Promise.resolve({ publicId, version: 1796411400, format: 'jpg', bytes: 52_000, width: 600, height: 900, assetFolder, ...this.reports.get(bytes.toString()) });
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

describe('edition covers by ISBN (story 15-01)', () => {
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
  });

  beforeEach(() => {
    ip = nextIp();
    source.configured = true;
    cloudinary.failing = false;
    cloudinary.destroyFailing = false;
    budget.take = () => true;
  });

  afterAll(async () => {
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
    const res = await http().post('/v1/auth/register').send({ name: label, email, password: PASS }).expect(201);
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

  it('criterion 1: a cover found is FOUND with its Cloudinary URL, kept with its provenance and size, and never looked up again', async () => {
    const me = await seller('trouvee');
    const isbn = newIsbn();
    sourceHas(isbn);
    const res = await ask(me, `${isbn.slice(0, 3)}-${isbn.slice(3)}`).expect(200);
    expect(res.body).toEqual({ status: 'FOUND', url: coverUrl(isbn) });
    expect(JSON.stringify(res.body)).not.toContain('archive.org');
    // The bytes the source read and checked are sent, never its URL for Cloudinary to fetch again (review P3).
    expect(cloudinary.uploads.at(-1)).toEqual({ bytes: 'cover:2137711', type: 'jpeg', publicId: `${FOLDER}/covers/${isbn}`, assetFolder: `${FOLDER}/covers` });
    expect(await prisma.editionCover.findUniqueOrThrow({ where: { isbn } })).toMatchObject({
      status: 'FOUND',
      source: 'OPEN_LIBRARY',
      sourceId: '2137711',
      url: coverUrl(isbn),
      publicId: `${FOLDER}/covers/${isbn}`,
      width: 600,
      height: 900,
    });
    const asked = source.asked.length;
    const uploads = cloudinary.uploads.length;
    expect((await ask(me, isbn).expect(200)).body).toEqual({ status: 'FOUND', url: coverUrl(isbn) });
    expect(source.asked.length).toBe(asked);
    expect(cloudinary.uploads.length).toBe(uploads);
  });

  it('story 15-07 review round 2 (P2): a cover lookup spends the account\'s Open Library share, the facts lookups\' own; past it UNKNOWN, nothing asked; another account still gets FOUND', async () => {
    const greedy = await seller('part-couverture');
    const fair = await seller('part-couverture-2');
    // The facts lookups of the minute spent the whole share (10 requests).
    const share = OPEN_LIBRARY_ACCOUNT_SHARES.for(greedy.id);
    for (let i = 0; i < OPEN_LIBRARY_REQUESTS_PER_ACCOUNT_MINUTE; i++) expect(share.take()).toBe(true);
    const isbn = newIsbn();
    sourceHas(isbn);
    const asked = source.asked.length;
    expect((await ask(greedy, isbn).expect(200)).body).toEqual({ status: 'UNKNOWN', url: null });
    expect(source.asked.length).toBe(asked);
    expect(await prisma.editionCover.findUnique({ where: { isbn } })).toBeNull();
    expect((await ask(fair, isbn).expect(200)).body).toEqual({ status: 'FOUND', url: coverUrl(isbn) });
  });

  it('story 15-07 review round 3 (P2-3): a studio minute is facts and cover alike: 2 new books (3 + 1 requests each) of the 10, then the third\'s facts and cover are UNKNOWN', async () => {
    const me = await seller('minute-studio');
    const books = [newIsbn(), newIsbn(), newIsbn()];
    for (const isbn of books) sourceHas(isbn);
    const factsOf = (isbn: string) => http().get(`/v1/seller/editions/by-isbn?isbn=${isbn}`).set('Cookie', me.cookie).expect(200);
    for (const isbn of books.slice(0, 2)) {
      expect((await factsOf(isbn)).body.status).toBe('FOUND');
      expect((await ask(me, isbn).expect(200)).body.status).toBe('FOUND');
    }
    // 8 of the 10 spent: the third book's facts do not fit (its first 2 requests take the last 2,
    // the author's finds none, as the adapter takes request by request); its cover neither.
    expect((await factsOf(books[2]!)).body.status).toBe('UNKNOWN');
    expect((await ask(me, books[2]!).expect(200)).body.status).toBe('UNKNOWN');
  });

  it('criterion 2: no cover, or one Cloudinary finds too small, is NONE, nothing kept at Cloudinary, not looked up again for 30 days; a timeout is UNKNOWN and kept nowhere', async () => {
    const me = await seller('aucune');
    const none = newIsbn();
    expect((await ask(me, none).expect(200)).body).toEqual({ status: 'NONE', url: null });
    expect(await prisma.editionCover.findUniqueOrThrow({ where: { isbn: none } })).toMatchObject({ status: 'NONE', url: null });
    const asked = source.asked.length;
    await ask(me, none).expect(200);
    expect(source.asked.length).toBe(asked);
    // 30 days later, looked up again (and found this time).
    await prisma.editionCover.update({ where: { isbn: none }, data: { checkedAt: new Date(Date.now() - 31 * 24 * 3600 * 1000) } });
    sourceHas(none, '99');
    expect((await ask(me, none).expect(200)).body.status).toBe('FOUND');
    expect(source.asked.length).toBe(asked + 1);

    // Cloudinary's own report is checked again: a copy too small is destroyed and the answer is NONE.
    const small = newIsbn();
    sourceHas(small, '128');
    cloudinary.reports.set('cover:128', { width: 128, height: 212 });
    expect((await ask(me, small).expect(200)).body).toEqual({ status: 'NONE', url: null });
    expect(cloudinary.destroyed).toContain(`${FOLDER}/covers/${small}`);
    expect((await prisma.editionCover.findUniqueOrThrow({ where: { isbn: small } })).status).toBe('NONE');

    // The source timing out: UNKNOWN, nothing stored, asked again next time.
    const slow = newIsbn();
    source.answers.set(slow, 'down');
    const uploads = cloudinary.uploads.length;
    expect((await ask(me, slow).expect(200)).body).toEqual({ status: 'UNKNOWN', url: null });
    expect(await prisma.editionCover.findUnique({ where: { isbn: slow } })).toBeNull();
    expect(cloudinary.uploads.length).toBe(uploads);
    // Cloudinary down while copying: UNKNOWN, nothing stored.
    const down = newIsbn();
    sourceHas(down);
    cloudinary.failing = true;
    expect((await ask(me, down).expect(200)).body).toEqual({ status: 'UNKNOWN', url: null });
    expect(await prisma.editionCover.findUnique({ where: { isbn: down } })).toBeNull();
    // Past the budget: UNKNOWN, the source not asked.
    cloudinary.failing = false;
    budget.take = () => false;
    const before = source.asked.length;
    expect((await ask(me, newIsbn()).expect(200)).body).toEqual({ status: 'UNKNOWN', url: null });
    expect(source.asked.length).toBe(before);
  });

  it('criterion 3: an invalid ISBN or an ISBN-10 is 400 and nothing is asked; without a contact NONE and nothing asked; a seller of an approved shop only', async () => {
    const me = await seller('invalide');
    const before = source.asked.length;
    for (const typed of ['9782266261547', '2266261548', '226626154X', 'abc', '', '9'.repeat(41)])
      expect((await ask(me, typed).expect(400)).body.error.code).toBe('ISBN_INVALID');
    await http().get('/v1/seller/editions/cover').set('Cookie', me.cookie).expect(400);
    source.configured = false;
    expect((await ask(me, newIsbn()).expect(200)).body).toEqual({ status: 'NONE', url: null });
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
    sourceHas(withCover);
    await ask(me, withCover).expect(200);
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
    sourceHas(isbn);
    await ask(me, isbn).expect(200);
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
    const covered = await work('sommaire', isbn);
    const create = (body: object) => http().post('/v1/seller/listings').set('Cookie', me.cookie).send(body);
    const photoUrlOf = async (id: string) => (await prisma.listing.findUniqueOrThrow({ where: { id } })).photoUrl;
    const card = async (id: string) =>
      ((await http().get('/v1/search/copies').query({ store: me.store.slug }).expect(200)).body.items as Array<{ listingId: string; photoUrl: string | null; photoIsCover: boolean }>).find(
        (item) => item.listingId === id,
      );

    // The kept cover and the table of contents only: no main photo, the card shows the cover.
    const tocOnly = (await create(copy(covered, { useEditionCover: true, tableOfContentsUploadId: await photo(me) })).expect(201)).body;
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
  /** A FOUND cover kept for `isbn` (as a lookup leaves it). */
  const foundCover = (isbn: string) =>
    prisma.editionCover.create({ data: { isbn, status: 'FOUND', source: 'OPEN_LIBRARY', sourceId: '42', url: coverUrl(isbn), publicId: `${FOLDER}/covers/${isbn}`, width: 600, height: 900, checkedAt: new Date() } });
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
    sourceHas(isbn);
    await ask(me, isbn).expect(200);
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
    expect((await ask(me, isbn).expect(200)).body).toEqual({ status: 'NONE', url: null });
    expect(source.asked.length).toBe(asked);
    // An unknown edition, or one without ISBN: 404.
    await http().delete(`/v1/admin/editions/${randomUUID()}/cover`).set('Cookie', admin.cookie).expect(404);
    await http().delete(`/v1/admin/editions/${(await work('retrait-sans', null)).editionId}/cover`).set('Cookie', admin.cookie).expect(404);
  });
});
