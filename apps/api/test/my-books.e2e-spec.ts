import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { HomeService } from '../src/catalog/home.service.js';
import { MailSender } from '../src/common/mail/mail-sender.js';
import type { Prisma } from '../src/generated/prisma/client.js';
import type { BookCondition, Role as UserRole, StoreStatus } from '../src/generated/prisma/enums.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createWork } from './fixtures/works.js';
import { FakeMailSender } from './identity/account-email-helpers.js';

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
const uniqueWord = () => `Q${randomUUID().replace(/-/g, '')}`;

describe('« Mes livres »: /v1/seller/listings (story 04-06)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  /** The desk's decisions email the shops (04-05): played in memory. */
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
    const editions = await prisma.bookEdition.findMany({ where: { bookId: { in: bookIds } }, select: { id: true } });
    await prisma.auditEntry.deleteMany({ where: { subjectId: { in: editions.map((e) => e.id) } } });
    await prisma.listing.deleteMany({ where: { OR: [{ storeId: { in: storeIds } }, { bookId: { in: bookIds } }] } });
    await prisma.photoUpload.deleteMany({ where: { storeId: { in: storeIds } } });
    await prisma.bookEdition.deleteMany({ where: { bookId: { in: bookIds } } });
    await prisma.book.deleteMany({ where: { id: { in: bookIds } } });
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
    const res = await http().post('/v1/auth/register').send({ name: label, email, password: PASS }).expect(201);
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

  /** A copy written through the API (`POST /v1/seller/listings`): published used copies get a photo. */
  async function listed(me: { cookie: string; store: { id: string } }, editionId: string, extra: Record<string, unknown> = {}) {
    const body = { editionId, condition: 'GOOD', priceXaf: 2500, quantity: 1, publish: true, ...extra };
    if (body.publish && body.condition !== 'NEW' && !('photoUploadIds' in body)) Object.assign(body, { photoUploadIds: [(await upload(me.store.id)).id] });
    const res = await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(body).expect(201);
    return res.body.id as string;
  }

  const search = async (word: string) => (await http().get('/v1/search').query({ q: word }).expect(200)).body.items as Array<{ listingId: string; priceXaf: number }>;

  /** An admin of the guichet (04-05), email verified as its routes want. */
  async function deskAdmin(label: string) {
    const admin = await account(label, 'ADMIN');
    await prisma.user.update({ where: { id: admin.id }, data: { emailVerifiedAt: new Date() } });
    return admin;
  }

  /** A new book the shop proposed (04-04): its edition and its work waiting for the desk. */
  async function proposed(me: { store: { id: string } }, label: string) {
    const book = await work(label, { status: 'PENDING_REVIEW', proposedByStoreId: me.store.id, submittedAt: new Date() });
    await prisma.book.update({ where: { id: book.id }, data: { status: 'PENDING_REVIEW' } });
    return book;
  }

  const desk = (path: string) => `/v1/admin/book-references${path}`;
  const refuse = (editionId: string, cookie: string) => http().post(desk(`/${editionId}/refuse`)).set('Cookie', cookie).send({ reason: 'Fiche illisible, à refaire.' });
  const merge = (editionId: string, cookie: string, body: Record<string, unknown>) => http().post(desk(`/${editionId}/merge`)).set('Cookie', cookie).send(body);

  /** Resolves once `count` sessions of the test database wait on a row lock, or `done()` is true (the interleavings below). */
  async function waitingOnLocks(count: number, done: () => boolean = () => false) {
    await vi.waitFor(
      async () => {
        if (done()) return;
        const [row] = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`;
        expect(row!.n).toBeGreaterThanOrEqual(count);
      },
      { timeout: 10_000, interval: 50 },
    );
  }

  /** A transaction of the test that runs `hold` (taking its locks) and stays open until `release`: what the desk or the seller does meanwhile waits on it. */
  function holdOpen(hold: (tx: Prisma.TransactionClient) => Promise<unknown>) {
    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    let held!: (tx: Prisma.TransactionClient) => void;
    const ready = new Promise<Prisma.TransactionClient>((resolve) => (held = resolve));
    const done = prisma.$transaction(
      async (tx) => {
        await hold(tx);
        held(tx);
        await released;
      },
      { timeout: 30_000 },
    );
    return { ready, release, done };
  }

  /** A request started now, and whether it answered yet. */
  function started(test: request.Test) {
    const call = { settled: false, response: Promise.resolve(test).finally(() => (call.settled = true)) };
    return call;
  }

  it('lists the shop\'s listings with their status', async () => {
    const me = await seller('liste');
    const other = await seller('liste-autre');
    const online = await work('en-ligne');
    const pending = await work('attente', { status: 'PENDING_REVIEW', proposedByStoreId: me.store.id, submittedAt: new Date() });
    await prisma.book.update({ where: { id: pending.id }, data: { status: 'PENDING_REVIEW' } });
    const refused = await work('refusee', { status: 'PENDING_REVIEW', proposedByStoreId: me.store.id, submittedAt: new Date() });

    const draftId = await listed(me, online.editionId, { publish: false });
    const waitingId = await listed(me, pending.editionId);
    const onlineId = await listed(me, online.editionId, { priceXaf: 3000 });
    const soldOutId = await listed(me, online.editionId, { condition: 'NEW' });
    await prisma.listing.update({ where: { id: soldOutId }, data: { quantity: 0 } });
    const withdrawnId = await listed(me, online.editionId, { condition: 'NEW' });
    await http().post(`/v1/seller/listings/${withdrawnId}/withdraw`).set('Cookie', me.cookie).expect(200);
    const refusedId = await listed(me, refused.editionId);
    // The desk refuses the reference (04-05): its published copy back to draft, the reason kept.
    await prisma.$transaction([
      prisma.bookEdition.update({ where: { id: refused.editionId }, data: { status: 'REFUSED', reviewNote: 'Couverture illisible', reviewedAt: new Date() } }),
      prisma.book.update({ where: { id: refused.id }, data: { status: 'REFUSED' } }),
      prisma.listing.update({ where: { id: refusedId }, data: { status: 'DRAFT' } }),
    ]);
    await listed(other, online.editionId);

    const res = await http().get('/v1/seller/listings').set('Cookie', me.cookie).expect(200);
    const items = res.body.items as Array<Record<string, unknown>>;
    expect(items.map((i) => [i.id, i.state])).toEqual([
      [refusedId, 'REFUSED'],
      [withdrawnId, 'WITHDRAWN'],
      [soldOutId, 'SOLD_OUT'],
      [onlineId, 'ONLINE'],
      [waitingId, 'WAITING_REVIEW'],
      [draftId, 'DRAFT'],
    ]);
    // Published once, but of a refused reference no reader ever saw: deletable (D1, 05/12).
    expect(items[0]).toMatchObject({ status: 'DRAFT', refusalReason: 'Couverture illisible', deletable: true });
    expect(items.find((i) => i.id === draftId)).toMatchObject({ status: 'DRAFT', deletable: true, publishedAt: null, refusalReason: null });
    expect(items.find((i) => i.id === onlineId)).toMatchObject({
      priceXaf: 3000,
      quantity: 1,
      condition: 'GOOD',
      book: { slug: online.slug, title: online.title, author: 'Auteur Témoin' },
      edition: { id: online.editionId, publisher: null, format: null, publishedYear: null, isbn: null, status: 'APPROVED' },
      photos: [{ id: expect.any(String), url: expect.stringContaining('res.cloudinary.com') }],
    });
    // One copy for its edit view; never another shop's.
    expect((await http().get(`/v1/seller/listings/${onlineId}`).set('Cookie', me.cookie).expect(200)).body).toEqual(items.find((i) => i.id === onlineId));
  });

  it('another shop\'s listing is 404', async () => {
    const owner = await seller('proprio');
    const intruder = await seller('intrus');
    const book = await work('intrus');
    const published = await listed(owner, book.editionId);
    const draft = await listed(owner, book.editionId, { publish: false });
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
    const id = await listed(me, book.editionId);
    expect(await search(book.word)).toMatchObject([{ listingId: id, priceXaf: 2500 }]);

    const res = await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ priceXaf: 3000 }).expect(200);
    expect(res.body).toMatchObject({ id, state: 'ONLINE', priceXaf: 3000, quantity: 1 });
    expect(await search(book.word)).toMatchObject([{ listingId: id, priceXaf: 3000 }]);

    for (const [body, field] of [
      [{ priceXaf: 99 }, 'priceXaf'],
      [{ priceXaf: 2500.5 }, 'priceXaf'],
      [{ quantity: 5 }, 'quantity'],
      [{ status: 'DRAFT' }, 'status'],
      [{ condition: 'ACCEPTABLE' }, 'description'],
      [{ description: 'x'.repeat(501) }, 'description'],
      [{ sellerRef: 'R​B' }, 'sellerRef'],
      [{ condition: null }, 'condition'],
    ] as Array<[Record<string, unknown>, string]>) {
      const refused = await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send(body).expect(400);
      expect(refused.body.error.code).toBe('VALIDATION_FAILED');
      expect(JSON.stringify(refused.body.error.details)).toContain(field);
    }
    expect(await prisma.listing.findUniqueOrThrow({ where: { id } })).toMatchObject({ priceXaf: 3000, quantity: 1, status: 'PUBLISHED', condition: 'GOOD' });

    // Defects and reference: written, then cleared with null.
    await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ condition: 'ACCEPTABLE', description: ' Coin corné ', sellerRef: 'RAYON-B3' }).expect(200);
    expect(await prisma.listing.findUniqueOrThrow({ where: { id } })).toMatchObject({ condition: 'ACCEPTABLE', description: 'Coin corné', sellerRef: 'RAYON-B3' });
    await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ description: null }).expect(400);
    await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ condition: 'GOOD', description: null, sellerRef: null }).expect(200);
    expect(await prisma.listing.findUniqueOrThrow({ where: { id } })).toMatchObject({ condition: 'GOOD', description: null, sellerRef: null });
  });

  it('photos: the main one changes at once, a removed one is discarded (its asset destroyed, 04-03), a published used copy keeps one', async () => {
    const me = await seller('photos');
    const book = await work('photos');
    const first = await upload(me.store.id);
    const id = await listed(me, book.editionId, { photoUploadIds: [first.id] });
    const second = await upload(me.store.id);
    const res = await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ photoUploadIds: [second.id] }).expect(200);
    expect(res.body.photos).toEqual([{ id: second.id, url: expect.stringContaining(second.publicId) }]);
    expect((await prisma.listing.findUniqueOrThrow({ where: { id } })).photoUrl).toContain(second.publicId);
    expect(await prisma.photoUpload.findUniqueOrThrow({ where: { id: first.id } })).toMatchObject({ status: 'DISCARDED' });
    // The removed upload is no listing's to take again.
    expect((await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ photoUploadIds: [second.id, first.id] }).expect(400)).body.error.code).toBe(
      'PHOTO_NOT_AVAILABLE',
    );
    // Published and used: not without a photo.
    expect((await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ photoUploadIds: [] }).expect(400)).body.error.code).toBe('PHOTO_REQUIRED');
    expect(await prisma.listingPhoto.count({ where: { listingId: id } })).toBe(1);
  });

  it('withdrawn copy leaves every reader answer', async () => {
    const me = await seller('retrait');
    const book = await work('retrait');
    const id = await listed(me, book.editionId);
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

  it('republish needs a photo and an approved edition', async () => {
    const me = await seller('republie');
    const book = await work('republie');
    const id = await listed(me, book.editionId);
    await http().post(`/v1/seller/listings/${id}/withdraw`).set('Cookie', me.cookie).expect(200);
    // Withdrawn, its photos may all go; published again, not without one.
    await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ photoUploadIds: [] }).expect(200);
    expect((await http().post(`/v1/seller/listings/${id}/publish`).set('Cookie', me.cookie).expect(400)).body.error.code).toBe('PHOTO_REQUIRED');
    expect((await prisma.listing.findUniqueOrThrow({ where: { id } })).status).toBe('WITHDRAWN');
    // A new copy, in « Neuf », needs none.
    await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ condition: 'NEW' }).expect(200);
    await http().post(`/v1/seller/listings/${id}/publish`).set('Cookie', me.cookie).expect(200);

    // A draft on a refused reference: 409 until another edition is picked.
    const refused = await work('ref-refusee', { status: 'PENDING_REVIEW', proposedByStoreId: me.store.id, submittedAt: new Date() });
    await prisma.book.update({ where: { id: refused.id }, data: { status: 'PENDING_REVIEW' } });
    const draft = await listed(me, refused.editionId, { publish: false, condition: 'NEW' });
    await prisma.bookEdition.update({ where: { id: refused.editionId }, data: { status: 'REFUSED', reviewNote: 'Doublon', reviewedAt: new Date() } });
    await prisma.book.update({ where: { id: refused.id }, data: { status: 'REFUSED' } });
    expect((await http().post(`/v1/seller/listings/${draft}/publish`).set('Cookie', me.cookie).expect(409)).body.error.code).toBe('REFERENCE_REFUSED');
    // The refused edition cannot be picked again; an approved one can, then it publishes.
    expect((await http().patch(`/v1/seller/listings/${draft}`).set('Cookie', me.cookie).send({ editionId: randomUUID() }).expect(404)).body.error.code).toBe('EDITION_NOT_FOUND');
    const picked = await http().patch(`/v1/seller/listings/${draft}`).set('Cookie', me.cookie).send({ editionId: book.editionId, priceXaf: 4000 }).expect(200);
    expect(picked.body).toMatchObject({ state: 'DRAFT', edition: { id: book.editionId }, book: { slug: book.slug }, priceXaf: 4000 });
    await http().post(`/v1/seller/listings/${draft}/publish`).set('Cookie', me.cookie).expect(200);
    expect(await search(book.word)).toHaveLength(2);
    // A published copy keeps its edition.
    const other = await work('autre-edition');
    expect((await http().patch(`/v1/seller/listings/${draft}`).set('Cookie', me.cookie).send({ editionId: other.editionId }).expect(409)).body.error.code).toBe('EDITION_LOCKED');

    // A draft on its own pending reference publishes and waits.
    const proposed = await work('proposee', { status: 'PENDING_REVIEW', proposedByStoreId: me.store.id, submittedAt: new Date() });
    const waiting = await listed(me, proposed.editionId, { publish: false, condition: 'NEW' });
    expect((await http().post(`/v1/seller/listings/${waiting}/publish`).set('Cookie', me.cookie).expect(200)).body).toMatchObject({ state: 'WAITING_REVIEW' });
    expect(await search(proposed.word)).toEqual([]);
  });

  it('only a never-published draft is deleted', async () => {
    const me = await seller('suppr');
    const book = await work('suppr');
    const photo = await upload(me.store.id);
    const draft = await listed(me, book.editionId, { publish: false, photoUploadIds: [photo.id] });
    await http().delete(`/v1/seller/listings/${draft}`).set('Cookie', me.cookie).expect(204);
    expect(await prisma.listing.findUnique({ where: { id: draft } })).toBeNull();
    expect(await prisma.photoUpload.findUniqueOrThrow({ where: { id: photo.id } })).toMatchObject({ status: 'DISCARDED' });
    await http().delete(`/v1/seller/listings/${draft}`).set('Cookie', me.cookie).expect(404);

    const published = await listed(me, book.editionId);
    expect((await http().delete(`/v1/seller/listings/${published}`).set('Cookie', me.cookie).expect(409)).body.error.code).toBe('LISTING_NOT_DELETABLE');
    await http().post(`/v1/seller/listings/${published}/withdraw`).set('Cookie', me.cookie).expect(200);
    expect((await http().delete(`/v1/seller/listings/${published}`).set('Cookie', me.cookie).expect(409)).body.error.code).toBe('LISTING_NOT_DELETABLE');
    expect(await prisma.listing.findUnique({ where: { id: published } })).not.toBeNull();
  });

  it('two actions at once on one copy: one after the other, never a 500', async () => {
    const me = await seller('course');
    const book = await work('course');
    // Withdraw and edit at once: both land, in some order.
    const id = await listed(me, book.editionId);
    const [withdrawn, edited] = await Promise.all([
      http().post(`/v1/seller/listings/${id}/withdraw`).set('Cookie', me.cookie),
      http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ priceXaf: 3100 }),
    ]);
    expect([withdrawn.status, edited.status]).toEqual([200, 200]);
    expect(await prisma.listing.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'WITHDRAWN', priceXaf: 3100 });

    // Delete and publish a draft at once: one wins, the other is told why.
    for (let round = 0; round < 3; round += 1) {
      const draft = await listed(me, book.editionId, { publish: false, condition: 'NEW' });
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
    const twice = await listed(me, book.editionId);
    const statuses = (
      await Promise.all([1, 2].map(() => http().post(`/v1/seller/listings/${twice}/withdraw`).set('Cookie', me.cookie)))
    ).map((res) => res.status);
    expect(statuses.sort((a, b) => a - b)).toEqual([200, 409]);
  });

  it('price range needs three other shops', async () => {
    const me = await seller('indice');
    const book = await work('indice');
    const range = async (condition: BookCondition = 'GOOD', editionId = book.editionId) =>
      (await http().get(`/v1/seller/editions/${editionId}/price-range`).query({ condition }).set('Cookie', me.cookie).expect(200)).body.range;

    const a = await seller('indice-a');
    const b = await seller('indice-b');
    await listed(a, book.editionId, { priceXaf: 2000 });
    await listed(b, book.editionId, { priceXaf: 2800 });
    // Two shops, however many copies (one shop counts once), and the caller's own: no hint.
    await listed(b, book.editionId, { priceXaf: 9000 });
    await listed(me, book.editionId, { priceXaf: 100 });
    expect(await range()).toBeNull();

    const c = await seller('indice-c');
    const third = await listed(c, book.editionId, { priceXaf: 3500 });
    // b's 9 000 counts too: b is one of the three shops.
    expect(await range()).toEqual({ minXaf: 2000, maxXaf: 9000 });
    await http().patch(`/v1/seller/listings/${third}`).set('Cookie', c.cookie).send({ priceXaf: 3400 }).expect(200);
    expect(await range()).toEqual({ minXaf: 2000, maxXaf: 9000 });
    // Another condition, a withdrawn copy, a draft, a sold-out copy, a shop not approved: not counted.
    expect(await range('VERY_GOOD')).toBeNull();
    await http().post(`/v1/seller/listings/${third}/withdraw`).set('Cookie', c.cookie).expect(200);
    const d = await seller('indice-d');
    await listed(d, book.editionId, { publish: false });
    const e = await seller('indice-e');
    const soldOut = await listed(e, book.editionId);
    await prisma.listing.update({ where: { id: soldOut }, data: { quantity: 0 } });
    const f = await seller('indice-f');
    await listed(f, book.editionId);
    await prisma.store.update({ where: { id: f.store.id }, data: { status: 'REFUSED' } });
    expect(await range()).toBeNull();

    await http().get(`/v1/seller/editions/${book.editionId}/price-range`).set('Cookie', me.cookie).expect(400);
    await http().get(`/v1/seller/editions/${book.editionId}/price-range`).query({ condition: 'MINT' }).set('Cookie', me.cookie).expect(400);
    // Another shop's pending reference is no edition of the caller's.
    const hidden = await work('indice-cachee', { status: 'PENDING_REVIEW', proposedByStoreId: a.store.id, submittedAt: new Date() });
    expect((await http().get(`/v1/seller/editions/${hidden.editionId}/price-range`).query({ condition: 'GOOD' }).set('Cookie', me.cookie).expect(404)).body.error.code).toBe(
      'EDITION_NOT_FOUND',
    );
  });

  it('routes answer 401 and 403', async () => {
    const owner = await seller('acces');
    const book = await work('acces');
    const id = await listed(owner, book.editionId);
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
  it('a shop whose approval is taken away still reads its copies, writes none (review P3-2)', async () => {
    const me = await seller('revoquee');
    const book = await work('revoquee');
    const id = await listed(me, book.editionId);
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

  it('a withdrawn copy of a reference refused later shows the refusal, changes edition or is deleted (review P2-1, D1)', async () => {
    const me = await seller('retire-refuse');
    const admin = await deskAdmin('retire-refuse-desk');
    const approved = await work('retire-refuse-bonne');

    // Withdrawn while its reference waits, then the desk refuses the reference.
    const first = await proposed(me, 'retire-refuse-a');
    const id = await listed(me, first.editionId, { condition: 'NEW' });
    await http().post(`/v1/seller/listings/${id}/withdraw`).set('Cookie', me.cookie).expect(200);
    await refuse(first.editionId, admin.cookie).expect(200);
    // The desk leaves a withdrawn copy withdrawn; the seller reads the refusal and its reason.
    const row = (await http().get(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).expect(200)).body;
    expect(row).toMatchObject({ status: 'WITHDRAWN', state: 'REFUSED', refusalReason: 'Fiche illisible, à refaire.', deletable: true });
    const listedRows = (await http().get('/v1/seller/listings').set('Cookie', me.cookie).expect(200)).body.items as Array<{ id: string; state: string }>;
    expect(listedRows.find((item) => item.id === id)?.state).toBe('REFUSED');
    expect((await http().post(`/v1/seller/listings/${id}/publish`).set('Cookie', me.cookie).expect(409)).body.error.code).toBe('REFERENCE_REFUSED');
    // Another edition, then online again.
    const moved = await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ editionId: approved.editionId }).expect(200);
    expect(moved.body).toMatchObject({ status: 'WITHDRAWN', state: 'WITHDRAWN', edition: { id: approved.editionId }, book: { slug: approved.slug }, deletable: false });
    expect((await http().post(`/v1/seller/listings/${id}/publish`).set('Cookie', me.cookie).expect(200)).body).toMatchObject({ status: 'PUBLISHED', state: 'ONLINE' });
    expect(await search(approved.word)).toMatchObject([{ listingId: id }]);

    // Withdrawn, refused, deleted: the seller proposes the book again through « Ajouter un livre ».
    const second = await proposed(me, 'retire-refuse-b');
    const gone = await listed(me, second.editionId, { condition: 'NEW' });
    await http().post(`/v1/seller/listings/${gone}/withdraw`).set('Cookie', me.cookie).expect(200);
    await refuse(second.editionId, admin.cookie).expect(200);
    await http().delete(`/v1/seller/listings/${gone}`).set('Cookie', me.cookie).expect(204);
    expect(await prisma.listing.findUnique({ where: { id: gone } })).toBeNull();
    // A draft published once and drafted by the refusal goes too.
    const third = await proposed(me, 'retire-refuse-c');
    const drafted = await listed(me, third.editionId, { condition: 'NEW' });
    await refuse(third.editionId, admin.cookie).expect(200);
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: drafted } })).status).toBe('DRAFT');
    await http().delete(`/v1/seller/listings/${drafted}`).set('Cookie', me.cookie).expect(204);
  });

  it('a refusal waiting on a copy its seller withdraws leaves it withdrawn (review P3-1)', async () => {
    const me = await seller('refus-retrait');
    const admin = await deskAdmin('refus-retrait-desk');
    const book = await proposed(me, 'refus-retrait');
    const id = await listed(me, book.editionId, { condition: 'NEW' });

    // The seller's withdrawal holds the copy's row while the refusal reads the published copies.
    const held = holdOpen((tx) => tx.$queryRaw`SELECT 1 FROM "Listing" WHERE "id" = ${id}::uuid FOR UPDATE`);
    const tx = await held.ready;
    const refusal = started(refuse(book.editionId, admin.cookie));
    await waitingOnLocks(1);
    await tx.listing.update({ where: { id }, data: { status: 'WITHDRAWN' } });
    held.release();
    await held.done;
    expect((await refusal.response).status).toBe(200);

    expect((await prisma.listing.findUniqueOrThrow({ where: { id } })).status).toBe('WITHDRAWN');
    const [line] = await prisma.auditEntry.findMany({ where: { subjectType: 'BookEdition', subjectId: book.editionId, action: 'REFERENCE_REFUSED' } });
    expect(line?.after).toMatchObject({ draftedListingIds: [] });
  });

  it('a draft changing edition while the desk merges its old one: never a 500, never a lost change (review P2-2)', async () => {
    const me = await seller('course-desk');
    const admin = await deskAdmin('course-desk-admin');
    const target = await work('course-desk-cible');
    const otherWork = await work('course-desk-oeuvre');

    // Interleaved: the seller's change waits on its new reference (held by another decision) while the desk merges the old one « même édition ».
    {
      const old = await proposed(me, 'course-desk-vieille');
      const next = await proposed(me, 'course-desk-neuve');
      const id = await listed(me, old.editionId, { publish: false, condition: 'NEW' });
      const held = holdOpen((tx) => tx.$queryRaw`SELECT 1 FROM "BookEdition" WHERE "id" = ${next.editionId}::uuid FOR UPDATE`);
      await held.ready;
      const change = started(http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ editionId: next.editionId }));
      await waitingOnLocks(1);
      const merged = started(merge(old.editionId, admin.cookie, { level: 'EDITION', targetId: target.editionId }));
      await waitingOnLocks(2, () => merged.settled);
      held.release();
      await held.done;
      const [changed, decided] = await Promise.all([change.response, merged.response]);
      expect(decided.status).toBe(200);
      const after = await prisma.listing.findUniqueOrThrow({ where: { id } });
      if (changed.status === 200) expect(after.editionId).toBe(next.editionId);
      else {
        expect([changed.status, changed.body.error.code]).toEqual([409, 'REFERENCE_DECIDED']);
        expect(after.editionId).toBe(target.editionId);
      }
    }

    // At once, a few times, both merges: each answer tells the truth, never a 500.
    for (const level of ['EDITION', 'WORK'] as const)
      for (let round = 0; round < 2; round += 1) {
        const old = await proposed(me, `course-desk-${level}-${round}`);
        const id = await listed(me, old.editionId, { publish: false, condition: 'NEW' });
        const [changed, decided] = await Promise.all([
          http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ editionId: target.editionId, priceXaf: 3300 }),
          merge(old.editionId, admin.cookie, { level, targetId: level === 'EDITION' ? target.editionId : otherWork.id }),
        ]);
        expect(decided.status).toBe(200);
        const after = await prisma.listing.findUniqueOrThrow({ where: { id } });
        if (changed.status === 200) expect(after).toMatchObject({ editionId: target.editionId, bookId: target.id, priceXaf: 3300 });
        else {
          // Only « même édition » moves the copy under the seller's feet.
          expect([level, changed.status, changed.body.error.code]).toEqual(['EDITION', 409, 'REFERENCE_DECIDED']);
          expect(after).toMatchObject({ editionId: target.editionId, priceXaf: 2500 });
        }
      }
  });

  it('price range: none on the caller\'s own pending edition, whatever other shops attached (review P3-9)', async () => {
    const me = await seller('indice-propre');
    const book = await proposed(me, 'indice-propre');
    for (const [label, price] of [['indice-propre-a', 2000], ['indice-propre-b', 2600], ['indice-propre-c', 3100]] as const) {
      const other = await seller(label);
      await prisma.listing.create({
        data: { bookId: book.id, editionId: book.editionId, storeId: other.store.id, condition: 'NEW', priceXaf: price, quantity: 1, status: 'PUBLISHED', publishedAt: new Date() },
      });
    }
    const range = async () => (await http().get(`/v1/seller/editions/${book.editionId}/price-range`).query({ condition: 'NEW' }).set('Cookie', me.cookie).expect(200)).body.range;
    // Waiting for the desk, those copies are no reader's: their prices are no hint.
    expect(await range()).toBeNull();
    await prisma.$transaction([
      prisma.bookEdition.update({ where: { id: book.editionId }, data: { status: 'APPROVED', reviewedAt: new Date() } }),
      prisma.book.update({ where: { id: book.id }, data: { status: 'APPROVED' } }),
    ]);
    expect(await range()).toEqual({ minXaf: 2000, maxXaf: 3100 });
  });
});
