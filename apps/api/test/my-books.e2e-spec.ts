import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { HomeService } from '../src/catalog/home.service.js';
import { MailSender } from '../src/common/mail/mail-sender.js';
import type { BookCondition, Role as UserRole, StoreStatus } from '../src/generated/prisma/enums.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { forcedDeadlock, whileWorkKeyHeld } from './fixtures/forced-deadlock.js';
import { createWork } from './fixtures/works.js';
import { FakeMailSender } from './identity/account-email-helpers.js';
import { TERMS_VERSION } from '../src/identity/public/index.js';

/** Everything this file creates starts with this prefix and is deleted by it. */
const PREFIX = 'e2e-mybooks-';
const PASS = 'lecture8';
const PROOF = process.env.EDGE_PROXY_SECRET!;

let ipCount = 0;
/** One client address per test: the file stays under the 120 requests a minute of one client. */
const nextIp = () => `10.46.${Math.floor(++ipCount / 250)}.${ipCount % 250}`;

function cookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown;
  const all = Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  return all.map((c) => c.split(';')[0]).join('; ');
}

/** A word no other row holds, so a search for it finds only this file's book (the test database keeps rows across runs). */
// Letters only: a title holds no long run of digits since story 14-02 (owner, 12/12/2026), and a
// random hex word can carry eight digits in a row, which the guard reads as a phone.
const uniqueWord = () => `Q${randomUUID().replace(/-/g, '').replace(/\d/g, (d) => 'ghijklmnop'[Number(d)] ?? 'g')}`;

