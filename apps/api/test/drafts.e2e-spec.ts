import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { AssetStore, type AssetReport } from '../src/common/images/cloudinary-client.js';
import { MailSender } from '../src/common/mail/mail-sender.js';
import type { Role as UserRole, StoreStatus } from '../src/generated/prisma/enums.js';
import { DRAFTS_MAX, PhotoCleanup } from '../src/listings/public/index.js';
import { serviceFees } from '../src/pricing/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createWork } from './fixtures/works.js';
import { FakeMailSender } from './identity/account-email-helpers.js';
import { TERMS_VERSION } from '../src/identity/public/index.js';

/** Everything this file creates starts with this prefix and is deleted by it. */
const PREFIX = 'e2e-drafts-';
const PASS = 'lecture8';
const PROOF = process.env.EDGE_PROXY_SECRET!;
const DAY = 24 * 60 * 60 * 1000;

let ipCount = 0;
const nextIp = () => `10.47.${Math.floor(++ipCount / 250)}.${ipCount % 250}`;

function cookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown;
  const all = Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  return all.map((c) => c.split(';')[0]).join('; ');
}

const uniqueWord = () => `Q${randomUUID().replace(/-/g, '').replace(/\d/g, (d) => 'ghijklmnop'[Number(d)] ?? 'g')}`;

/** Cloudinary, played in memory: nothing leaves for it; what was destroyed is recorded. */
class FakeCloudinary extends AssetStore {
  destroyed: string[] = [];
  read(): Promise<AssetReport | null> {
    return Promise.resolve(null);
  }
  destroy(publicId: string): Promise<void> {
    this.destroyed.push(publicId);
    return Promise.resolve();
  }
}

/** The rates of an order written straight in the table: the suite's (10 % + 3 %, on the reader). */
const RATES = { commissionRateBps: 1000, providerFeeBps: 300, buyerShareBps: 10_000 };

