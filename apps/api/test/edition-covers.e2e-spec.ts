import { createHash, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { CoverBudget } from '../src/catalog/covers/cover-budget.js';
import { CoverSource, CoverSourceUnavailable, type FoundCover } from '../src/catalog/covers/cover-source.js';
import { COVER_BUDGET } from '../src/catalog/covers/edition-covers.service.js';
import { AssetStore, ImageHostUnavailable, type AssetReport } from '../src/common/images/cloudinary-client.js';
import type { Role as UserRole } from '../src/generated/prisma/enums.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createWork } from './fixtures/works.js';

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

/** Cloudinary, played: what a remote upload stores (by the image's URL), what was destroyed. */
class FakeCloudinary extends AssetStore {
  uploads: Array<{ url: string; publicId: string; assetFolder: string }> = [];
  destroyed: string[] = [];
  reports = new Map<string, Partial<AssetReport>>();
  failing = false;
  assets = new Map<string, AssetReport>();

  read(publicId: string): Promise<AssetReport | null> {
    return Promise.resolve(this.assets.get(publicId) ?? null);
  }

  destroy(publicId: string): Promise<void> {
    this.destroyed.push(publicId);
    return Promise.resolve();
  }

  override uploadRemote(url: string, publicId: string, assetFolder: string): Promise<AssetReport> {
    if (this.failing) return Promise.reject(new ImageHostUnavailable(502));
    this.uploads.push({ url, publicId, assetFolder });
    return Promise.resolve({ publicId, version: 1796411400, format: 'jpg', bytes: 52_000, width: 600, height: 900, assetFolder, ...this.reports.get(url) });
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
  const budget = { take: (_now?: number) => true } as CoverBudget;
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
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
  });

  beforeEach(() => {
    ip = nextIp();
    source.configured = true;
    cloudinary.failing = false;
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
  const sourceHas = (isbn: string, id = '2137711') => source.answers.set(isbn, { imageUrl: ARCHIVE(id), sourceId: id, width: 600, height: 900 });
  const ask = (me: { cookie: string }, isbn: string) => http().get(`/v1/seller/editions/cover?isbn=${encodeURIComponent(isbn)}`).set('Cookie', me.cookie);

  it('criterion 1: a cover found is FOUND with its Cloudinary URL, kept with its provenance and size, and never looked up again', async () => {
    const me = await seller('trouvee');
    const isbn = newIsbn();
    sourceHas(isbn);
    const res = await ask(me, `${isbn.slice(0, 3)}-${isbn.slice(3)}`).expect(200);
    expect(res.body).toEqual({ status: 'FOUND', url: coverUrl(isbn) });
    expect(JSON.stringify(res.body)).not.toContain('archive.org');
    expect(cloudinary.uploads.at(-1)).toEqual({ url: ARCHIVE('2137711'), publicId: `${FOLDER}/covers/${isbn}`, assetFolder: `${FOLDER}/covers` });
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
    cloudinary.reports.set(ARCHIVE('128'), { width: 128, height: 212 });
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

  it('criterion 8: the admin removes a cover: REMOVED, its copy destroyed, never looked up again, journaled with the admin', async () => {
    const me = await seller('retrait');
    const isbn = newIsbn();
    sourceHas(isbn);
    await ask(me, isbn).expect(200);
    const book = await work('retrait', isbn);
    const admin = await account('admin', 'ADMIN');
    // Only an admin.
    expect((await http().delete(`/v1/admin/editions/${book.editionId}/cover`).set('Cookie', me.cookie).expect(403)).body.error.code).toBe('FORBIDDEN');
    await http().delete(`/v1/admin/editions/${book.editionId}/cover`).expect(401);
    await http().delete(`/v1/admin/editions/${book.editionId}/cover`).set('Cookie', admin.cookie).expect(204);
    expect(await prisma.editionCover.findUniqueOrThrow({ where: { isbn } })).toMatchObject({ status: 'REMOVED', url: null, publicId: null });
    expect(cloudinary.destroyed).toContain(`${FOLDER}/covers/${isbn}`);
    const entry = await prisma.auditEntry.findFirstOrThrow({ where: { subjectType: 'BookEdition', subjectId: book.editionId } });
    expect(entry).toMatchObject({ actorId: admin.id, action: 'EDITION_COVER_REMOVED', after: { status: 'REMOVED' } });
    expect(entry.before).toMatchObject({ isbn, status: 'FOUND', sourceId: '2137711' });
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