describe('« Mes livres »: /v1/seller/listings (story 04-06)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  /** The emails the app sends (account registration): played in memory. */
  const mail = new FakeMailSender();
  let ip = nextIp();
  const http = () => {
    const agent = request(app.getHttpServer());
    const at = <T extends request.Test>(test: T) => test.set('x-binah-client-ip', ip).set('x-binah-edge', PROOF);
    return {
      get: (url: string) => at(agent.get(url)),
      post: (url: string) => at(agent.post(url)),
      put: (url: string) => at(agent.put(url)),
      patch: (url: string) => at(agent.patch(url)),
      delete: (url: string) => at(agent.delete(url)),
    };
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(MailSender).useValue(mail).compile();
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
    // A book the test's stores proposed through the API has a slug from its title (`livre-q…`),
    // not this file's prefix: its editions, and then the book, are found by the proposing store.
    const editions = await prisma.bookEdition.findMany({
      where: { OR: [{ bookId: { in: bookIds } }, { proposedByStoreId: { in: storeIds } }] },
      select: { id: true, bookId: true },
    });
    const proposedBookIds = [...new Set(editions.map((e) => e.bookId))].filter((id) => !bookIds.includes(id));
    await prisma.auditEntry.deleteMany({ where: { subjectId: { in: editions.map((e) => e.id) } } });
    await prisma.listing.deleteMany({ where: { OR: [{ storeId: { in: storeIds } }, { bookId: { in: bookIds } }] } });
    await prisma.photoUpload.deleteMany({ where: { storeId: { in: storeIds } } });
    await prisma.bookEdition.deleteMany({ where: { OR: [{ bookId: { in: bookIds } }, { proposedByStoreId: { in: storeIds } }] } });
    await prisma.book.deleteMany({ where: { id: { in: bookIds } } });
    // Those proposed books, once no other edition nor copy is on them (another store may share one).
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

  /** A SELLER account owning a shop in `status` (APPROVED: reviewed, as CHECK Store_owned_approved_reviewed wants). */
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

  /** A work with its one edition, titled with a word of its own. */
  async function work(label: string, edition: Parameters<typeof createWork>[2] = {}) {
    const word = uniqueWord();
    const book = await createWork(prisma, { slug: `${PREFIX}${label}-${randomUUID().slice(0, 8)}`, title: `Livre ${word}`, author: 'Auteur Témoin' }, edition);
    return { ...book, word };
  }

  /** A ready upload of the shop, as the photo routes leave it (listing-photos.e2e-spec.ts). */
  async function upload(storeId: string) {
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
        readyAt: new Date(),
      },
    });
  }

  /** The book of `work` as « Le livre » sends it once tapped (story 04-07): its title and author, the edition as the hint. */
  const tapped = (work: { title: string; author: string; editionId: string }) => ({ book: { title: work.title, author: work.author }, fromEditionId: work.editionId });

  /** A copy of `work`'s edition written through the API (`POST /v1/seller/listings`), with a photo unless `photoUploadIds` is given. */
  async function listed(me: { cookie: string; store: { id: string } }, work: { title: string; author: string; editionId: string }, extra: Record<string, unknown> = {}) {
    const body = { ...tapped(work), condition: 'GOOD', priceXaf: 2500, publish: true, ...extra };
    if (!('photoUploadIds' in body)) Object.assign(body, { photoUploadIds: [(await upload(me.store.id)).id] });
    const res = await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(body).expect(201);
    const row = await prisma.listing.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(row.editionId, 'the tapped edition').toBe(work.editionId);
    return res.body.id as string;
  }

  /** The copies a reader finds for `word`: the search's books (story 04-10: one card per book), then each book page's offers. */
  const search = async (word: string) => {
    const books = (await http().get('/v1/search').query({ q: word }).expect(200)).body.items as Array<{ slug: string }>;
    const offers = await Promise.all(books.map(async ({ slug }) => (await http().get(`/v1/books/${slug}`).expect(200)).body.offers as Array<{ listingId: string; priceXaf: number }>));
    return offers.flat();
  };

  /** A new book another shop created (story 04-07: its provenance); public at once, no review (story 04-08). */
  const created = (me: { store: { id: string } }, label: string) => work(label, { proposedByStoreId: me.store.id });

  it('lists the shop\'s listings with their status', async () => {
    const me = await seller('liste');
    const other = await seller('liste-autre');
    const online = await work('en-ligne');
    // A book the shop itself created: online at once, no « En attente de vérification » (story 04-08).
    const own = await created(me, 'propre');

    const draftId = await listed(me, online, { publish: false });
    const ownId = await listed(me, own);
    const onlineId = await listed(me, online, { priceXaf: 3000 });
    const soldOutId = await listed(me, online, { condition: 'NEW' });
    await prisma.listing.update({ where: { id: soldOutId }, data: { quantity: 0 } });
    const withdrawnId = await listed(me, online, { condition: 'NEW' });
    await http().post(`/v1/seller/listings/${withdrawnId}/withdraw`).set('Cookie', me.cookie).expect(200);
    await listed(other, online);

    const res = await http().get('/v1/seller/listings').set('Cookie', me.cookie).expect(200);
    const items = res.body.items as Array<Record<string, unknown>>;
    expect(items.map((i) => [i.id, i.state])).toEqual([
      [withdrawnId, 'WITHDRAWN'],
      [soldOutId, 'SOLD_OUT'],
      [onlineId, 'ONLINE'],
      [ownId, 'ONLINE'],
      [draftId, 'DRAFT'],
    ]);
    // No field names a review any more (story 04-08).
    for (const item of items) expect(Object.keys(item)).not.toContain('refusalReason');
    expect(await search(own.word)).toMatchObject([{ listingId: ownId }]);
    expect(items.find((i) => i.id === draftId)).toMatchObject({ status: 'DRAFT', deletable: true, publishedAt: null });
    expect(items.find((i) => i.id === onlineId)).toMatchObject({
      priceXaf: 3000,
      quantity: 1,
      condition: 'GOOD',
      book: { slug: online.slug, title: online.title, author: 'Auteur Témoin' },
      edition: { id: online.editionId, publisher: null, format: null, publishedYear: null, isbn: null },
      photos: [{ id: expect.any(String), url: expect.stringContaining('res.cloudinary.com') }],
    });
    // One copy for its edit view; never another shop's.
    expect((await http().get(`/v1/seller/listings/${onlineId}`).set('Cookie', me.cookie).expect(200)).body).toEqual(items.find((i) => i.id === onlineId));
  });

  it('another shop\'s listing is 404', async () => {
    const owner = await seller('proprio');
    const intruder = await seller('intrus');
    const book = await work('intrus');
    const published = await listed(owner, book);
    const draft = await listed(owner, book, { publish: false });
    const before = await prisma.listing.findMany({ where: { storeId: owner.store.id }, orderBy: { id: 'asc' } });

    const calls = (id: string) => [
      http().get(`/v1/seller/listings/${id}`),
      http().patch(`/v1/seller/listings/${id}`).send({ priceXaf: 9000 }),
      http().post(`/v1/seller/listings/${id}/withdraw`),
      http().post(`/v1/seller/listings/${id}/publish`),
      http().delete(`/v1/seller/listings/${id}`),
    ];
    for (const id of [published, draft, randomUUID(), 'pas-un-uuid'])
      for (const call of calls(id)) expect((await call.set('Cookie', intruder.cookie).expect(404)).body.error.code).toBe('LISTING_NOT_FOUND');
    expect(await prisma.listing.findMany({ where: { storeId: owner.store.id }, orderBy: { id: 'asc' } })).toEqual(before);
    expect((await http().get('/v1/seller/listings').set('Cookie', intruder.cookie).expect(200)).body.items).toEqual([]);
  });

  it('a price change is live, quantity refused', async () => {
    const me = await seller('prix');
    const book = await work('prix');
    const id = await listed(me, book);
    expect(await search(book.word)).toMatchObject([{ listingId: id, priceXaf: 2500 }]);

    const res = await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ priceXaf: 3000 }).expect(200);
    expect(res.body).toMatchObject({ id, state: 'ONLINE', priceXaf: 3000, quantity: 1 });
    expect(await search(book.word)).toMatchObject([{ listingId: id, priceXaf: 3000 }]);

    for (const [body, field] of [
      [{ priceXaf: 99 }, 'priceXaf'],
      [{ priceXaf: 2500.5 }, 'priceXaf'],
      [{ quantity: 5 }, 'quantity'],
      [{ status: 'DRAFT' }, 'status'],
      [{ description: 'x'.repeat(501) }, 'description'],
      [{ sellerRef: 'R​B' }, 'sellerRef'],
      [{ condition: null }, 'condition'],
    ] as Array<[Record<string, unknown>, string]>) {
      const refused = await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send(body).expect(400);
      expect(refused.body.error.code).toBe('VALIDATION_FAILED');
      expect(JSON.stringify(refused.body.error.details)).toContain(field);
    }
    expect(await prisma.listing.findUniqueOrThrow({ where: { id } })).toMatchObject({ priceXaf: 3000, quantity: 1, status: 'PUBLISHED', condition: 'GOOD' });

    // Description and reference: written, then cleared with null; « Acceptable » with no description too (story 04-07).
    await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ condition: 'ACCEPTABLE', description: ' Coin corné ', sellerRef: 'RAYON-B3' }).expect(200);
    expect(await prisma.listing.findUniqueOrThrow({ where: { id } })).toMatchObject({ condition: 'ACCEPTABLE', description: 'Coin corné', sellerRef: 'RAYON-B3' });
    await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ description: null }).expect(200);
    await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ condition: 'GOOD', description: null, sellerRef: null }).expect(200);
    expect(await prisma.listing.findUniqueOrThrow({ where: { id } })).toMatchObject({ condition: 'GOOD', description: null, descriptionLang: null, sellerRef: null });
  });

  it('photos: the main one changes at once, a removed one is discarded (its asset destroyed, 04-03), a published copy keeps one', async () => {
    const me = await seller('photos');
    const book = await work('photos');
    const first = await upload(me.store.id);
    const id = await listed(me, book, { photoUploadIds: [first.id] });
    const second = await upload(me.store.id);
    const res = await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ photoUploadIds: [second.id] }).expect(200);
    expect(res.body.photos).toEqual([{ id: second.id, url: expect.stringContaining(second.publicId), isMain: false, tableOfContents: false }]);
    expect((await prisma.listing.findUniqueOrThrow({ where: { id } })).photoUrl).toContain(second.publicId);
    expect(await prisma.photoUpload.findUniqueOrThrow({ where: { id: first.id } })).toMatchObject({ status: 'DISCARDED' });
    // The removed upload is no listing's to take again.
    expect((await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ photoUploadIds: [second.id, first.id] }).expect(400)).body.error.code).toBe(
      'PHOTO_NOT_AVAILABLE',
    );
    // Published: not without a photo, whatever the condition (story 04-07).
    expect((await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ photoUploadIds: [] }).expect(400)).body.error.code).toBe('PHOTO_REQUIRED');
    await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ condition: 'NEW' }).expect(200);
    expect((await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ photoUploadIds: [] }).expect(400)).body.error.code).toBe('PHOTO_REQUIRED');
    expect(await prisma.listingPhoto.count({ where: { listingId: id } })).toBe(1);
  });

  it('withdrawn copy leaves every reader answer', async () => {
    const me = await seller('retrait');
    const book = await work('retrait');
    const id = await listed(me, book);
    const reader = await account('lectrice-retrait');
    await http().put(`/v1/shelf/${id}`).set('Cookie', reader.cookie).expect(201);

    const res = await http().post(`/v1/seller/listings/${id}/withdraw`).set('Cookie', me.cookie).expect(200);
    expect(res.body).toMatchObject({ status: 'WITHDRAWN', state: 'WITHDRAWN', deletable: false });
    expect(await search(book.word)).toEqual([]);
    expect((await http().get(`/v1/books/${book.slug}`).expect(200)).body.offers).toEqual([]);
    expect(JSON.stringify(await app.get(HomeService).home())).not.toContain(id);
    expect((await http().get(`/v1/stores/${me.store.slug}`).expect(200)).body).toMatchObject({ inStock: 0, usedInStock: 0 });
    // Withdrawn twice: 409.
    expect((await http().post(`/v1/seller/listings/${id}/withdraw`).set('Cookie', me.cookie).expect(409)).body.error.code).toBe('NOT_PUBLISHED');
    // On the shelf: still there, « Plus disponible »; not newly kept by another reader.
    const shelf = await http().get('/v1/shelf').set('Cookie', reader.cookie).expect(200);
    expect(shelf.body.items).toMatchObject([{ listingId: id, inStock: false, withdrawn: true }]);
    const late = await account('lecteur-tardif');
    await http().put(`/v1/shelf/${id}`).set('Cookie', late.cookie).expect(404);

    const back = await http().post(`/v1/seller/listings/${id}/publish`).set('Cookie', me.cookie).expect(200);
    expect(back.body).toMatchObject({ status: 'PUBLISHED', state: 'ONLINE' });
    expect(await search(book.word)).toMatchObject([{ listingId: id }]);
    expect((await http().get(`/v1/books/${book.slug}`).expect(200)).body.offers).toMatchObject([{ listingId: id }]);
    expect((await http().get(`/v1/stores/${me.store.slug}`).expect(200)).body).toMatchObject({ inStock: 1, usedInStock: 1 });
    expect((await http().get('/v1/shelf').set('Cookie', reader.cookie).expect(200)).body.items).toMatchObject([{ listingId: id, inStock: true, withdrawn: false }]);
    expect((await http().post(`/v1/seller/listings/${id}/publish`).set('Cookie', me.cookie).expect(409)).body.error.code).toBe('ALREADY_PUBLISHED');
  });

  it('republish needs a photo; a draft joins another book, then publishes', async () => {
    const me = await seller('republie');
    const book = await work('republie');
    const id = await listed(me, book);
    await http().post(`/v1/seller/listings/${id}/withdraw`).set('Cookie', me.cookie).expect(200);
    // Withdrawn, its photos may all go; published again, not without one.
    await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ photoUploadIds: [] }).expect(200);
    expect((await http().post(`/v1/seller/listings/${id}/publish`).set('Cookie', me.cookie).expect(400)).body.error.code).toBe('PHOTO_REQUIRED');
    expect((await prisma.listing.findUniqueOrThrow({ where: { id } })).status).toBe('WITHDRAWN');
    // « Neuf » too needs one (story 04-07).
    await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ condition: 'NEW' }).expect(200);
    expect((await http().post(`/v1/seller/listings/${id}/publish`).set('Cookie', me.cookie).expect(400)).body.error.code).toBe('PHOTO_REQUIRED');
    await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ photoUploadIds: [(await upload(me.store.id)).id] }).expect(200);
    await http().post(`/v1/seller/listings/${id}/publish`).set('Cookie', me.cookie).expect(200);

    // A draft of another book: the book typed as `book` is, the copy joins it, then publishes.
    const elsewhere = await work('ailleurs');
    const draft = await listed(me, elsewhere, { publish: false, condition: 'NEW' });
    const picked = await http().patch(`/v1/seller/listings/${draft}`).set('Cookie', me.cookie).send({ ...tapped(book), priceXaf: 4000 }).expect(200);
    expect(picked.body).toMatchObject({ state: 'DRAFT', edition: { id: book.editionId }, book: { slug: book.slug }, priceXaf: 4000 });
    await http().post(`/v1/seller/listings/${draft}/publish`).set('Cookie', me.cookie).expect(200);
    expect(await search(book.word)).toHaveLength(2);
    // A published copy changes book too (A3, story 04-07): it moves, keeping its id.
    const other = await work('autre-edition');
    const moved = await http().patch(`/v1/seller/listings/${draft}`).set('Cookie', me.cookie).send(tapped(other)).expect(200);
    expect(moved.body).toMatchObject({ id: draft, state: 'ONLINE', edition: { id: other.editionId }, book: { slug: other.slug } });
    expect(await search(other.word)).toMatchObject([{ listingId: draft }]);

    // A draft of a book its own shop created publishes and is online at once (story 04-08).
    const own = await created(me, 'propre-publie');
    const fresh = await listed(me, own, { publish: false, condition: 'NEW' });
    expect((await http().post(`/v1/seller/listings/${fresh}/publish`).set('Cookie', me.cookie).expect(200)).body).toMatchObject({ state: 'ONLINE' });
    expect(await search(own.word)).toMatchObject([{ listingId: fresh }]);
  });

  it('only a never-published draft is deleted', async () => {
    const me = await seller('suppr');
    const book = await work('suppr');
    const photo = await upload(me.store.id);
    const draft = await listed(me, book, { publish: false, photoUploadIds: [photo.id] });
    await http().delete(`/v1/seller/listings/${draft}`).set('Cookie', me.cookie).expect(204);
    expect(await prisma.listing.findUnique({ where: { id: draft } })).toBeNull();
    expect(await prisma.photoUpload.findUniqueOrThrow({ where: { id: photo.id } })).toMatchObject({ status: 'DISCARDED' });
    await http().delete(`/v1/seller/listings/${draft}`).set('Cookie', me.cookie).expect(404);

    const published = await listed(me, book);
    expect((await http().delete(`/v1/seller/listings/${published}`).set('Cookie', me.cookie).expect(409)).body.error.code).toBe('LISTING_NOT_DELETABLE');
    await http().post(`/v1/seller/listings/${published}/withdraw`).set('Cookie', me.cookie).expect(200);
    expect((await http().delete(`/v1/seller/listings/${published}`).set('Cookie', me.cookie).expect(409)).body.error.code).toBe('LISTING_NOT_DELETABLE');
    expect(await prisma.listing.findUnique({ where: { id: published } })).not.toBeNull();
  });

  it('two actions at once on one copy: one after the other, never a 500', async () => {
    const me = await seller('course');
    const book = await work('course');
    // Withdraw and edit at once: both land, in some order.
    const id = await listed(me, book);
    const [withdrawn, edited] = await Promise.all([
      http().post(`/v1/seller/listings/${id}/withdraw`).set('Cookie', me.cookie),
      http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ priceXaf: 3100 }),
    ]);
    expect([withdrawn.status, edited.status]).toEqual([200, 200]);
    expect(await prisma.listing.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'WITHDRAWN', priceXaf: 3100 });

    // Delete and publish a draft at once: one wins, the other is told why.
    for (let round = 0; round < 3; round += 1) {
      const draft = await listed(me, book, { publish: false, condition: 'NEW' });
      const [deleted, published] = await Promise.all([
        http().delete(`/v1/seller/listings/${draft}`).set('Cookie', me.cookie),
        http().post(`/v1/seller/listings/${draft}/publish`).set('Cookie', me.cookie),
      ]);
      const row = await prisma.listing.findUnique({ where: { id: draft } });
      if (deleted.status === 204) {
        expect(published.status).toBe(404);
        expect(row).toBeNull();
      } else {
        expect([deleted.status, deleted.body.error.code, published.status]).toEqual([409, 'LISTING_NOT_DELETABLE', 200]);
        expect(row?.status).toBe('PUBLISHED');
      }
    }

    // Two withdrawals at once: one 200, one 409.
    const twice = await listed(me, book);
    const statuses = (
      await Promise.all([1, 2].map(() => http().post(`/v1/seller/listings/${twice}/withdraw`).set('Cookie', me.cookie)))
    ).map((res) => res.status);
    expect(statuses.sort((a, b) => a - b)).toEqual([200, 409]);
  });

  it('story 15-11 (criterion 13): « Supprimer » blocked by a write holding its work\'s key is run again and succeeds', async () => {
    const me = await seller('crossed-delete');
    // A book the shop made, with no other copy: the deletion takes it away too (`removeIfOrphan`).
    const book = await work('crossed-delete', { proposedByStoreId: me.store.id });
    const draft = await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: me.store.id, condition: 'GOOD', priceXaf: 2500, quantity: 1, status: 'DRAFT', publishedAt: null } });
    const { answer, victimWasTheWrite } = await forcedDeadlock(book.id, { sql: 'SELECT 1 FROM "Listing" WHERE "id" = $1 FOR UPDATE', params: [draft.id] }, () =>
      http().delete(`/v1/seller/listings/${draft.id}`).set('Cookie', me.cookie).then((res) => res),
    );
    expect(victimWasTheWrite, 'the deletion was the one cancelled').toBe(true);
    expect(answer.status).toBe(204);
    expect(await prisma.listing.findUnique({ where: { id: draft.id } })).toBeNull();
  });

  it('story 15-11: « Supprimer » takes its work\'s key before it locks the book', async () => {
    const me = await seller('ordered-delete');
    // A draft of a book the shop made: nothing but `remove` itself takes the key before the book goes.
    const book = await work('ordered-delete', { proposedByStoreId: me.store.id });
    const draft = await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: me.store.id, condition: 'GOOD', priceXaf: 2500, quantity: 1, status: 'DRAFT', publishedAt: null } });
    const { answer, bookRowFree } = await whileWorkKeyHeld(book.id, () =>
      http().delete(`/v1/seller/listings/${draft.id}`).set('Cookie', me.cookie).then((res) => res),
    );
    expect(bookRowFree, 'the book was not locked while the deletion waited for its key').toBe(true);
    expect(answer.status).toBe(204);
    expect(await prisma.book.findUnique({ where: { id: book.id } })).toBeNull();
  });

  it('price range needs three other shops', async () => {
    const me = await seller('indice');
    const book = await work('indice');
    const range = async (condition: BookCondition = 'GOOD', editionId = book.editionId) =>
      (await http().get(`/v1/seller/editions/${editionId}/price-range`).query({ condition }).set('Cookie', me.cookie).expect(200)).body.range;

    const a = await seller('indice-a');
    const b = await seller('indice-b');
    await listed(a, book, { priceXaf: 2000 });
    await listed(b, book, { priceXaf: 2800 });
    // Two shops, however many copies (one shop counts once), and the caller's own: no hint.
    await listed(b, book, { priceXaf: 9000 });
    await listed(me, book, { priceXaf: 100 });
    expect(await range()).toBeNull();

    const c = await seller('indice-c');
    const third = await listed(c, book, { priceXaf: 3500 });
    // b's 9 000 counts too: b is one of the three shops.
    expect(await range()).toEqual({ minXaf: 2000, maxXaf: 9000 });
    await http().patch(`/v1/seller/listings/${third}`).set('Cookie', c.cookie).send({ priceXaf: 3400 }).expect(200);
    expect(await range()).toEqual({ minXaf: 2000, maxXaf: 9000 });
    // Another condition, a withdrawn copy, a draft, a sold-out copy, a shop not approved: not counted.
    expect(await range('VERY_GOOD')).toBeNull();
    await http().post(`/v1/seller/listings/${third}/withdraw`).set('Cookie', c.cookie).expect(200);
    const d = await seller('indice-d');
    await listed(d, book, { publish: false });
    const e = await seller('indice-e');
    const soldOut = await listed(e, book);
    await prisma.listing.update({ where: { id: soldOut }, data: { quantity: 0 } });
    const f = await seller('indice-f');
    await listed(f, book);
    await prisma.store.update({ where: { id: f.store.id }, data: { status: 'REFUSED' } });
    expect(await range()).toBeNull();

    await http().get(`/v1/seller/editions/${book.editionId}/price-range`).set('Cookie', me.cookie).expect(400);
    await http().get(`/v1/seller/editions/${book.editionId}/price-range`).query({ condition: 'MINT' }).set('Cookie', me.cookie).expect(400);
    // A book another shop created is any seller's at once (story 04-08); an unknown edition is 404.
    const theirs = await created(a, 'indice-autre');
    expect((await http().get(`/v1/seller/editions/${theirs.editionId}/price-range`).query({ condition: 'GOOD' }).set('Cookie', me.cookie).expect(200)).body.range).toBeNull();
    expect((await http().get(`/v1/seller/editions/${randomUUID()}/price-range`).query({ condition: 'GOOD' }).set('Cookie', me.cookie).expect(404)).body.error.code).toBe(
      'EDITION_NOT_FOUND',
    );
  });

  it('routes answer 401 and 403', async () => {
    const owner = await seller('acces');
    const book = await work('acces');
    const id = await listed(owner, book);
    const pending = await seller('acces-attente', 'PENDING');
    const noShop = await account('acces-sans', 'SELLER');
    const reader = await account('acces-lecteur');
    const admin = await account('acces-admin', 'ADMIN');
    await prisma.user.update({ where: { id: admin.id }, data: { emailVerifiedAt: new Date() } });
    const reads = () => [http().get('/v1/seller/listings'), http().get(`/v1/seller/listings/${id}`)];
    const writes = () => [
      http().patch(`/v1/seller/listings/${id}`).send({ priceXaf: 3000 }),
      http().post(`/v1/seller/listings/${id}/withdraw`),
      http().post(`/v1/seller/listings/${id}/publish`),
      http().delete(`/v1/seller/listings/${id}`),
      http().get(`/v1/seller/editions/${book.editionId}/price-range`).query({ condition: 'GOOD' }),
    ];
    const calls = () => [...reads(), ...writes()];
    for (const who of [pending, noShop])
      for (const call of writes()) expect((await call.set('Cookie', who.cookie).expect(403)).body.error.code).toBe('SHOP_NOT_APPROVED');
    // Reads need a shop, not its approval (review P3-2): a pending shop reads its own copies, none here.
    for (const call of reads()) expect((await call.set('Cookie', noShop.cookie).expect(403)).body.error.code).toBe('SHOP_NOT_APPROVED');
    expect((await http().get('/v1/seller/listings').set('Cookie', pending.cookie).expect(200)).body.items).toEqual([]);
    expect((await http().get(`/v1/seller/listings/${id}`).set('Cookie', pending.cookie).expect(404)).body.error.code).toBe('LISTING_NOT_FOUND');
    for (const who of [reader, admin]) for (const call of calls()) expect((await call.set('Cookie', who.cookie).expect(403)).body.error.code).toBe('FORBIDDEN');
    for (const call of calls()) expect((await call.expect(401)).body.error.code).toBe('UNAUTHENTICATED');
    expect(await prisma.listing.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'PUBLISHED', priceXaf: 2500 });
  });

  it('the desk has no « Fiches livres » any more: its routes are 404, even for an admin (story 04-08)', async () => {
    const admin = await account('guichet-sans-fiches', 'ADMIN');
    await prisma.user.update({ where: { id: admin.id }, data: { emailVerifiedAt: new Date() } });
    const book = await work('guichet-sans-fiches');
    for (const call of [
      http().get('/v1/admin/book-references'),
      http().get(`/v1/admin/book-references/${book.editionId}`),
      http().post(`/v1/admin/book-references/${book.editionId}/approve`),
      http().post(`/v1/admin/book-references/${book.editionId}/refuse`).send({ reason: 'Fiche illisible.' }),
    ])
      expect((await call.set('Cookie', admin.cookie).expect(404)).body.error.code).toBe('NOT_FOUND');
  });

  it('a shop whose approval is taken away still reads its copies, writes none (review P3-2)', async () => {
    const me = await seller('revoquee');
    const book = await work('revoquee');
    const id = await listed(me, book);
    await prisma.store.update({ where: { id: me.store.id }, data: { status: 'CHANGES_REQUESTED' } });

    const list = await http().get('/v1/seller/listings').set('Cookie', me.cookie).expect(200);
    expect(list.body.items).toMatchObject([{ id, state: 'ONLINE', priceXaf: 2500 }]);
    expect((await http().get(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).expect(200)).body).toMatchObject({ id });
    for (const call of [
      http().patch(`/v1/seller/listings/${id}`).send({ priceXaf: 3000 }),
      http().post(`/v1/seller/listings/${id}/withdraw`),
      http().post(`/v1/seller/listings/${id}/publish`),
      http().delete(`/v1/seller/listings/${id}`),
    ])
      expect((await call.set('Cookie', me.cookie).expect(403)).body.error.code).toBe('SHOP_NOT_APPROVED');
    expect(await prisma.listing.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'PUBLISHED', priceXaf: 2500 });
  });

  describe('the book of a copy, edited (story 04-07, A3)', () => {
    /** Works the API wrote under a title these tests typed (its own slug, no prefix): removed after. */
    const typedTitles: string[] = [];
    afterAll(async () => {
      const books = await prisma.book.findMany({ where: { title: { in: typedTitles } }, select: { id: true } });
      await prisma.listing.deleteMany({ where: { bookId: { in: books.map((b) => b.id) } } });
      await prisma.book.deleteMany({ where: { id: { in: books.map((b) => b.id) } } });
    });

    /** A valid ISBN-13 no book holds (979, nine random digits, its check digit). */
    function freshIsbn(): string {
      const first12 = `979${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
      let sum = 0;
      for (let i = 0; i < 12; i++) sum += Number(first12[i]) * (i % 2 === 0 ? 1 : 3);
      return `${first12}${(10 - (sum % 10)) % 10}`;
    }

    /** A book the shop typed itself through the form: a work and an edition it created. */
    async function typedBook(me: { cookie: string; store: { id: string } }, title: string, author: string, extra: Record<string, unknown> = {}, publish = true) {
      typedTitles.push(title);
      const res = await http()
        .post('/v1/seller/listings')
        .set('Cookie', me.cookie)
        .send({ book: { title, author, ...extra }, condition: 'GOOD', priceXaf: 2500, publish, photoUploadIds: [(await upload(me.store.id)).id] })
        .expect(201);
      return prisma.listing.findUniqueOrThrow({ where: { id: res.body.id } });
    }

    it('editing the author moves the copy and deletes the empty work; a reader\'s shelf still holds it', async () => {
      const me = await seller('auteur');
      const title = `Livre ${uniqueWord()}`;
      const copy = await typedBook(me, title, 'Mongo Btei');
      const reader = await account('lectrice-auteur');
      await http().put(`/v1/shelf/${copy.id}`).set('Cookie', reader.cookie).expect(201);

      const res = await http().patch(`/v1/seller/listings/${copy.id}`).set('Cookie', me.cookie).send({ book: { title, author: 'Mongo Beti' } }).expect(200);
      expect(res.body).toMatchObject({ id: copy.id, state: 'ONLINE', book: { title, author: 'Mongo Beti' } });
      const after = await prisma.listing.findUniqueOrThrow({ where: { id: copy.id } });
      expect(after.bookId).not.toBe(copy.bookId);
      // The emptied work and edition the shop had made: gone, in the same transaction.
      expect(await prisma.book.findUnique({ where: { id: copy.bookId } })).toBeNull();
      expect(await prisma.bookEdition.findUnique({ where: { id: copy.editionId } })).toBeNull();
      // Readers see it at once, under the corrected author; the shelf keeps the copy.
      const page = (await http().get(`/v1/books/${res.body.book.slug}`).expect(200)).body;
      expect(page).toMatchObject({ author: 'Mongo Beti', offers: [expect.objectContaining({ listingId: copy.id })] });
      expect((await http().get('/v1/shelf').set('Cookie', reader.cookie).expect(200)).body.items).toMatchObject([{ listingId: copy.id }]);

      // Corrected again to a work that exists: it joins it, and the work it leaves goes too.
      const existing = await work('auteur-existant');
      const moved = await http().patch(`/v1/seller/listings/${copy.id}`).set('Cookie', me.cookie).send({ book: { title: existing.title, author: existing.author } }).expect(200);
      expect(moved.body).toMatchObject({ edition: { id: existing.editionId }, book: { slug: existing.slug } });
      expect(await prisma.book.findUnique({ where: { id: after.bookId } })).toBeNull();
    });

    it('an edit never deletes a book another copy or the catalogue still holds', async () => {
      const me = await seller('partage');
      const other = await seller('partage-autre');
      const title = `Livre ${uniqueWord()}`;
      const mine = await typedBook(me, title, 'Auteur Partagé');
      const theirs = await typedBook(other, title, 'Auteur Partagé');
      expect(theirs.editionId).toBe(mine.editionId);
      await http().patch(`/v1/seller/listings/${mine.id}`).set('Cookie', me.cookie).send({ book: { title: `${title} bis`, author: 'Auteur Partagé' } }).expect(200);
      typedTitles.push(`${title} bis`);
      // The other shop's copy keeps its book and edition.
      expect(await prisma.bookEdition.findUnique({ where: { id: mine.editionId } })).not.toBeNull();
      expect(await prisma.listing.findUniqueOrThrow({ where: { id: theirs.id } })).toMatchObject({ bookId: theirs.bookId, editionId: theirs.editionId });

      // A catalogue book (no creating shop) left with no copy stays.
      const catalogue = await work('partage-catalogue');
      const id = await listed(me, catalogue);
      await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ book: { title: `${title} ter`, author: 'Auteur Partagé' } }).expect(200);
      typedTitles.push(`${title} ter`);
      expect(await prisma.bookEdition.findUnique({ where: { id: catalogue.editionId } })).not.toBeNull();
      expect(await prisma.book.findUnique({ where: { id: catalogue.id } })).not.toBeNull();
    });

    it('an edit fills blanks only, and never another shop\'s copy (404)', async () => {
      const me = await seller('blancs-edit');
      const intruder = await seller('blancs-intrus');
      const book = await work('blancs-edit');
      await prisma.book.update({ where: { id: book.id }, data: { rayon: null } });
      const id = await listed(me, book);
      await http().patch(`/v1/seller/listings/${id}`).set('Cookie', intruder.cookie).send({ book: { title: 'Autre', author: 'Autre' } }).expect(404);
      // Another language (story 15-13): the copy moves to an English printing; the catalogue's keeps its own, and its rayon stays empty.
      typedTitles.push(book.title);
      await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ ...tapped(book), book: { title: book.title, author: book.author, language: 'en', rayon: 'JEUNESSE' } }).expect(200);
      expect(await prisma.book.findUniqueOrThrow({ where: { id: book.id } })).toMatchObject({ language: 'fr', rayon: null });
      const english = await prisma.listing.findUniqueOrThrow({ where: { id }, include: { book: true } });
      expect(english.bookId).not.toBe(book.id);
      expect(english.book).toMatchObject({ language: 'en', title: book.title, author: book.author });
      // Back to French: the catalogue's printing again.
      await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ book: { title: book.title, author: book.author, language: 'fr' } }).expect(200);
      expect(await prisma.listing.findUniqueOrThrow({ where: { id } })).toMatchObject({ bookId: book.id });
      // The ISBN of the catalogue's edition names its language: another one asked is said (409 BOOK_SHARED), nothing written (review P2-3).
      const known = freshIsbn();
      await prisma.bookEdition.update({ where: { id: book.editionId }, data: { isbn: known } });
      const shared = await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ book: { title: book.title, author: book.author, isbn: known, language: 'en', rayon: 'JEUNESSE' } }).expect(409);
      expect(shared.body.error).toMatchObject({ code: 'BOOK_SHARED', details: [{ field: 'book.language' }] });
      expect(await prisma.book.findUniqueOrThrow({ where: { id: book.id } })).toMatchObject({ language: 'fr', rayon: null });
      await prisma.bookEdition.update({ where: { id: book.editionId }, data: { isbn: null } });
      // Its blank rayon is filled.
      await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ ...tapped(book), book: { title: book.title, author: book.author, language: 'fr', rayon: 'JEUNESSE' } }).expect(200);
      expect(await prisma.book.findUniqueOrThrow({ where: { id: book.id } })).toMatchObject({ language: 'fr', rayon: 'JEUNESSE' });
      // The edit view reads them back.
      expect((await http().get(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).expect(200)).body).toMatchObject({ book: { language: 'fr', rayon: 'JEUNESSE' }, edition: { pages: null } });
      // A known ISBN of another book: 409, the copy unchanged.
      const isbn = freshIsbn();
      const isbnBook = await work('blancs-isbn', { isbn });
      const conflict = await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ book: { title: book.title, author: book.author, isbn } }).expect(409);
      expect(conflict.body.error).toMatchObject({ code: 'ISBN_OTHER_BOOK', details: { edition: { id: isbnBook.editionId, title: isbnBook.title } } });
      expect(await prisma.listing.findUniqueOrThrow({ where: { id } })).toMatchObject({ editionId: book.editionId });
    });

    it('correcting the author of a copy that has an ISBN moves it, the ISBN carried; an ISBN another copy shares stays 409 (review P1-1)', async () => {
      const me = await seller('isbn-corrige');
      const title = `Livre ${uniqueWord()}`;
      const isbn = freshIsbn();
      const copy = await typedBook(me, title, 'Mongo Btei', { isbn, publisher: 'Clé' });
      const res = await http().patch(`/v1/seller/listings/${copy.id}`).set('Cookie', me.cookie).send({ book: { title, author: 'Mongo Beti', isbn, publisher: 'Clé' }, fromEditionId: copy.editionId }).expect(200);
      expect(res.body).toMatchObject({ book: { title, author: 'Mongo Beti' }, edition: { isbn, publisher: 'Clé' } });
      const after = await prisma.listing.findUniqueOrThrow({ where: { id: copy.id } });
      expect(after.editionId).not.toBe(copy.editionId);
      expect(await prisma.bookEdition.findUniqueOrThrow({ where: { id: after.editionId } })).toMatchObject({ isbn });
      expect(await prisma.bookEdition.findUnique({ where: { id: copy.editionId } })).toBeNull();
      expect(await prisma.book.findUnique({ where: { id: copy.bookId } })).toBeNull();

      // Another shop's copy on that edition: the ISBN is that book's, 409 and nothing written.
      const other = await seller('isbn-corrige-autre');
      await http()
        .post('/v1/seller/listings')
        .set('Cookie', other.cookie)
        .send({ book: { title, author: 'Mongo Beti', isbn }, condition: 'GOOD', priceXaf: 2500, publish: true, photoUploadIds: [(await upload(other.store.id)).id] })
        .expect(201);
      const conflict = await http().patch(`/v1/seller/listings/${copy.id}`).set('Cookie', me.cookie).send({ book: { title, author: 'Mongo Betti', isbn } }).expect(409);
      expect(conflict.body.error.code).toBe('ISBN_OTHER_BOOK');
      expect(await prisma.listing.findUniqueOrThrow({ where: { id: copy.id } })).toMatchObject({ editionId: after.editionId });
    });

    it('a work the copy holds alone takes the language and rayon typed; a shared one says so (review P2-3)', async () => {
      const me = await seller('langue-seul');
      const title = `Livre ${uniqueWord()}`;
      const copy = await typedBook(me, title, 'Auteur Seul', { language: 'fr', rayon: 'ROMANS' });
      await http().patch(`/v1/seller/listings/${copy.id}`).set('Cookie', me.cookie).send({ book: { title, author: 'Auteur Seul', language: 'en', rayon: 'JEUNESSE' }, fromEditionId: copy.editionId }).expect(200);
      expect(await prisma.book.findUniqueOrThrow({ where: { id: copy.bookId } })).toMatchObject({ language: 'en', rayon: 'JEUNESSE' });

      const other = await seller('langue-autre');
      const theirs = await typedBook(other, title, 'Auteur Seul');
      expect(theirs.bookId).toBe(copy.bookId);
      // Shared: the copy moves to a French printing (story 15-13); the other shop's copy and the English printing stay.
      await http().patch(`/v1/seller/listings/${copy.id}`).set('Cookie', me.cookie).send({ book: { title, author: 'Auteur Seul', language: 'fr', rayon: 'JEUNESSE' } }).expect(200);
      expect(await prisma.book.findUniqueOrThrow({ where: { id: copy.bookId } })).toMatchObject({ language: 'en', rayon: 'JEUNESSE' });
      expect(await prisma.listing.findUniqueOrThrow({ where: { id: theirs.id } })).toMatchObject({ bookId: copy.bookId, editionId: theirs.editionId });
      const mine = await prisma.listing.findUniqueOrThrow({ where: { id: copy.id }, include: { book: true } });
      expect(mine.bookId).not.toBe(copy.bookId);
      expect(mine.book).toMatchObject({ language: 'fr' });
    });

    it('deleting a draft deletes the work and edition the shop made for it alone (review P2-4)', async () => {
      const me = await seller('brouillon-orphelin');
      const title = `Livre ${uniqueWord()}`;
      const draft = await typedBook(me, title, 'Auteur Brouillon', {}, false);
      await http().delete(`/v1/seller/listings/${draft.id}`).set('Cookie', me.cookie).expect(204);
      expect(await prisma.bookEdition.findUnique({ where: { id: draft.editionId } })).toBeNull();
      expect(await prisma.book.findUnique({ where: { id: draft.bookId } })).toBeNull();

      // A catalogue book, or one another copy holds, stays.
      const catalogue = await work('brouillon-catalogue');
      const id = await listed(me, catalogue, { publish: false });
      await http().delete(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).expect(204);
      expect(await prisma.bookEdition.findUnique({ where: { id: catalogue.editionId } })).not.toBeNull();
      const kept = await typedBook(me, `${title} bis`, 'Auteur Brouillon');
      const second = await typedBook(me, `${title} bis`, 'Auteur Brouillon', {}, false);
      await http().delete(`/v1/seller/listings/${second.id}`).set('Cookie', me.cookie).expect(204);
      expect(await prisma.bookEdition.findUnique({ where: { id: kept.editionId } })).not.toBeNull();
    });

    it('shops adding new editions of one work at the same instant all succeed, never a 500 (review P2-1)', async () => {
      const book = await work('editions-simultanees');
      const shops = await Promise.all(['simul-a', 'simul-b', 'simul-c', 'simul-d'].map((label) => seller(label)));
      for (let round = 0; round < 3; round++) {
        const bodies = await Promise.all(
          shops.map(async (shop, n) => ({
            shop,
            body: { book: { title: book.title, author: book.author, publisher: `Maison ${round}-${n}`, isbn: freshIsbn() }, condition: 'GOOD', priceXaf: 2500, publish: true, photoUploadIds: [(await upload(shop.store.id)).id] },
          })),
        );
        const answers = await Promise.all(bodies.map(({ shop, body }) => http().post('/v1/seller/listings').set('Cookie', shop.cookie).send(body)));
        expect(answers.map((answer) => answer.status)).toEqual([201, 201, 201, 201]);
      }
      expect(await prisma.listing.count({ where: { bookId: book.id } })).toBe(12);
    });

    it('a shop moving its copy off a book while another shop joins that book at the same instant: never a 500 (review 04-08, P3-3)', async () => {
      const mover = await seller('quitte');
      const joiners = await Promise.all(['rejoint-a', 'rejoint-b', 'rejoint-c'].map((label) => seller(label)));
      for (let round = 0; round < 6; round++) {
        const title = `Livre ${uniqueWord()}`;
        typedTitles.push(title, `${title} bis`);
        const copy = await typedBook(mover, title, 'Auteur Croisé');
        const [moved, ...joined] = await Promise.all([
          http().patch(`/v1/seller/listings/${copy.id}`).set('Cookie', mover.cookie).send({ book: { title: `${title} bis`, author: 'Auteur Croisé' } }),
          ...joiners.map((joiner) =>
            http()
              .post('/v1/seller/listings')
              .set('Cookie', joiner.cookie)
              .send({ book: { title, author: 'Auteur Croisé' }, fromEditionId: copy.editionId, condition: 'GOOD', priceXaf: 2500, publish: false, photoUploadIds: [] }),
          ),
        ]);
        expect(moved.status).toBe(200);
        for (const answer of joined) {
          // Either it joined in time (the book then stays), joined a book made anew, or was told the book just changed.
          expect([201, 409]).toContain(answer.status);
          if (answer.status === 409) expect(answer.body.error.code).toBe('REFERENCE_DECIDED');
          else {
            const theirs = await prisma.listing.findUniqueOrThrow({ where: { id: answer.body.id } });
            expect(await prisma.bookEdition.findUnique({ where: { id: theirs.editionId } })).not.toBeNull();
            expect(await prisma.book.findUnique({ where: { id: theirs.bookId } })).not.toBeNull();
          }
        }
      }
    });

    it('a known ISBN of a book another shop created is 409 naming it; its own title and author join it and fill its blanks (story 04-08)', async () => {
      const me = await seller('isbn-attente');
      const owner = await seller('isbn-attente-autre');
      const pending = await created(owner, 'isbn-attente');
      const isbn = freshIsbn();
      await prisma.bookEdition.update({ where: { id: pending.editionId }, data: { isbn } });
      const res = await http()
        .post('/v1/seller/listings')
        .set('Cookie', me.cookie)
        .send({ book: { title: 'Un autre titre', author: 'Un autre auteur', isbn }, condition: 'GOOD', priceXaf: 2500, publish: false, photoUploadIds: [] })
        .expect(409);
      expect(res.body.error.code).toBe('ISBN_OTHER_BOOK');
      // Every reference is every seller's (story 04-08): the book is named, « C'est ce livre » fills the form with it.
      expect(res.body.error.details).toMatchObject({ edition: { id: pending.editionId, title: pending.title } });

      // Its own title and author join it, and fill only what is empty there (story 04-07's rule for every book).
      await prisma.bookEdition.update({ where: { id: pending.editionId }, data: { publisher: null, pages: null } });
      await http()
        .post('/v1/seller/listings')
        .set('Cookie', me.cookie)
        .send({ book: { title: pending.title, author: pending.author, isbn, publisher: 'Clé', pages: 180 }, condition: 'GOOD', priceXaf: 2500, publish: false, photoUploadIds: [] })
        .expect(201);
      expect(await prisma.bookEdition.findUniqueOrThrow({ where: { id: pending.editionId } })).toMatchObject({ publisher: 'Clé', pages: 180 });
    });

    describe('a copy’s language corrected, and the printing it leaves (story 15-13)', () => {
      type Seller = Awaited<ReturnType<typeof seller>>;
      const titled = () => {
        const title = `Livre ${uniqueWord()}`;
        typedTitles.push(title);
        return title;
      };
      const change = (me: Seller, id: string, book: Record<string, unknown>, status = 200) =>
        http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ book }).expect(status);
      const bookOf = async (listingId: string) => (await prisma.listing.findUniqueOrThrow({ where: { id: listingId }, include: { book: true } })).book;
      const page = async (slug: string, lang: 'fr' | 'en' = 'fr') => (await http().get(`/v1/books/${slug}`).set('Accept-Language', lang).expect(200)).body;
      const languagesOn = async (slug: string) =>
        Object.fromEntries((await page(slug)).offers.map((o: { listingId: string; language: string | null }) => [o.listingId, o.language]));
      /** An English printing two shops share, the first copy `me`'s, each with `extra` typed. */
      async function sharedEnglish(me: Seller, other: Seller, extra: Record<string, unknown> = {}) {
        const title = titled();
        const mine = await typedBook(me, title, 'Cal Newport', { language: 'en', rayon: 'ESSAIS', ...extra });
        const theirs = await typedBook(other, title, 'Cal Newport', { language: 'en', ...extra });
        expect(theirs.editionId).toBe(mine.editionId);
        return { title, mine, theirs };
      }

      it('criterion 3: the language of a copy on a shared printing: only that copy moves; with the ISBN it is 409, as another rayon', async () => {
        const [me, other] = await Promise.all([seller('langue-corrige'), seller('langue-voisin')]);
        const { title, mine, theirs } = await sharedEnglish(me, other);
        const english = await bookOf(mine.id);
        await change(me, mine.id, { title, author: 'Cal Newport', language: 'fr', rayon: 'ESSAIS' });
        const french = await bookOf(mine.id);
        expect(french.id).not.toBe(english.id);
        expect(french).toMatchObject({ language: 'fr', title, author: 'Cal Newport' });
        expect(await languagesOn(english.slug)).toEqual({ [mine.id]: 'fr', [theirs.id]: 'en' });
        expect(await bookOf(theirs.id)).toMatchObject({ id: english.id, language: 'en', slug: english.slug });
        // The copy keeps its id, price and photo.
        expect(await prisma.listing.findUniqueOrThrow({ where: { id: mine.id }, include: { photos: true } })).toMatchObject({ priceXaf: 2500, status: 'PUBLISHED', photos: [expect.anything()] });

        // The same change with the ISBN of the English printing: 409 on the language, nothing written.
        const isbn = freshIsbn();
        const withIsbn = await sharedEnglish(me, other, { isbn });
        const before = await bookOf(withIsbn.mine.id);
        const refused = await change(me, withIsbn.mine.id, { title: withIsbn.title, author: 'Cal Newport', isbn, language: 'fr', rayon: 'ESSAIS' }, 409);
        expect(refused.body.error).toMatchObject({ code: 'BOOK_SHARED', details: [{ field: 'book.language', rules: ['shared'] }] });
        expect(await bookOf(withIsbn.mine.id)).toMatchObject({ id: before.id, language: 'en' });
        expect(await prisma.book.count({ where: { title: withIsbn.title } })).toBe(1);

        // Another rayon on a shared printing: 409 on the rayon.
        const rayon = await change(me, withIsbn.mine.id, { title: withIsbn.title, author: 'Cal Newport', isbn, language: 'en', rayon: 'JEUNESSE' }, 409);
        expect(rayon.body.error).toMatchObject({ code: 'BOOK_SHARED', details: [{ field: 'book.rayon' }] });
      });

      it('criterion 5: price, publisher, year or language left out: the copy stays on its printing', async () => {
        const me = await seller('reste');
        const title = titled();
        const english = await createWork(prisma, { slug: `${PREFIX}reste-en-${randomUUID()}`, title, author: 'Cal Newport', language: 'en' });
        const copy = await typedBook(me, title, 'Cal Newport', { language: 'fr' });
        expect(copy.bookId).not.toBe(english.id);
        await http().patch(`/v1/seller/listings/${copy.id}`).set('Cookie', me.cookie).send({ priceXaf: 4000, book: { title, author: 'Cal Newport', language: 'fr', publisher: 'Clé', publishedYear: 2019 } }).expect(200);
        expect(await prisma.listing.findUniqueOrThrow({ where: { id: copy.id } })).toMatchObject({ bookId: copy.bookId, priceXaf: 4000 });
        // No language typed: still its own printing, which keeps French.
        await change(me, copy.id, { title, author: 'Newport, Cal', publisher: 'Clé' });
        expect(await bookOf(copy.id)).toMatchObject({ id: copy.bookId, language: 'fr' });
      });

      it('a copy of no known language edited to French moves to the French printing; title and language changed together follow the table', async () => {
        const me = await seller('vers-fr');
        const title = titled();
        const french = await createWork(prisma, { slug: `${PREFIX}vers-fr-${randomUUID()}`, title, author: 'Cal Newport', language: 'fr' });
        const blank = await createWork(prisma, { slug: `${PREFIX}vers-blanc-${randomUUID()}`, title, author: 'Cal Newport', language: null });
        const id = await listed(me, blank);
        await change(me, id, { title, author: 'Cal Newport', language: 'fr' });
        expect(await bookOf(id)).toMatchObject({ id: french.id });
        const next = titled();
        const target = await createWork(prisma, { slug: `${PREFIX}vers-en-${randomUUID()}`, title: next, author: 'Cal Newport', language: 'en' });
        await createWork(prisma, { slug: `${PREFIX}vers-en-fr-${randomUUID()}`, title: next, author: 'Cal Newport', language: 'fr' });
        await change(me, id, { title: next, author: 'Cal Newport', language: 'en' });
        expect(await bookOf(id)).toMatchObject({ id: target.id });
      });

      it('a printing of no known language: French typed, no French printing: it becomes French for all, the copy staying on its own', async () => {
        const [me, other] = await Promise.all([seller('devient-fr'), seller('devient-fr-2')]);
        const title = titled();
        await createWork(prisma, { slug: `${PREFIX}devient-vieux-${randomUUID()}`, title, author: 'Cal Newport', language: null, createdAt: new Date('2020-01-01') });
        const own = await createWork(prisma, { slug: `${PREFIX}devient-${randomUUID()}`, title, author: 'Cal Newport', language: null });
        const mine = await listed(me, own);
        const theirs = await listed(other, own);
        await change(me, mine, { title, author: 'Cal Newport', language: 'fr' });
        expect(await bookOf(mine)).toMatchObject({ id: own.id, language: 'fr' });
        expect(await bookOf(theirs)).toMatchObject({ id: own.id, language: 'fr' });
      });

      it('a shop alone on the printing it typed: the printing changes language, and the spelling typed, and keeps its address', async () => {
        const me = await seller('seul-tirage');
        const title = titled();
        const copy = await typedBook(me, title, 'Newport Cal', { language: 'en' });
        const before = await bookOf(copy.id);
        await change(me, copy.id, { title, author: 'Cal Newport', language: 'fr' });
        expect(await bookOf(copy.id)).toMatchObject({ id: before.id, slug: before.slug, language: 'fr', author: 'Cal Newport' });
        // Shared, another spelling is not written over the other shop's book.
        const other = await seller('seul-voisin');
        await typedBook(other, title, 'Cal Newport', { language: 'fr' });
        await change(me, copy.id, { title, author: 'Newport, Cal', language: 'fr' });
        expect(await bookOf(copy.id)).toMatchObject({ id: before.id, author: 'Cal Newport' });
        // Alone, with an ISBN: the same correction keeps the printing and carries the ISBN.
        const isbn = freshIsbn();
        const lone = titled();
        const withIsbn = await typedBook(me, lone, 'Newport Cal', { isbn, language: 'en' });
        const printed = await bookOf(withIsbn.id);
        await change(me, withIsbn.id, { title: lone, author: 'Cal Newport', isbn, language: 'en' });
        expect(await bookOf(withIsbn.id)).toMatchObject({ id: printed.id, author: 'Cal Newport', slug: printed.slug });
        expect(await prisma.bookEdition.findUniqueOrThrow({ where: { isbn } })).toMatchObject({ bookId: printed.id });
      });

      it('a copy held in a checkout does not change printing', async () => {
        const [me, other] = await Promise.all([seller('tenu'), seller('tenu-2')]);
        const { title, mine } = await sharedEnglish(me, other);
        const before = await bookOf(mine.id);
        await prisma.listing.update({ where: { id: mine.id }, data: { reservedQuantity: 1 } });
        const refused = await change(me, mine.id, { title, author: 'Cal Newport', language: 'fr' }, 409);
        expect(refused.body.error.code).toBe('LISTING_RESERVED');
        expect(await bookOf(mine.id)).toMatchObject({ id: before.id });
        expect(await prisma.book.count({ where: { title } })).toBe(1);
        await prisma.listing.update({ where: { id: mine.id }, data: { reservedQuantity: 0 } });
      });

      it('criterion 4: the only French copy moved away: its address answers the whole book, stays the French one; its request stays linked', async () => {
        const [me, other] = await Promise.all([seller('vide'), seller('vide-2')]);
        const title = titled();
        const english = await typedBook(other, title, 'Cal Newport', { language: 'en' });
        const copy = await typedBook(me, title, 'Cal Newport', { language: 'fr' });
        const french = await bookOf(copy.id);
        const reader = await account('vide-lecteur');
        const request = await prisma.bookRequest.create({
          data: { userId: reader.id, title, city: 'YAOUNDE', bookId: french.id, expiresAt: new Date(Date.now() + 86_400_000) },
        });
        await change(me, copy.id, { title, author: 'Cal Newport', language: 'en' });
        expect(await bookOf(copy.id)).toMatchObject({ id: english.bookId });
        const emptied = await page(french.slug);
        expect(emptied.addresses.fr).toBe(french.slug);
        expect(emptied.offers.map((o: { listingId: string }) => o.listingId).sort()).toEqual([english.id, copy.id].sort());
        expect((await page(french.slug, 'en')).addresses.fr).toBe(french.slug);
        // Only its emptied edition is gone; the printing and its request link stay.
        expect(await prisma.bookEdition.count({ where: { bookId: french.id } })).toBe(0);
        expect(await prisma.bookRequest.findUniqueOrThrow({ where: { id: request.id } })).toMatchObject({ bookId: french.id });
        // A French copy listed again joins it.
        const again = await typedBook(me, title, 'Cal Newport', { language: 'fr' });
        expect(again.bookId).toBe(french.id);
      });

      it('criterion 4: deleted: kept while the work has a copy; the last copy of the whole work gone, every printing a shop made goes', async () => {
        const [me, other] = await Promise.all([seller('dernier'), seller('dernier-2')]);
        const title = titled();
        const english = await typedBook(other, title, 'Cal Newport', { language: 'en' }, false);
        const french = await typedBook(me, title, 'Cal Newport', { language: 'fr' }, false);
        await http().delete(`/v1/seller/listings/${french.id}`).set('Cookie', me.cookie).expect(204);
        expect(await prisma.book.findUnique({ where: { id: french.bookId } })).not.toBeNull();
        expect(await prisma.bookEdition.findUnique({ where: { id: french.editionId } })).toBeNull();
        await http().delete(`/v1/seller/listings/${english.id}`).set('Cookie', other.cookie).expect(204);
        expect(await prisma.book.count({ where: { id: { in: [french.bookId, english.bookId] } } })).toBe(0);
      });

      it('criterion 4: the last copy of the work moved to another title: the printings a shop made go; a catalogue printing keeps them all', async () => {
        const me = await seller('parti');
        const title = titled();
        const copy = await typedBook(me, title, 'Cal Newport', { language: 'fr' });
        const french = await bookOf(copy.id);
        await change(me, copy.id, { title, author: 'Cal Newport', language: 'en' });
        // Alone on the printing it typed: the printing itself changed language, nothing to keep.
        expect(await bookOf(copy.id)).toMatchObject({ id: french.id, language: 'en' });
        const shop = await seller('parti-2');
        const second = await typedBook(shop, title, 'Cal Newport', { language: 'fr' });
        await change(shop, second.id, { title: titled(), author: 'Cal Newport', language: 'fr' });
        expect(await prisma.book.findUnique({ where: { id: second.bookId } }), 'kept: the English copy is left').not.toBeNull();
        await change(me, copy.id, { title: titled(), author: 'Cal Newport', language: 'en' });
        expect(await prisma.book.count({ where: { title } })).toBe(0);

        const withCatalogue = titled();
        const catalogue = await createWork(prisma, { slug: `${PREFIX}parti-cat-${randomUUID()}`, title: withCatalogue, author: 'Cal Newport', language: 'en' });
        const typed = await typedBook(me, withCatalogue, 'Cal Newport', { language: 'fr' });
        await change(me, typed.id, { title: titled(), author: 'Cal Newport', language: 'fr' });
        expect(await prisma.book.findMany({ where: { title: withCatalogue }, select: { id: true } })).toHaveLength(2);
        expect(await prisma.bookEdition.findUnique({ where: { id: catalogue.editionId } })).not.toBeNull();
      });
    });

    it('the price hint counts every edition of the work', async () => {
      const me = await seller('indice-oeuvre');
      const book = await work('indice-oeuvre');
      const second = await prisma.bookEdition.create({ data: { bookId: book.id, publisher: 'Clé' } });
      const secondWork = { ...book, editionId: second.id };
      for (const [label, edition, price] of [['oeuvre-a', book, 2000], ['oeuvre-b', secondWork, 2600], ['oeuvre-c', secondWork, 3100]] as const) {
        const shop = await seller(label);
        await http()
          .post('/v1/seller/listings')
          .set('Cookie', shop.cookie)
          .send({ ...tapped(edition), ...(edition === secondWork && { book: { title: book.title, author: book.author, publisher: 'Clé' } }), condition: 'GOOD', priceXaf: price, publish: true, photoUploadIds: [(await upload(shop.store.id)).id] })
          .expect(201);
      }
      expect(await prisma.listing.count({ where: { editionId: second.id } })).toBe(2);
      // Asked from either edition: the three shops, across both editions.
      for (const editionId of [book.editionId, second.id])
        expect((await http().get(`/v1/seller/editions/${editionId}/price-range`).query({ condition: 'GOOD' }).set('Cookie', me.cookie).expect(200)).body.range).toEqual({ minXaf: 2000, maxXaf: 3100 });
    });
  });
});