describe('the studio\'s drafts: /v1/seller/drafts (story 15-06)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const mail = new FakeMailSender();
  const cloudinary = new FakeCloudinary();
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
      .overrideProvider(MailSender)
      .useValue(mail)
      .overrideProvider(AssetStore)
      .useValue(cloudinary)
      .compile();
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
    const editions = await prisma.bookEdition.findMany({
      where: { OR: [{ bookId: { in: bookIds } }, { proposedByStoreId: { in: storeIds } }] },
      select: { id: true, bookId: true },
    });
    const proposedBookIds = [...new Set(editions.map((e) => e.bookId))].filter((id) => !bookIds.includes(id));
    await prisma.listingDraft.deleteMany({ where: { storeId: { in: storeIds } } });
    await prisma.order.deleteMany({ where: { storeId: { in: storeIds } } });
    await prisma.auditEntry.deleteMany({ where: { subjectId: { in: editions.map((e) => e.id) } } });
    await prisma.listing.deleteMany({ where: { OR: [{ storeId: { in: storeIds } }, { bookId: { in: bookIds } }] } });
    await prisma.photoUpload.deleteMany({ where: { storeId: { in: storeIds } } });
    await prisma.bookEdition.deleteMany({ where: { OR: [{ bookId: { in: bookIds } }, { proposedByStoreId: { in: storeIds } }] } });
    await prisma.book.deleteMany({ where: { id: { in: bookIds } } });
    await prisma.book.deleteMany({ where: { id: { in: proposedBookIds }, editions: { none: {} }, listings: { none: {} } } });
    await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
    const users = await prisma.user.findMany({ where: { email: { startsWith: PREFIX, endsWith: '@example.com' } }, select: { id: true } });
    const userIds = users.map((u) => u.id);
    await prisma.auditEntry.deleteMany({ where: { actorId: { in: userIds } } });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  async function account(label: string, role: UserRole = 'READER') {
    const email = `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
    const res = await http().post('/v1/auth/register').send({ name: label, email, password: PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
    const user = await prisma.user.update({ where: { email }, data: { role }, select: { id: true } });
    return { id: user.id, cookie: cookieHeader(res) };
  }

  async function seller(label: string, status: StoreStatus = 'APPROVED') {
    const who = await account(label, 'SELLER');
    const store = await prisma.store.create({
      data: {
        slug: `${PREFIX}${label}-${randomUUID().slice(0, 8)}`,
        name: `Boutique ${label}`,
        district: 'Bastos',
        ownerId: who.id,
        status,
        ...(status === 'APPROVED' && { reviewedAt: new Date(), reviewedById: who.id }),
        ...(status === 'PENDING' && { submittedAt: new Date() }),
      },
    });
    return { ...who, store };
  }

  async function work(label: string) {
    const word = uniqueWord();
    const book = await createWork(prisma, { slug: `${PREFIX}${label}-${randomUUID().slice(0, 8)}`, title: `Livre ${word}`, author: 'Auteur Témoin' });
    return { ...book, word };
  }

  /** A ready upload of the shop, `ageMs` old. */
  async function upload(storeId: string, ageMs = 0) {
    const at = new Date(Date.now() - ageMs);
    return prisma.photoUpload.create({
      data: {
        storeId,
        publicId: `${process.env.CLOUDINARY_FOLDER}/listings/${randomUUID()}`,
        status: 'READY',
        bytes: 1000,
        format: 'jpg',
        width: 1500,
        height: 2000,
        version: 1796411361n,
        readyAt: at,
        createdAt: at,
      },
    });
  }

  const newDraft = async (me: { cookie: string }) => (await http().post('/v1/seller/drafts').set('Cookie', me.cookie).expect(201)).body;
  const save = (me: { cookie: string }, id: string, body: Record<string, unknown>) => http().patch(`/v1/seller/drafts/${id}`).set('Cookie', me.cookie).send(body);

  /** A complete draft of a new copy of `book`, saved; answers its id and revision. */
  async function completeDraft(me: { cookie: string; store: { id: string } }, book: { title: string; author: string; editionId: string }, price = 2500) {
    const draft = await newDraft(me);
    const photo = await upload(me.store.id);
    const res = await save(me, draft.id, {
      revision: draft.revision,
      book: { title: book.title, author: book.author },
      fromEditionId: book.editionId,
      copy: { condition: 'GOOD', priceXaf: price },
      photoUploadIds: [photo.id],
    }).expect(200);
    expect(res.body.missing).toEqual([]);
    return res.body as { id: string; revision: number };
  }

  const offers = async (slug: string) => (await http().get(`/v1/books/${slug}`).expect(200)).body.offers as Array<{ listingId: string; priceXaf: number }>;

  it('criterion 1: « Ajouter un livre » makes an empty draft; a title typed is found again in « À compléter » with what is missing', async () => {
    const me = await seller('creer');
    const draft = await newDraft(me);
    expect(draft).toMatchObject({ listingId: null, listingStatus: null, revision: 1, book: {}, copy: {}, photos: [], missing: ['TITLE', 'AUTHOR', 'CONDITION', 'PRICE', 'PICTURES'] });
    // Opened again before anything is typed: the same draft, not a second empty one.
    expect((await newDraft(me)).id).toBe(draft.id);
    // Review round 2 P3: an untouched draft opened a while ago (another tab) is not given again.
    const tabs = await seller('onglets');
    const older = await newDraft(tabs);
    await prisma.listingDraft.update({ where: { id: older.id }, data: { createdAt: new Date(Date.now() - 60_000) } });
    expect((await newDraft(tabs)).id).not.toBe(older.id);
    await save(me, draft.id, { revision: 1, book: { title: 'Ville cruelle' } }).expect(200);
    // Once typed in, « Ajouter un livre » starts another.
    expect((await newDraft(me)).id).not.toBe(draft.id);
    // Another browser session: the same account signed in again.
    const again = await http().post('/v1/auth/login').send({ email: (await prisma.user.findUniqueOrThrow({ where: { id: me.id } })).email, password: PASS }).expect(200);
    const list = (await http().get('/v1/seller/drafts').set('Cookie', cookieHeader(again)).expect(200)).body.items;
    expect(list.find((item: { id: string }) => item.id === draft.id)).toEqual({ id: draft.id, listingId: null, title: 'Ville cruelle', photoUrl: null, missing: ['AUTHOR', 'CONDITION', 'PRICE', 'PICTURES'], updatedAt: expect.any(String) });
    expect(list).toHaveLength(2);
    expect((await http().get(`/v1/seller/drafts/${draft.id}`).set('Cookie', cookieHeader(again)).expect(200)).body.book).toEqual({ title: 'Ville cruelle' });
  });

  it('criterion 3: half filled is saved; a 300-character title is kept with its length error', async () => {
    const me = await seller('moitie');
    const draft = await newDraft(me);
    const empty = await save(me, draft.id, { revision: 1, copy: { description: 'Coin corné' } }).expect(200);
    expect(empty.body).toMatchObject({ revision: 2, missing: ['TITLE', 'AUTHOR', 'CONDITION', 'PRICE', 'PICTURES'], errors: [] });
    const long = 'T'.repeat(300);
    const res = await save(me, draft.id, { revision: 2, book: { title: long } }).expect(200);
    expect(res.body.book.title).toBe(long);
    expect(res.body.errors).toEqual([expect.objectContaining({ field: 'book.title', limits: expect.objectContaining({ max: 200 }) })]);
    expect(res.body.missing).toEqual(['AUTHOR', 'CONDITION', 'PRICE', 'PICTURES', 'INVALID_FIELDS']);
    // A field cleared (null) is gone; the others stay.
    expect((await save(me, draft.id, { revision: 3, book: { title: null, author: 'Eza Boto' } }).expect(200)).body.book).toEqual({ title: null, author: 'Eza Boto' });
    // Review round 2 P3: a price and a year typed in letters are kept as typed, each named as an error; the price is no longer missing.
    const letters = await save(me, draft.id, { revision: 4, book: { publishedYear: null, publishedYearText: 'mille neuf cent' }, copy: { priceXaf: null, priceText: 'deux mille' } }).expect(200);
    expect(letters.body.copy).toMatchObject({ priceXaf: null, priceText: 'deux mille' });
    expect(letters.body.book).toMatchObject({ publishedYearText: 'mille neuf cent' });
    expect(letters.body.errors).toEqual(expect.arrayContaining([{ field: 'priceXaf', rules: ['isInt'] }, { field: 'book.publishedYear', rules: ['isInt'] }]));
    expect(letters.body.missing).toEqual(['TITLE', 'CONDITION', 'PICTURES', 'INVALID_FIELDS']);
    // Past what a draft stores, or another type: nothing saved.
    expect((await save(me, draft.id, { revision: 4, book: { title: 'T'.repeat(2001) } }).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    expect((await save(me, draft.id, { revision: 4, copy: { priceXaf: 'cher' } }).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    expect((await save(me, draft.id, { revision: 4, storeId: randomUUID() }).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
  });

  it('review round 3 P3: a price or a year typed in letters blocks publishing, for a new copy and for a change', async () => {
    const me = await seller('lettres');
    const book = await work('lettres');
    const draft = await completeDraft(me, book);
    await save(me, draft.id, { revision: draft.revision, copy: { priceXaf: null, priceText: 'deux mille' } }).expect(200);
    const refused = await http().post(`/v1/seller/drafts/${draft.id}/publish`).set('Cookie', me.cookie).expect(409);
    expect(refused.body.error).toMatchObject({ code: 'DRAFT_INCOMPLETE', details: { missing: expect.arrayContaining(['INVALID_FIELDS']) } });
    expect(await prisma.listing.count({ where: { storeId: me.store.id } })).toBe(0);

    const ready = await completeDraft(me, book);
    const published = (await http().post(`/v1/seller/drafts/${ready.id}/publish`).set('Cookie', me.cookie).expect(200)).body;
    const change = (await http().post(`/v1/seller/listings/${published.id}/draft`).set('Cookie', me.cookie).expect(200)).body;
    await save(me, change.id, { revision: change.revision, book: { publishedYear: null, publishedYearText: 'mille neuf cent' } }).expect(200);
    const kept = await http().post(`/v1/seller/drafts/${change.id}/publish`).set('Cookie', me.cookie).expect(409);
    expect(kept.body.error).toMatchObject({ code: 'DRAFT_INCOMPLETE', details: { missing: expect.arrayContaining(['INVALID_FIELDS']) } });
    expect(await prisma.listingDraft.count({ where: { id: change.id } })).toBe(1);
  });

  it('criterion 4: a phone number in the description is kept, named, and blocks publishing', async () => {
    const me = await seller('contact');
    const book = await work('contact');
    const draft = await completeDraft(me, book);
    const res = await save(me, draft.id, { revision: draft.revision, copy: { description: 'Appelez-moi au 699 12 34 56' } }).expect(200);
    expect(res.body.copy.description).toBe('Appelez-moi au 699 12 34 56');
    expect(res.body.errors).toEqual([expect.objectContaining({ field: 'description', rules: ['TEXT_CONTAINS_PHONE'] })]);
    expect(res.body.missing).toEqual(['CONTACT_IN_TEXT']);
    const refused = await http().post(`/v1/seller/drafts/${draft.id}/publish`).set('Cookie', me.cookie).expect(409);
    expect(refused.body.error).toMatchObject({ code: 'DRAFT_INCOMPLETE', details: { missing: ['CONTACT_IN_TEXT'] } });
    expect(await prisma.listing.count({ where: { storeId: me.store.id } })).toBe(0);
  });

  it('criterion 5: pictures between 1 and 6, a kept FOUND cover counting as one', async () => {
    const me = await seller('photos');
    // An ISBN of this test alone (its cover row is deleted at the end).
    const isbn = '9789990015065';
    await prisma.editionCover.upsert({
      where: { isbn },
      create: { isbn, status: 'FOUND', source: 'OPEN_LIBRARY', sourceId: '1234567', url: 'https://res.cloudinary.com/binah-test/image/upload/v1/covers/x.jpg', publicId: 'covers/x', width: 400, height: 600, checkedAt: new Date() },
      update: {},
    });
    const draft = await newDraft(me);
    const base = { book: { title: 'Le Petit Prince', author: 'Saint-Exupéry', isbn }, copy: { condition: 'GOOD', priceXaf: 2500 } };
    // A new draft keeps the edition's cover by default (15-01): unticked here, no picture at all.
    let res = await save(me, draft.id, { revision: 1, ...base, useEditionCover: false }).expect(200);
    expect(res.body.missing).toEqual(['PICTURES']);
    res = await save(me, draft.id, { revision: 2, useEditionCover: true }).expect(200);
    expect(res.body.missing).toEqual([]);
    const six = await Promise.all(Array.from({ length: 6 }, () => upload(me.store.id)));
    res = await save(me, draft.id, { revision: 3, photoUploadIds: six.map((p) => p.id) }).expect(200);
    expect(res.body.missing).toEqual(['PICTURES']);
    expect(res.body.photos).toHaveLength(6);
    res = await save(me, draft.id, { revision: 4, useEditionCover: false }).expect(200);
    expect(res.body.missing).toEqual([]);
    expect((await save(me, draft.id, { revision: 5, photoUploadIds: [...six.map((p) => p.id), randomUUID()] }).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    await prisma.editionCover.delete({ where: { isbn } });
  });

  it('criterion 6: a complete draft publishes a new copy with the create rules; the draft is gone and readers find it', async () => {
    const me = await seller('publier');
    const book = await work('publier');
    const draft = await completeDraft(me, book, 3100);
    const res = await http().post(`/v1/seller/drafts/${draft.id}/publish`).set('Cookie', me.cookie).expect(200);
    expect(res.body).toMatchObject({ status: 'PUBLISHED', priceXaf: 3100, quantity: 1, edition: { id: book.editionId }, photos: [expect.objectContaining({ url: expect.stringContaining('res.cloudinary.com') })] });
    expect(await prisma.listingDraft.count({ where: { id: draft.id } })).toBe(0);
    expect(await offers(book.slug)).toMatchObject([{ listingId: res.body.id, priceXaf: 3100 }]);
    expect((await http().post(`/v1/seller/drafts/${draft.id}/publish`).set('Cookie', me.cookie).expect(404)).body.error.code).toBe('DRAFT_NOT_FOUND');
  });

  it('criterion 7: a published copy\'s change waits for « Publier les modifications »; « Abandonner » leaves it untouched', async () => {
    const me = await seller('changer');
    const book = await work('changer');
    const published = (await http().post(`/v1/seller/drafts/${(await completeDraft(me, book)).id}/publish`).set('Cookie', me.cookie).expect(200)).body;

    const change = (await http().post(`/v1/seller/listings/${published.id}/draft`).set('Cookie', me.cookie).expect(200)).body;
    expect(change).toMatchObject({ listingId: published.id, listingStatus: 'PUBLISHED', book: { title: book.title, author: book.author }, copy: { condition: 'GOOD', priceXaf: 2500 }, missing: [] });
    // Opened again: the same open change.
    expect((await http().post(`/v1/seller/listings/${published.id}/draft`).set('Cookie', me.cookie).expect(200)).body.id).toBe(change.id);
    await save(me, change.id, { revision: change.revision, copy: { priceXaf: 4200 } }).expect(200);
    expect(await offers(book.slug)).toMatchObject([{ listingId: published.id, priceXaf: 2500 }]);
    expect((await http().get('/v1/seller/drafts').set('Cookie', me.cookie).expect(200)).body.items).toMatchObject([{ id: change.id, listingId: published.id }]);

    const res = await http().post(`/v1/seller/drafts/${change.id}/publish`).set('Cookie', me.cookie).expect(200);
    expect(res.body).toMatchObject({ id: published.id, status: 'PUBLISHED', priceXaf: 4200, edition: { id: book.editionId } });
    expect(await offers(book.slug)).toMatchObject([{ listingId: published.id, priceXaf: 4200 }]);

    const second = (await http().post(`/v1/seller/listings/${published.id}/draft`).set('Cookie', me.cookie).expect(200)).body;
    expect(second.id).not.toBe(change.id);
    await save(me, second.id, { revision: second.revision, copy: { priceXaf: 9000 }, photoUploadIds: [] }).expect(200);
    await http().delete(`/v1/seller/drafts/${second.id}`).set('Cookie', me.cookie).expect(204);
    const row = await prisma.listing.findUniqueOrThrow({ where: { id: published.id }, include: { photos: true } });
    expect(row).toMatchObject({ priceXaf: 4200, status: 'PUBLISHED' });
    expect(row.photos).toHaveLength(1);
    // The copy's own photo is not destroyed with the abandoned change.
    expect(cloudinary.destroyed).not.toContain((await prisma.photoUpload.findUniqueOrThrow({ where: { id: row.photos[0]!.uploadId } })).publicId);
  });

  it('a description saved before the contact guard (14-02) blocks nothing until it is edited', async () => {
    const me = await seller('ancienne');
    const book = await work('ancienne');
    const published = (await http().post(`/v1/seller/drafts/${(await completeDraft(me, book)).id}/publish`).set('Cookie', me.cookie).expect(200)).body;
    await prisma.listing.update({ where: { id: published.id }, data: { description: 'Appelez le 6 99 12 34 56' } });
    const change = (await http().post(`/v1/seller/listings/${published.id}/draft`).set('Cookie', me.cookie).expect(200)).body;
    expect(change).toMatchObject({ copy: { description: 'Appelez le 6 99 12 34 56' }, missing: [], errors: [] });
    await save(me, change.id, { revision: change.revision, copy: { priceXaf: 3100 } }).expect(200);
    await http().post(`/v1/seller/drafts/${change.id}/publish`).set('Cookie', me.cookie).expect(200);
    expect(await prisma.listing.findUniqueOrThrow({ where: { id: published.id } })).toMatchObject({ priceXaf: 3100, description: 'Appelez le 6 99 12 34 56' });
    // Edited, the guard applies.
    const again = (await http().post(`/v1/seller/listings/${published.id}/draft`).set('Cookie', me.cookie).expect(200)).body;
    const edited = (await save(me, again.id, { revision: again.revision, copy: { description: 'Appelez le 6 99 12 34 57' } }).expect(200)).body;
    expect(edited.missing).toEqual(['CONTACT_IN_TEXT']);
  });

  it('criterion 8: another edition is refused while the copy is held; a price change is published', async () => {
    const me = await seller('reserve');
    const book = await work('reserve');
    const other = await work('reserve-autre');
    const published = (await http().post(`/v1/seller/drafts/${(await completeDraft(me, book)).id}/publish`).set('Cookie', me.cookie).expect(200)).body;
    await prisma.listing.update({ where: { id: published.id }, data: { quantity: 2, reservedQuantity: 1 } });
    // The order that holds it, placed at the old price (review round 1 P3-4).
    const order = await prisma.order.create({
      data: {
        ref: `BNH-15${String(Math.floor(Math.random() * 100)).padStart(2, '0')}-${String(Math.floor(Math.random() * 10_000)).padStart(4, '0')}`,
        buyerId: me.id,
        storeId: me.store.id,
        status: 'PAID',
        mode: 'CUSTOMER_PICKUP',
        booksXaf: 2500,
        ...RATES,
        ...serviceFees({ booksXaf: 2500, rates: RATES }),
        totalXaf: 2825,
        holdExpiresAt: new Date(Date.now() + 15 * 60_000),
        idempotencyKey: randomUUID(),
        items: { create: [{ listingId: published.id, quantity: 1, unitPriceXaf: 2500, title: book.title, author: book.author, condition: 'GOOD', storeName: me.store.name, storeDistrict: 'Bastos' }] },
      },
      include: { items: true },
    });
    const change = (await http().post(`/v1/seller/listings/${published.id}/draft`).set('Cookie', me.cookie).expect(200)).body;
    const moved = await save(me, change.id, { revision: change.revision, book: { title: other.title, author: other.author }, fromEditionId: other.editionId }).expect(200);
    expect((await http().post(`/v1/seller/drafts/${change.id}/publish`).set('Cookie', me.cookie).expect(409)).body.error.code).toBe('LISTING_RESERVED');
    expect(await prisma.listing.findUniqueOrThrow({ where: { id: published.id } })).toMatchObject({ editionId: book.editionId, priceXaf: 2500 });
    await save(me, change.id, { revision: moved.body.revision, book: { title: book.title, author: book.author }, fromEditionId: book.editionId, copy: { priceXaf: 2800 } }).expect(200);
    await http().post(`/v1/seller/drafts/${change.id}/publish`).set('Cookie', me.cookie).expect(200);
    expect(await prisma.listing.findUniqueOrThrow({ where: { id: published.id } })).toMatchObject({ editionId: book.editionId, priceXaf: 2800, reservedQuantity: 1 });
    // The order already placed keeps its price.
    expect(await prisma.orderItem.findUniqueOrThrow({ where: { id: order.items[0]!.id } })).toMatchObject({ listingId: published.id, unitPriceXaf: 2500 });
  });

  it('criterion 9: a save from an old revision is 409 DRAFT_CHANGED with the current draft', async () => {
    const me = await seller('deux');
    const draft = await newDraft(me);
    await save(me, draft.id, { revision: 1, book: { title: 'Premier onglet' } }).expect(200);
    const res = await save(me, draft.id, { revision: 1, book: { title: 'Second onglet' } }).expect(409);
    expect(res.body.error).toMatchObject({ code: 'DRAFT_CHANGED', details: { draft: { id: draft.id, revision: 2, book: { title: 'Premier onglet' } } } });
  });

  it('criterion 10: another shop\'s draft is 404 on every route; signed out 401; a reader 403', async () => {
    const owner = await seller('proprio');
    const intruder = await seller('intrus');
    const reader = await account('lecteur');
    const book = await work('proprio');
    const listing = (await http().post(`/v1/seller/drafts/${(await completeDraft(owner, book)).id}/publish`).set('Cookie', owner.cookie).expect(200)).body;
    const draft = await newDraft(owner);
    const calls = (id: string) => [
      http().get(`/v1/seller/drafts/${id}`),
      http().patch(`/v1/seller/drafts/${id}`).send({ revision: 1, book: { title: 'Volé' } }),
      http().post(`/v1/seller/drafts/${id}/publish`),
      http().delete(`/v1/seller/drafts/${id}`),
    ];
    for (const id of [draft.id, randomUUID(), 'pas-un-uuid']) for (const call of calls(id)) expect((await call.set('Cookie', intruder.cookie).expect(404)).body.error.code).toBe('DRAFT_NOT_FOUND');
    expect((await http().post(`/v1/seller/listings/${listing.id}/draft`).set('Cookie', intruder.cookie).expect(404)).body.error.code).toBe('LISTING_NOT_FOUND');
    expect((await http().get('/v1/seller/drafts').set('Cookie', intruder.cookie).expect(200)).body.items).toEqual([]);
    for (const call of calls(draft.id)) await call.expect(401);
    await http().post('/v1/seller/drafts').expect(401);
    for (const call of calls(draft.id)) await call.set('Cookie', reader.cookie).expect(403);
    await http().post('/v1/seller/drafts').set('Cookie', reader.cookie).expect(403);
    expect((await prisma.listingDraft.findUniqueOrThrow({ where: { id: draft.id } })).revision).toBe(1);
  });

  it('a shop no longer approved (a change asked): no new draft, no publish; its saves still work', async () => {
    const me = await seller('suspendu');
    const book = await work('suspendu');
    const draft = await completeDraft(me, book);
    await prisma.store.update({ where: { id: me.store.id }, data: { status: 'CHANGES_REQUESTED' } });
    expect((await http().post('/v1/seller/drafts').set('Cookie', me.cookie).expect(403)).body.error.code).toBe('SHOP_NOT_APPROVED');
    await save(me, draft.id, { revision: draft.revision, copy: { priceXaf: 2600 } }).expect(200);
    expect((await http().post(`/v1/seller/drafts/${draft.id}/publish`).set('Cookie', me.cookie).expect(403)).body.error.code).toBe('SHOP_NOT_APPROVED');
  });

  it('integration with 10-03: a suspended shop writes no draft (no new one, no save, no delete), each refused as its other writes; it still reads them', async () => {
    const me = await seller('suspendue');
    const book = await work('suspendue');
    const draft = await completeDraft(me, book);
    await prisma.store.update({ where: { id: me.store.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } });
    const refusals = [
      await http().post('/v1/seller/drafts').set('Cookie', me.cookie).expect(403),
      await save(me, draft.id, { revision: draft.revision, copy: { priceXaf: 2600 } }).expect(403),
      await http().delete(`/v1/seller/drafts/${draft.id}`).set('Cookie', me.cookie).expect(403),
    ];
    for (const refused of refusals) {
      // The same code and words as every seller write of a suspended shop (10-03, review P3).
      expect(refused.body.error.code).toBe('SHOP_NOT_APPROVED');
      expect(refused.body.error.message).toMatch(/suspendue/);
    }
    const row = await prisma.listingDraft.findUniqueOrThrow({ where: { id: draft.id } });
    expect(row.revision).toBe(draft.revision);
    expect(await prisma.listingDraft.count({ where: { storeId: me.store.id } })).toBe(1);
    await http().get(`/v1/seller/drafts/${draft.id}`).set('Cookie', me.cookie).expect(200);
  });

  it('criterion 11: 100 open drafts at most; the 121st save in a minute is 429', async () => {
    const me = await seller('limite');
    await prisma.listingDraft.createMany({ data: Array.from({ length: DRAFTS_MAX }, () => ({ storeId: me.store.id, createdBy: me.id, revision: 2, book: { title: 'Typé' } })) });
    const refused = await http().post('/v1/seller/drafts').set('Cookie', me.cookie).set('accept-language', 'en').expect(409);
    expect(refused.body.error.code).toBe('DRAFT_LIMIT');
    await prisma.listingDraft.deleteMany({ where: { storeId: me.store.id } });

    const saved = process.env.DRAFT_SAVE_ACCOUNT_LIMIT;
    delete process.env.DRAFT_SAVE_ACCOUNT_LIMIT;
    try {
      const draft = await newDraft(me);
      const statuses: number[] = [];
      for (let i = 0; i < 121; i++) {
        ip = `198.51.101.${(i % 250) + 1}`;
        statuses.push((await save(me, draft.id, { revision: i + 1, book: { title: `Titre ${'x'.repeat(i % 5)}` } })).status);
      }
      expect(statuses.slice(0, 120).every((status) => status === 200)).toBe(true);
      expect(statuses[120]).toBe(429);
    } finally {
      process.env.DRAFT_SAVE_ACCOUNT_LIMIT = saved;
    }
  });

  it('criterion 12: the daily cleanup keeps an upload a draft holds; deleting the draft destroys it', async () => {
    const me = await seller('nettoyage');
    const draft = await newDraft(me);
    const held = await upload(me.store.id);
    const loose = await upload(me.store.id, 2 * DAY);
    await save(me, draft.id, { revision: 1, photoUploadIds: [held.id] }).expect(200);
    await prisma.photoUpload.update({ where: { id: held.id }, data: { createdAt: new Date(Date.now() - 3 * DAY) } });
    // Too old to be added to a draft that does not hold it yet.
    expect((await save(me, draft.id, { revision: 2, photoUploadIds: [held.id, loose.id] }).expect(400)).body.error.code).toBe('PHOTO_NOT_AVAILABLE');
    await app.get(PhotoCleanup).purge();
    expect(await prisma.photoUpload.count({ where: { id: held.id } })).toBe(1);
    expect(await prisma.photoUpload.count({ where: { id: loose.id } })).toBe(0);
    // Held whatever its age: the draft still publishes with it.
    expect((await http().get(`/v1/seller/drafts/${draft.id}`).set('Cookie', me.cookie).expect(200)).body.photos).toEqual([{ id: held.id, url: expect.any(String) }]);

    await http().delete(`/v1/seller/drafts/${draft.id}`).set('Cookie', me.cookie).expect(204);
    expect(cloudinary.destroyed).toContain(held.publicId);
    expect(await prisma.photoUpload.findUniqueOrThrow({ where: { id: held.id } })).toMatchObject({ status: 'DISCARDED' });
  });

  it('an upload in another draft, or on a listing, is not available', async () => {
    const me = await seller('partage');
    const one = await newDraft(me);
    const photo = await upload(me.store.id);
    await save(me, one.id, { revision: 1, photoUploadIds: [photo.id] }).expect(200);
    const two = await newDraft(me);
    expect((await save(me, two.id, { revision: 1, photoUploadIds: [photo.id] }).expect(400)).body.error.code).toBe('PHOTO_NOT_AVAILABLE');
    expect((await save(me, two.id, { revision: 1, mainUploadId: photo.id }).expect(400)).body.error.code).toBe('MAIN_PHOTO_NOT_IN_PHOTOS');
  });

  it('criterion 13: an old DRAFT listing opens filled; publishing it publishes the listing and keeps its id', async () => {
    const me = await seller('ancien');
    const book = await work('ancien');
    const photo = await upload(me.store.id);
    const old = (
      await http()
        .post('/v1/seller/listings')
        .set('Cookie', me.cookie)
        .send({ book: { title: book.title, author: book.author }, fromEditionId: book.editionId, condition: 'VERY_GOOD', priceXaf: 1800, publish: false, photoUploadIds: [photo.id] })
        .expect(201)
    ).body;
    const change = (await http().post(`/v1/seller/listings/${old.id}/draft`).set('Cookie', me.cookie).expect(200)).body;
    expect(change).toMatchObject({ listingId: old.id, listingStatus: 'DRAFT', copy: { condition: 'VERY_GOOD', priceXaf: 1800 }, photos: [{ id: photo.id }], missing: [] });
    const res = await http().post(`/v1/seller/drafts/${change.id}/publish`).set('Cookie', me.cookie).expect(200);
    expect(res.body).toMatchObject({ id: old.id, status: 'PUBLISHED' });
    expect(await offers(book.slug)).toMatchObject([{ listingId: old.id }]);
    // The copy deleted while a change is open: the change goes with it.
    const other = (await http().post('/v1/seller/listings').set('Cookie', me.cookie).send({ book: { title: book.title, author: book.author }, condition: 'GOOD', priceXaf: 1000, publish: false }).expect(201)).body;
    const open = (await http().post(`/v1/seller/listings/${other.id}/draft`).set('Cookie', me.cookie).expect(200)).body;
    await http().delete(`/v1/seller/listings/${other.id}`).set('Cookie', me.cookie).expect(204);
    expect(await prisma.listingDraft.count({ where: { id: open.id } })).toBe(0);
  });
});
