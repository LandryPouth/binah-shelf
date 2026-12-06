import { randomUUID } from 'node:crypto';
import { type INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { mailRetry } from '../src/common/mail/deliver-later.js';
import { MailSender } from '../src/common/mail/mail-sender.js';
import type { Prisma } from '../src/generated/prisma/client.js';
import type { UserRole } from '../src/identity/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createWork } from './fixtures/works.js';
import { cookieHeader, FakeMailSender } from './identity/account-email-helpers.js';

/** Everything this file creates starts with this prefix (or is a work its shops proposed) and is deleted by it. */
const PREFIX = 'e2e-refdesk-';
const PASS = 'lecture8';
const PROOF = process.env.EDGE_PROXY_SECRET!;
const REASON = 'Fiche en double, photo illisible.';
const SEED_PHOTO = '/seed/listings/ville-cruelle.webp';

let ipCount = 0;
/** One client address per test: the file stays under the 120 requests a minute of one client. */
const nextIp = () => `10.45.${Math.floor(++ipCount / 250)}.${ipCount % 250}`;

/** A word no other test file uses, so the searches below find only this file's books. */
const unique = (word: string) => `${word}${randomUUID().replace(/[^a-f]/g, '').slice(0, 6)}`;

/** Valid ISBNs no seed book has (check digits computed). */
function isbn13(seed: number): string {
  const first12 = `97998${String(seed).padStart(7, '0')}`;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(first12[i]) * (i % 2 === 0 ? 1 : 3);
  return `${first12}${(10 - (sum % 10)) % 10}`;
}
let isbnSeed = Math.floor(Math.random() * 9_000_000);
const nextIsbn = () => isbn13(++isbnSeed % 10_000_000);

type Account = { id: string; email: string; cookie: string };
type Shop = Account & { store: { id: string; name: string } };

describe('the guichet’s book references: /v1/admin/book-references (story 04-05)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const mail = new FakeMailSender();
  let ip = nextIp();
  const storeIds: string[] = [];
  const http = () => {
    const agent = request(app.getHttpServer());
    const at = <T extends request.Test>(test: T) => test.set('x-binah-client-ip', ip).set('x-binah-edge', PROOF);
    return {
      get: (url: string) => at(agent.get(url)),
      post: (url: string) => at(agent.post(url)),
    };
  };

  beforeAll(async () => {
    // The second try of a failed email comes at once here (30 s in the app).
    mailRetry.delayMs = 0;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(MailSender).useValue(mail).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
  });

  beforeEach(() => {
    ip = nextIp();
  });

  afterEach(() => {
    mail.failing = false;
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await prisma.$executeRawUnsafe('DROP TRIGGER IF EXISTS "e2e_refdesk_fail" ON "BookEdition"');
    await prisma.$executeRawUnsafe('DROP FUNCTION IF EXISTS public.e2e_refdesk_fail()');
    for (const table of ['Book', 'Listing'])
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS "e2e_refdesk_fail" ON "${table}"`);
    const proposed = await prisma.bookEdition.findMany({ where: { proposedByStoreId: { in: storeIds } }, select: { id: true, bookId: true } });
    const books = await prisma.book.findMany({ where: { slug: { startsWith: PREFIX } }, select: { id: true } });
    const bookIds = [...books.map((b) => b.id), ...proposed.map((e) => e.bookId)];
    const listings = await prisma.listing.findMany({ where: { OR: [{ storeId: { in: storeIds } }, { bookId: { in: bookIds } }] }, select: { id: true } });
    await prisma.shelfItem.deleteMany({ where: { listingId: { in: listings.map((l) => l.id) } } });
    await prisma.listing.deleteMany({ where: { id: { in: listings.map((l) => l.id) } } });
    await prisma.photoUpload.deleteMany({ where: { storeId: { in: storeIds } } });
    await prisma.bookEdition.deleteMany({ where: { OR: [{ id: { in: proposed.map((e) => e.id) } }, { bookId: { in: bookIds } }] } });
    await prisma.book.deleteMany({ where: { id: { in: bookIds } } });
    await prisma.auditEntry.deleteMany({ where: { subjectId: { in: proposed.map((e) => e.id) } } });
    await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
    const users = await prisma.user.findMany({ where: { email: { startsWith: PREFIX, endsWith: '@example.com' } }, select: { id: true } });
    const userIds = users.map((u) => u.id);
    await prisma.auditEntry.deleteMany({ where: { actorId: { in: userIds } } });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  async function account(label: string, role: UserRole = 'READER'): Promise<Account> {
    const email = `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
    const res = await http().post('/v1/auth/register').send({ name: label, email, password: PASS }).expect(201);
    const user = await prisma.user.update({ where: { email }, data: { role, emailVerifiedAt: new Date() }, select: { id: true } });
    return { id: user.id, email, cookie: cookieHeader(res) };
  }

  /** A SELLER account owning an approved shop. */
  async function seller(label: string): Promise<Shop> {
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
      select: { id: true, name: true },
    });
    storeIds.push(store.id);
    return { ...who, store };
  }

  /** An approved work of the catalogue with its one approved edition. */
  const catalogueWork = (title: string, author: string, isbn: string | null = null) =>
    createWork(prisma, { slug: `${PREFIX}${randomUUID().slice(0, 8)}`, title, author }, { isbn });

  /**
   * A reference waiting for the desk, as story 04-04 left them (story 04-07 no longer makes any;
   * those already pending stay until 04-08): `shop` types a new book (or « une autre édition » of
   * `workId`) with a published copy and `copies` more, through the one form, then the rows it made
   * are put back in review. Answers the edition id.
   */
  async function proposal(
    shop: Shop,
    opts: { title?: string; author?: string; isbn?: string; workId?: string; copies?: number; photoUrl?: string; photoUploadIds?: string[] } = {},
  ) {
    const work = opts.workId ? await prisma.book.findUniqueOrThrow({ where: { id: opts.workId } }) : null;
    const book = work
      ? { title: work.title, author: work.author, publisher: `Autre édition ${unique('e')}`, isbn: opts.isbn }
      : { title: opts.title ?? `Proposé ${unique('p')}`, author: opts.author ?? 'Auteur Proposé', language: 'fr', rayon: 'ROMANS', isbn: opts.isbn };
    // « Neuf » unless real uploads are given (« photos follow their copy »); a photo either way (story 04-07).
    const sell = async (photoUploadIds?: string[]) => {
      const copy = photoUploadIds
        ? { condition: 'GOOD', photoUploadIds }
        : { condition: 'NEW', photoUploadIds: [(await readyUpload(shop)).id] };
      const res = await http().post('/v1/seller/listings').set('Cookie', shop.cookie).send({ book, priceXaf: 2500, publish: true, ...copy }).expect(201);
      return prisma.listing.findUniqueOrThrow({ where: { id: res.body.id } });
    };
    const first = await sell(opts.photoUploadIds);
    const editionId = first.editionId;
    for (let i = 0; i < (opts.copies ?? 0); i++) expect((await sell()).editionId).toBe(editionId);
    // A « Neuf » copy of 04-04 carried no photo: so do these, as the desk's data holds them.
    if (!opts.photoUploadIds) {
      const bare = await prisma.listing.findMany({ where: { editionId, condition: 'NEW' }, select: { id: true } });
      await prisma.listingPhoto.deleteMany({ where: { listingId: { in: bare.map((l) => l.id) } } });
      await prisma.listing.updateMany({ where: { id: { in: bare.map((l) => l.id) } }, data: { photoUrl: null } });
    }
    await prisma.bookEdition.update({ where: { id: editionId }, data: { status: 'PENDING_REVIEW', submittedAt: new Date() } });
    if (!work) await prisma.book.update({ where: { id: first.bookId }, data: { status: 'PENDING_REVIEW' } });
    if (opts.photoUrl) await prisma.listing.updateMany({ where: { editionId }, data: { photoUrl: opts.photoUrl } });
    return editionId;
  }

  /** Another shop's copy typed with the ISBN of a pending reference: it joins it and waits (story 04-07, D: a known ISBN counts as known). */
  async function attachedByIsbn(shop: Shop, editionId: string) {
    const edition = await prisma.bookEdition.findUniqueOrThrow({ where: { id: editionId }, include: { book: true } });
    const res = await http()
      .post('/v1/seller/listings')
      .set('Cookie', shop.cookie)
      .send({ book: { title: edition.book.title, author: edition.book.author, isbn: edition.isbn }, condition: 'NEW', priceXaf: 2000, publish: true, photoUploadIds: [(await readyUpload(shop)).id] })
      .expect(201);
    expect(await prisma.listing.findUniqueOrThrow({ where: { id: res.body.id } })).toMatchObject({ editionId });
    return res;
  }

  /** A photo the shop uploaded and Cloudinary confirmed (story 04-03), ready to attach to a copy. */
  const readyUpload = (shop: Shop) =>
    prisma.photoUpload.create({
      data: {
        storeId: shop.store.id,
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

  /** Resolves once `count` sessions of the test database wait on a row lock (the interleavings below). */
  async function waitingOnLocks(count: number) {
    await vi.waitFor(
      async () => {
        const [row] = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`;
        expect(row!.n).toBeGreaterThanOrEqual(count);
      },
      { timeout: 10_000, interval: 50 },
    );
  }

  /**
   * A transaction of the test that runs `hold` (taking its locks) and stays open until `release`
   * is called: what the desk or a seller does meanwhile waits on it.
   */
  function holdOpen(hold: (tx: Prisma.TransactionClient) => Promise<unknown>) {
    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    let held!: () => void;
    const ready = new Promise<void>((resolve) => (held = resolve));
    const done = prisma.$transaction(
      async (tx) => {
        await hold(tx);
        held();
        await released;
      },
      { timeout: 30_000 },
    );
    return { ready, release, done };
  }

  const desk = (path = '') => `/v1/admin/book-references${path}`;
  const approve = (id: string, cookie: string) => http().post(desk(`/${id}/approve`)).set('Cookie', cookie).send({});
  const correct = (id: string, cookie: string, body: Record<string, unknown>) => http().post(desk(`/${id}/correct`)).set('Cookie', cookie).send(body);
  const merge = (id: string, cookie: string, body: Record<string, unknown>) => http().post(desk(`/${id}/merge`)).set('Cookie', cookie).send(body);
  const refuse = (id: string, cookie: string, reason?: unknown) => http().post(desk(`/${id}/refuse`)).set('Cookie', cookie).send(reason === undefined ? {} : { reason });
  /** The copies a reader finds for `q`: the search's books (story 04-10: one card per book), then each book page's offers. */
  const readerSearch = async (q: string) => {
    const books = (await http().get('/v1/search').query({ q }).expect(200)).body.items as Array<{ slug: string }>;
    const offers = await Promise.all(books.map(async ({ slug }) => (await http().get(`/v1/books/${slug}`).expect(200)).body.offers as { listingId: string }[]));
    return offers.flat();
  };
  const journal = (subjectId: string) => prisma.auditEntry.findMany({ where: { subjectType: 'BookEdition', subjectId }, orderBy: { createdAt: 'asc' } });
  const sellerBooksMails = (to: string) => mail.to(to).filter((m) => new URL(m.link).pathname === '/seller/books');

  it('the queue: pending editions oldest first, with wait, shop, missing ISBN, duplicate score and thumbnails', async () => {
    const admin = await account('queue-desk', 'ADMIN');
    const shop = await seller('queue');
    const known = await catalogueWork(`Ville cruelle ${unique('vc')}`, 'Eza Boto');
    const first = await proposal(shop, { title: `Premier ${unique('a')}`, photoUrl: SEED_PHOTO, copies: 1 });
    const second = await proposal(shop, { title: `Second ${unique('b')}`, isbn: nextIsbn() });
    // The second waits less long; the first is a likely duplicate of a catalogue reference.
    await prisma.bookEdition.update({ where: { id: first }, data: { submittedAt: new Date(Date.now() - 4 * 3600_000), duplicateOfEditionId: known.editionId, duplicateScore: 92 } });
    await prisma.bookEdition.update({ where: { id: second }, data: { duplicateOfEditionId: known.editionId, duplicateScore: 40 } });

    const body = (await http().get(desk()).set('Cookie', admin.cookie).expect(200)).body as { items: Record<string, unknown>[]; total: number };
    // The count of every waiting reference, the queue's cap of 200 aside (P3-14).
    expect(body.total).toBe(await prisma.bookEdition.count({ where: { status: 'PENDING_REVIEW' } }));
    expect(body.total).toBeGreaterThanOrEqual(body.items.length);
    const items = body.items;
    const mine = items.filter((item) => item.id === first || item.id === second);
    expect(mine.map((item) => item.id)).toEqual([first, second]);
    expect(mine[0]).toMatchObject({
      isbn: null,
      publisher: null,
      publishedYear: null,
      author: 'Auteur Proposé',
      newWork: true,
      shop: { name: shop.store.name },
      duplicate: { editionId: known.editionId, score: 92, status: 'APPROVED' },
      copies: 2,
      thumbnails: [SEED_PHOTO, SEED_PHOTO],
      ownedByYou: false,
    });
    // Under the threshold of 04-04 (50): no « Doublon possible ».
    expect(mine[1]).toMatchObject({ duplicate: null, copies: 1, thumbnails: [] });
    expect(typeof mine[1]!.isbn).toBe('string');
    // No proposer contact in the queue.
    expect(JSON.stringify(mine)).not.toContain(shop.email);
  });

  it('validate publishes waiting copies', async () => {
    const admin = await account('valid-desk', 'ADMIN');
    const shop = await seller('valid');
    const word = unique('valide');
    const id = await proposal(shop, { title: `Sous l'orage ${word}` });
    expect(await readerSearch(word)).toHaveLength(0);

    const res = await approve(id, admin.cookie).expect(200);
    expect(res.body).toMatchObject({ id, decision: 'APPROVED', editionId: id });
    const edition = await prisma.bookEdition.findUniqueOrThrow({ where: { id }, include: { book: true } });
    expect(edition).toMatchObject({ status: 'APPROVED', reviewedById: admin.id, book: { status: 'APPROVED' } });
    const lines = await journal(id);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ actorId: admin.id, action: 'REFERENCE_APPROVED', before: { status: 'PENDING_REVIEW', workStatus: 'PENDING_REVIEW' }, after: { status: 'APPROVED', workStatus: 'APPROVED' } });
    const copy = await prisma.listing.findFirstOrThrow({ where: { editionId: id } });
    expect((await readerSearch(word)).map((item) => item.listingId)).toEqual([copy.id]);
    // No email for an approval: the copy simply goes online.
    expect(sellerBooksMails(shop.email)).toHaveLength(0);
  });

  it('correction journaled before and after', async () => {
    const admin = await account('fix-desk', 'ADMIN');
    const shop = await seller('fix');
    const id = await proposal(shop, { title: `Sous l orag ${unique('typo')}` });

    const invalid = await correct(id, admin.cookie, { isbn: '978-2-7087-0123-0' }).expect(400);
    expect(invalid.body.error.code).toBe('ISBN_INVALID');
    expect((await prisma.bookEdition.findUniqueOrThrow({ where: { id } })).status).toBe('PENDING_REVIEW');

    const title = `Sous l'orage ${unique('ok')}`;
    const isbn = nextIsbn();
    const old = await prisma.bookEdition.findUniqueOrThrow({ where: { id }, include: { book: true } });
    await correct(id, admin.cookie, { title, isbn: `${isbn.slice(0, 3)}-${isbn.slice(3)}` }).expect(200);
    const edition = await prisma.bookEdition.findUniqueOrThrow({ where: { id }, include: { book: true } });
    expect(edition).toMatchObject({ isbn, status: 'APPROVED', book: { title, status: 'APPROVED' } });
    expect(edition.book.slug).not.toBe(old.book.slug);
    const lines = await journal(id);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      actorId: admin.id,
      action: 'REFERENCE_CORRECTED',
      before: { title: old.book.title, isbn: null, status: 'PENDING_REVIEW' },
      after: { title, isbn, status: 'APPROVED' },
    });
  });

  it('merge into an edition moves copies', async () => {
    const admin = await account('merge-desk', 'ADMIN');
    const shop = await seller('merge');
    const reader = await account('merge-reader');
    const target = await catalogueWork(`Cible ${unique('cible')}`, 'Auteur Cible', nextIsbn());
    const id = await proposal(shop, { title: `Doublon ${unique('dbl')}`, copies: 1 });
    const pending = await prisma.bookEdition.findUniqueOrThrow({ where: { id } });
    const copies = await prisma.listing.findMany({ where: { editionId: id }, select: { id: true } });
    expect(copies).toHaveLength(2);
    await prisma.shelfItem.create({ data: { userId: reader.id, listingId: copies[0]!.id } });

    const res = await merge(id, admin.cookie, { level: 'EDITION', targetId: target.editionId }).expect(200);
    expect(res.body).toMatchObject({ id, decision: 'MERGED', editionId: target.editionId });
    const moved = await prisma.listing.findMany({ where: { id: { in: copies.map((c) => c.id) } } });
    expect(moved.map((l) => [l.editionId, l.bookId])).toEqual([
      [target.editionId, target.id],
      [target.editionId, target.id],
    ]);
    expect(await prisma.bookEdition.findUnique({ where: { id } })).toBeNull();
    expect(await prisma.book.findUnique({ where: { id: pending.bookId } })).toBeNull();
    // The copy kept its id: the reader's shelf still holds it.
    expect(await prisma.shelfItem.count({ where: { userId: reader.id, listingId: copies[0]!.id } })).toBe(1);
    const lines = await journal(id);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ action: 'REFERENCE_MERGED', after: { level: 'EDITION', editionId: target.editionId, workId: target.id } });
    const sent = sellerBooksMails(shop.email);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain('Cible');
  });

  it('merge into a work keeps the edition', async () => {
    const admin = await account('mwork-desk', 'ADMIN');
    const shop = await seller('mwork');
    const work = await catalogueWork(`Œuvre ${unique('oeuvre')}`, 'Auteur Œuvre');
    const isbn = nextIsbn();
    const id = await proposal(shop, { title: `Nouvelle œuvre ${unique('n')}`, isbn, copies: 1 });
    const pending = await prisma.bookEdition.findUniqueOrThrow({ where: { id } });

    await merge(id, admin.cookie, { level: 'WORK', targetId: work.id }).expect(200);
    const edition = await prisma.bookEdition.findUniqueOrThrow({ where: { id } });
    expect(edition).toMatchObject({ bookId: work.id, status: 'APPROVED', isbn });
    const copies = await prisma.listing.findMany({ where: { editionId: id } });
    expect(copies).toHaveLength(2);
    expect(copies.every((copy) => copy.bookId === work.id)).toBe(true);
    expect(await prisma.book.findUnique({ where: { id: pending.bookId } })).toBeNull();
    expect(await journal(id)).toMatchObject([{ action: 'REFERENCE_MERGED', after: { level: 'WORK', editionId: id, workId: work.id } }]);
    expect(sellerBooksMails(shop.email)).toHaveLength(1);
    // Its ISBN now finds the work for readers.
    expect((await readerSearch(isbn)).map((item) => item.listingId).sort()).toEqual(copies.map((c) => c.id).sort());
  });

  it('refusal needs a reason and drafts copies', async () => {
    const admin = await account('refuse-desk', 'ADMIN');
    const shop = await seller('refuse');
    const other = await seller('refuse-other');
    const isbn = nextIsbn();
    const id = await proposal(shop, { title: `Refusé ${unique('r')}`, isbn });
    // Another shop's copy attached to the ISBN under review.
    await attachedByIsbn(other, id);

    for (const reason of [undefined, '', 'Neuf char', 'x'.repeat(501)]) {
      const res = await refuse(id, admin.cookie, reason).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
    expect((await prisma.bookEdition.findUniqueOrThrow({ where: { id } })).status).toBe('PENDING_REVIEW');

    await refuse(id, admin.cookie, 'Dix carac.').expect(200);
    const edition = await prisma.bookEdition.findUniqueOrThrow({ where: { id }, include: { book: true } });
    expect(edition).toMatchObject({ status: 'REFUSED', reviewNote: 'Dix carac.', isbn: null, refusedIsbn: isbn, book: { status: 'REFUSED' } });
    const copies = await prisma.listing.findMany({ where: { editionId: id } });
    expect(copies).toHaveLength(2);
    expect(copies.every((copy) => copy.status === 'DRAFT')).toBe(true);
    expect(await journal(id)).toMatchObject([{ action: 'REFERENCE_REFUSED', actorId: admin.id, reason: 'Dix carac.', before: { status: 'PENDING_REVIEW', isbn }, after: { status: 'REFUSED', refusedIsbn: isbn } }]);
    const sent = sellerBooksMails(shop.email);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain('Dix carac.');
    // The other shop whose copy went back to draft is told too, once, with the reason (P3-13).
    const toOther = sellerBooksMails(other.email);
    expect(toOther).toHaveLength(1);
    expect(toOther[0]!.subject).toContain('repasse en brouillon');
    expect(toOther[0]!.text).toContain('Dix carac.');

    // The desk still shows the ISBN it gave back.
    const detail = await http().get(desk(`/${id}`)).set('Cookie', admin.cookie).expect(200);
    expect(detail.body.edition).toMatchObject({ isbn: null, refusedIsbn: isbn, status: 'REFUSED', reviewNote: 'Dix carac.' });
    // The real book can be typed again with that ISBN: a new book, online at once (story 04-07).
    const again = await http()
      .post('/v1/seller/listings')
      .set('Cookie', other.cookie)
      .send({ book: { title: `Le vrai ${unique('v')}`, author: 'Y', isbn }, condition: 'NEW', priceXaf: 2000, publish: true, photoUploadIds: [(await readyUpload(other)).id] })
      .expect(201);
    expect(await prisma.listing.findUniqueOrThrow({ where: { id: again.body.id }, include: { edition: true } })).toMatchObject({ edition: { isbn, status: 'APPROVED' } });
  });

  it('approved references cannot be decided', async () => {
    const admin = await account('np-desk', 'ADMIN');
    const second = await account('np-desk-2', 'ADMIN');
    const shop = await seller('np');
    const approved = await catalogueWork(`Validé ${unique('ok')}`, 'Auteur Validé');
    const other = await catalogueWork(`Autre ${unique('ok')}`, 'Auteur Validé');
    // The catalogue's own approved edition is not a desk subject; a proposal once approved answers 409.
    const id = await proposal(shop);
    await approve(id, admin.cookie).expect(200);
    const codes = [
      (await approve(id, second.cookie).expect(409)).body.error.code,
      (await merge(id, second.cookie, { level: 'EDITION', targetId: other.editionId }).expect(409)).body.error.code,
      (await refuse(id, second.cookie, REASON).expect(409)).body.error.code,
      (await correct(id, second.cookie, { title: 'Nouveau titre' }).expect(409)).body.error.code,
    ];
    expect(codes).toEqual(['NOT_PENDING', 'NOT_PENDING', 'NOT_PENDING', 'NOT_PENDING']);
    // An approved reference is not merged into another approved one (epic 10).
    expect((await merge(approved.editionId, admin.cookie, { level: 'EDITION', targetId: other.editionId }).expect(409)).body.error.code).toBe('NOT_PENDING');

    // A merged one: the second admin's decision is 409 too, never a 500.
    const twice = await proposal(shop);
    await merge(twice, admin.cookie, { level: 'EDITION', targetId: other.editionId }).expect(200);
    expect((await refuse(twice, second.cookie, REASON).expect(409)).body.error.code).toBe('NOT_PENDING');

    // A target that is not approved (another pending proposal): 409, nothing moved.
    const source = await proposal(shop);
    const pendingTarget = await proposal(shop);
    expect((await merge(source, admin.cookie, { level: 'EDITION', targetId: pendingTarget }).expect(409)).body.error.code).toBe('MERGE_TARGET_NOT_APPROVED');
    expect((await merge(source, admin.cookie, { level: 'EDITION', targetId: randomUUID() }).expect(409)).body.error.code).toBe('MERGE_TARGET_NOT_APPROVED');
    expect(await prisma.listing.count({ where: { editionId: source } })).toBe(1);
  });

  it('decision routes answer 401 and 403', async () => {
    const reader = await account('access-reader');
    const shop = await seller('access');
    const id = await proposal(shop);
    const routes = [
      ['get', desk()],
      ['get', desk(`/${id}`)],
      ['get', `${desk('/merge-targets')}?q=orage`],
      ['post', desk(`/${id}/approve`)],
      ['post', desk(`/${id}/correct`)],
      ['post', desk(`/${id}/merge`)],
      ['post', desk(`/${id}/refuse`)],
    ] as const;
    for (const [method, url] of routes) {
      await http()[method](url).set('Cookie', reader.cookie).send({}).expect(403);
      await http()[method](url).set('Cookie', shop.cookie).send({}).expect(403);
      await http()[method](url).send({}).expect(401);
    }
    expect((await prisma.bookEdition.findUniqueOrThrow({ where: { id } })).status).toBe('PENDING_REVIEW');
  });

  it('an admin never decides on their own shop’s reference', async () => {
    const shop = await seller('own');
    const id = await proposal(shop);
    // The shop's owner becomes an admin (their shop stays theirs).
    await prisma.user.update({ where: { id: shop.id }, data: { role: 'ADMIN' } });
    expect((await approve(id, shop.cookie).expect(403)).body.error.code).toBe('OWN_REFERENCE');
    const items = (await http().get(desk()).set('Cookie', shop.cookie).expect(200)).body.items as { id: string; ownedByYou: boolean }[];
    expect(items.find((item) => item.id === id)?.ownedByYou).toBe(true);
  });

  it('refusal survives a mail failure', async () => {
    const admin = await account('mail-desk', 'ADMIN');
    const shop = await seller('mail');
    const id = await proposal(shop);
    const errors = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const send = vi.spyOn(mail, 'send');
    mail.failing = true;

    await refuse(id, admin.cookie, REASON).expect(200);
    expect((await prisma.bookEdition.findUniqueOrThrow({ where: { id } })).status).toBe('REFUSED');
    await vi.waitFor(() => expect(errors.mock.calls.filter(([message]) => message === 'Reference decision email not delivered')).toHaveLength(1));
    // Tried twice, then logged once, never with the address.
    expect(send.mock.calls.filter(([m]) => m.to === shop.email)).toHaveLength(2);
    const logged = errors.mock.calls.filter(([message]) => message === 'Reference decision email not delivered');
    expect(logged[0]![1]).toMatchObject({ decision: 'REFUSED', editionId: id, errorCode: 'RESEND_INTERNAL_SERVER_ERROR' });
    expect(JSON.stringify(logged)).not.toContain(shop.email);
  });

  it('a proposer whose account is gone: no email, the decision applies', async () => {
    const admin = await account('gone-desk', 'ADMIN');
    const shop = await seller('gone');
    const id = await proposal(shop);
    await prisma.user.update({ where: { id: shop.id }, data: { deletedAt: new Date() } });
    await refuse(id, admin.cookie, REASON).expect(200);
    expect((await prisma.bookEdition.findUniqueOrThrow({ where: { id } })).status).toBe('REFUSED');
    expect(sellerBooksMails(shop.email)).toHaveLength(0);
  });

  it('a failed merge moves nothing', async () => {
    const admin = await account('fail-desk', 'ADMIN');
    const shop = await seller('fail');
    const target = await catalogueWork(`Cible ratée ${unique('c')}`, 'Auteur Cible');
    const id = await proposal(shop, { copies: 1 });
    const pending = await prisma.bookEdition.findUniqueOrThrow({ where: { id } });
    const before = await prisma.listing.findMany({ where: { editionId: id }, orderBy: { id: 'asc' } });
    // Forced: deleting this pending edition fails, after its copies were moved in the same transaction.
    await prisma.$executeRawUnsafe(`CREATE OR REPLACE FUNCTION public.e2e_refdesk_fail() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF OLD."id" = '${id}'::uuid THEN RAISE EXCEPTION 'forced merge failure'; END IF; RETURN OLD; END $$`);
    await prisma.$executeRawUnsafe('CREATE TRIGGER "e2e_refdesk_fail" BEFORE DELETE ON "BookEdition" FOR EACH ROW EXECUTE FUNCTION public.e2e_refdesk_fail()');
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    try {
      await merge(id, admin.cookie, { level: 'EDITION', targetId: target.editionId }).expect(500);
    } finally {
      await prisma.$executeRawUnsafe('DROP TRIGGER "e2e_refdesk_fail" ON "BookEdition"');
    }
    expect(await prisma.listing.findMany({ where: { editionId: id }, orderBy: { id: 'asc' } })).toEqual(before);
    expect(await prisma.bookEdition.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'PENDING_REVIEW', bookId: pending.bookId });
    expect(await prisma.book.findUniqueOrThrow({ where: { id: pending.bookId } })).toMatchObject({ status: 'PENDING_REVIEW' });
    expect(await journal(id)).toHaveLength(0);
    expect(sellerBooksMails(shop.email)).toHaveLength(0);
  });

  it('the merge picker finds approved editions only; the detail shows copies, duplicate and history', async () => {
    const admin = await account('pick-desk', 'ADMIN');
    const shop = await seller('pick');
    const word = unique('pick');
    const approved = await catalogueWork(`Picker ${word}`, 'Auteur Picker');
    const id = await proposal(shop, { title: `Picker ${word} bis`, photoUrl: SEED_PHOTO });
    await prisma.bookEdition.update({ where: { id }, data: { duplicateOfEditionId: approved.editionId, duplicateScore: 88 } });

    const found = (await http().get(desk('/merge-targets')).query({ q: word }).set('Cookie', admin.cookie).expect(200)).body.items as { id: string; status: string }[];
    expect(found.map((item) => item.id)).toEqual([approved.editionId]);

    const detail = (await http().get(desk(`/${id}`)).set('Cookie', admin.cookie).expect(200)).body;
    expect(detail).toMatchObject({
      id,
      work: { title: `Picker ${word} bis`, status: 'PENDING_REVIEW', language: 'fr', rayon: 'ROMANS' },
      edition: { status: 'PENDING_REVIEW', isbn: null },
      shop: { name: shop.store.name },
      copies: [{ condition: 'NEW', priceXaf: 2500, status: 'PUBLISHED', photoUrl: SEED_PHOTO, photos: [], shopName: shop.store.name }],
      duplicate: { score: 88, editionId: approved.editionId, workId: approved.id, title: `Picker ${word}`, status: 'APPROVED' },
      history: [],
      ownedByYou: false,
    });
    expect(JSON.stringify(detail)).not.toContain(shop.email);
  });
  describe('review round 1', () => {
    it('photos follow their copy: a merge moves the copy with its ListingPhoto rows, a refusal drafts it with them (P1-1)', async () => {
      const admin = await account('photo-desk', 'ADMIN');
      const shop = await seller('photo');
      const target = await catalogueWork(`Cible photo ${unique('cp')}`, 'Auteur Photo');
      const merged = await proposal(shop, { title: `Photo fusion ${unique('pf')}`, photoUploadIds: [(await readyUpload(shop)).id, (await readyUpload(shop)).id] });
      const refused = await proposal(shop, { title: `Photo refus ${unique('pr')}`, photoUploadIds: [(await readyUpload(shop)).id] });
      const before = await prisma.listing.findFirstOrThrow({ where: { editionId: merged }, include: { photos: { orderBy: { position: 'asc' } } } });
      expect(before).toMatchObject({ condition: 'GOOD', status: 'PUBLISHED' });
      expect(before.photos).toHaveLength(2);

      // The detail shows each copy's photos in order, not only the main one (P3-14).
      const detail = (await http().get(desk(`/${merged}`)).set('Cookie', admin.cookie).expect(200)).body;
      expect(detail.copies).toMatchObject([{ id: before.id, photoUrl: before.photos[0]!.url, photos: before.photos.map((p) => p.url) }]);
      const queued = ((await http().get(desk()).set('Cookie', admin.cookie).expect(200)).body.items as { id: string; thumbnails: string[] }[]).find((i) => i.id === merged);
      expect(queued?.thumbnails).toEqual([before.photos[0]!.url]);

      await merge(merged, admin.cookie, { level: 'EDITION', targetId: target.editionId }).expect(200);
      const after = await prisma.listing.findUniqueOrThrow({ where: { id: before.id }, include: { photos: { orderBy: { position: 'asc' } } } });
      expect(after).toMatchObject({ editionId: target.editionId, bookId: target.id, status: 'PUBLISHED', photoUrl: before.photoUrl });
      expect(after.photos.map((p) => [p.id, p.uploadId, p.url])).toEqual(before.photos.map((p) => [p.id, p.uploadId, p.url]));

      const copy = await prisma.listing.findFirstOrThrow({ where: { editionId: refused }, include: { photos: true } });
      await refuse(refused, admin.cookie, REASON).expect(200);
      const drafted = await prisma.listing.findUniqueOrThrow({ where: { id: copy.id }, include: { photos: true } });
      expect(drafted).toMatchObject({ status: 'DRAFT', photoUrl: copy.photoUrl });
      expect(drafted.photos.map((p) => p.id)).toEqual(copy.photos.map((p) => p.id));
    });

    it('two WORK-level merges into the same work at once: 200 each (or one 409), never a 500 (P2-2)', async () => {
      const admin = await account('race-desk', 'ADMIN');
      const second = await account('race-desk-2', 'ADMIN');
      const shop = await seller('race');
      vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      for (let round = 0; round < 4; round++) {
        const work = await catalogueWork(`Course ${unique('w')}`, 'Auteur Course');
        const a = await proposal(shop, { title: `Course A ${unique('a')}` });
        const b = await proposal(shop, { title: `Course B ${unique('b')}` });
        const statuses = (
          await Promise.all([merge(a, admin.cookie, { level: 'WORK', targetId: work.id }), merge(b, second.cookie, { level: 'WORK', targetId: work.id })])
        ).map((res) => res.status);
        expect(statuses.every((status) => status === 200 || status === 409)).toBe(true);
        expect(statuses).toContain(200);
        const editions = await prisma.bookEdition.findMany({ where: { id: { in: [a, b] } } });
        for (const [index, status] of statuses.entries()) {
          const id = [a, b][index]!;
          const edition = editions.find((e) => e.id === id)!;
          expect(edition).toMatchObject(status === 200 ? { bookId: work.id, status: 'APPROVED' } : { status: 'PENDING_REVIEW' });
        }
      }
    });

    it('a WORK-level merge and the approval of another pending edition of that work cross: never a 500 (P2-2)', async () => {
      const admin = await account('cross-desk', 'ADMIN');
      const second = await account('cross-desk-2', 'ADMIN');
      const shop = await seller('cross');
      vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      for (let round = 0; round < 4; round++) {
        const work = await catalogueWork(`Croisé ${unique('w')}`, 'Auteur Croisé');
        const fresh = await proposal(shop, { title: `Croisé neuf ${unique('n')}` });
        const other = await proposal(shop, { workId: work.id, isbn: nextIsbn() });
        const statuses = (await Promise.all([merge(fresh, admin.cookie, { level: 'WORK', targetId: work.id }), approve(other, second.cookie)])).map((res) => res.status);
        expect(statuses.every((status) => status === 200 || status === 409)).toBe(true);
        expect(statuses).toContain(200);
      }
    });

    it('a seller’s copy racing a refusal: never published on the refused reference (P2-3)', async () => {
      const admin = await account('srace-desk', 'ADMIN');
      const shop = await seller('srace');
      const id = await proposal(shop, { isbn: nextIsbn() });
      const edition = await prisma.bookEdition.findUniqueOrThrow({ where: { id }, include: { book: true } });
      // The test holds the reference's work: the desk locks the edition, then waits on the work.
      const hold = holdOpen((tx) => tx.$queryRaw`SELECT 1 FROM "Book" WHERE "id" = ${edition.bookId}::uuid FOR UPDATE`);
      await hold.ready;
      const decision = refuse(id, admin.cookie, REASON).then((res) => res);
      await waitingOnLocks(1);
      // Meanwhile the seller lists one more copy of their pending reference.
      // The same book typed again, with its ISBN and the pending edition as the hint (story 04-07).
      const copy = http()
        .post('/v1/seller/listings')
        .set('Cookie', shop.cookie)
        .send({ book: { title: edition.book.title, author: edition.book.author, isbn: edition.isbn }, fromEditionId: id, condition: 'NEW', priceXaf: 2500, publish: true, photoUploadIds: [(await readyUpload(shop)).id] })
        .then((res) => res);
      await waitingOnLocks(2);
      hold.release();
      await hold.done;
      const [decided, listed] = await Promise.all([decision, copy]);
      expect(decided.status).toBe(200);
      // The refusal came first: the copy is told, or it lands on a book of its own, never on the refused one.
      if (listed.status === 201) expect((await prisma.listing.findUniqueOrThrow({ where: { id: listed.body.id } })).editionId).not.toBe(id);
      else expect([listed.status, listed.body.error.code]).toEqual([409, 'REFERENCE_DECIDED']);
      // No copy of the refused reference is public.
      expect(await prisma.listing.count({ where: { editionId: id, status: 'PUBLISHED' } })).toBe(0);
    });

    it('a seller’s copy racing a merge into an edition: a 409, never a 500 (P2-3)', async () => {
      const admin = await account('mrace-desk', 'ADMIN');
      const shop = await seller('mrace');
      const target = await catalogueWork(`Cible course ${unique('c')}`, 'Auteur Cible');
      const id = await proposal(shop, { isbn: nextIsbn() });
      const edition = await prisma.bookEdition.findUniqueOrThrow({ where: { id }, include: { book: true } });
      vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      const hold = holdOpen((tx) => tx.$queryRaw`SELECT 1 FROM "Book" WHERE "id" = ${edition.bookId}::uuid FOR UPDATE`);
      await hold.ready;
      const decision = merge(id, admin.cookie, { level: 'EDITION', targetId: target.editionId }).then((res) => res);
      await waitingOnLocks(1);
      // The same book typed again, with its ISBN and the pending edition as the hint (story 04-07).
      const copy = http()
        .post('/v1/seller/listings')
        .set('Cookie', shop.cookie)
        .send({ book: { title: edition.book.title, author: edition.book.author, isbn: edition.isbn }, fromEditionId: id, condition: 'NEW', priceXaf: 2500, publish: true, photoUploadIds: [(await readyUpload(shop)).id] })
        .then((res) => res);
      await waitingOnLocks(2);
      hold.release();
      await hold.done;
      const [decided, listed] = await Promise.all([decision, copy]);
      expect(decided.status).toBe(200);
      // Never a 500: told (409), or listed on a living edition, never the merged one.
      if (listed.status === 201) {
        expect((await prisma.listing.findUniqueOrThrow({ where: { id: listed.body.id } })).editionId).not.toBe(id);
        // The proposal's copy and this one: none lost, none doubled (review 04-07 P3-4).
        expect(await prisma.listing.count({ where: { storeId: shop.store.id } })).toBe(2);
      } else {
        expect([listed.status, listed.body.error.code]).toEqual([409, 'REFERENCE_DECIDED']);
        expect(await prisma.listing.count({ where: { storeId: shop.store.id } })).toBe(1);
      }
    });

    it('a failed WORK-level merge and a failed refusal leave everything as it was (P2-5)', async () => {
      const admin = await account('atom-desk', 'ADMIN');
      const shop = await seller('atom');
      const work = await catalogueWork(`Atome ${unique('w')}`, 'Auteur Atome');
      vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

      // WORK level: the pending work's delete fails, after the edition moved under the target.
      const moving = await proposal(shop, { isbn: nextIsbn(), copies: 1 });
      const pending = await prisma.bookEdition.findUniqueOrThrow({ where: { id: moving } });
      const copiesBefore = await prisma.listing.findMany({ where: { editionId: moving }, orderBy: { id: 'asc' } });
      await prisma.$executeRawUnsafe(`CREATE OR REPLACE FUNCTION public.e2e_refdesk_fail() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN IF OLD."id" = '${pending.bookId}'::uuid THEN RAISE EXCEPTION 'forced merge failure'; END IF; RETURN OLD; END $$`);
      await prisma.$executeRawUnsafe('CREATE TRIGGER "e2e_refdesk_fail" BEFORE DELETE ON "Book" FOR EACH ROW EXECUTE FUNCTION public.e2e_refdesk_fail()');
      try {
        await merge(moving, admin.cookie, { level: 'WORK', targetId: work.id }).expect(500);
      } finally {
        await prisma.$executeRawUnsafe('DROP TRIGGER "e2e_refdesk_fail" ON "Book"');
      }
      expect(await prisma.bookEdition.findUniqueOrThrow({ where: { id: moving } })).toMatchObject({ bookId: pending.bookId, status: 'PENDING_REVIEW', isbn: pending.isbn });
      expect(await prisma.listing.findMany({ where: { editionId: moving }, orderBy: { id: 'asc' } })).toEqual(copiesBefore);
      expect(await prisma.book.findUniqueOrThrow({ where: { id: pending.bookId } })).toMatchObject({ status: 'PENDING_REVIEW' });

      // Refusal: drafting the copies fails, after the reference was refused.
      const isbn = nextIsbn();
      const refusing = await proposal(shop, { isbn });
      const copy = await prisma.listing.findFirstOrThrow({ where: { editionId: refusing } });
      await prisma.$executeRawUnsafe(`CREATE OR REPLACE FUNCTION public.e2e_refdesk_fail() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN IF OLD."id" = '${copy.id}'::uuid THEN RAISE EXCEPTION 'forced refusal failure'; END IF; RETURN NEW; END $$`);
      await prisma.$executeRawUnsafe('CREATE TRIGGER "e2e_refdesk_fail" BEFORE UPDATE ON "Listing" FOR EACH ROW EXECUTE FUNCTION public.e2e_refdesk_fail()');
      try {
        await refuse(refusing, admin.cookie, REASON).expect(500);
      } finally {
        await prisma.$executeRawUnsafe('DROP TRIGGER "e2e_refdesk_fail" ON "Listing"');
      }
      expect(await prisma.bookEdition.findUniqueOrThrow({ where: { id: refusing } })).toMatchObject({ status: 'PENDING_REVIEW', isbn, refusedIsbn: null, reviewNote: null });
      expect((await prisma.listing.findUniqueOrThrow({ where: { id: copy.id } })).status).toBe('PUBLISHED');
      expect(await journal(moving)).toHaveLength(0);
      expect(await journal(refusing)).toHaveLength(0);
      expect(sellerBooksMails(shop.email)).toHaveLength(0);
    });

    it('a correction answers ISBN_EXISTS by what holds the ISBN, WORK_APPROVED, and NOTHING_TO_CORRECT (P2-5, P3-9, P3-10)', async () => {
      const admin = await account('cerr-desk', 'ADMIN');
      const shop = await seller('cerr');
      const other = await seller('cerr-other');
      const catalogue = await catalogueWork(`Tenu ${unique('t')}`, 'Auteur Tenu', nextIsbn());
      const pendingIsbn = nextIsbn();
      await proposal(other, { isbn: pendingIsbn });
      const id = await proposal(shop);

      const approvedHolder = await correct(id, admin.cookie, { isbn: (await prisma.bookEdition.findUniqueOrThrow({ where: { id: catalogue.editionId } })).isbn }).expect(409);
      expect(approvedHolder.body.error).toMatchObject({ code: 'ISBN_EXISTS', details: { editionId: catalogue.editionId, status: 'APPROVED' } });
      expect(approvedHolder.body.error.message).toContain('fusionnez');
      const pendingHolder = await correct(id, admin.cookie, { isbn: pendingIsbn }).expect(409);
      expect(pendingHolder.body.error).toMatchObject({ code: 'ISBN_EXISTS', details: { status: 'PENDING_REVIEW' } });
      expect(pendingHolder.body.error.message).toContain('en attente');

      const otherEdition = await proposal(shop, { workId: catalogue.id, isbn: nextIsbn() });
      expect((await correct(otherEdition, admin.cookie, { title: 'Un autre titre' }).expect(409)).body.error.code).toBe('WORK_APPROVED');

      const current = await prisma.bookEdition.findUniqueOrThrow({ where: { id }, include: { book: true } });
      expect((await correct(id, admin.cookie, {}).expect(400)).body.error.code).toBe('NOTHING_TO_CORRECT');
      expect((await correct(id, admin.cookie, { title: current.book.title }).expect(400)).body.error.code).toBe('NOTHING_TO_CORRECT');
      expect((await prisma.bookEdition.findUniqueOrThrow({ where: { id } })).status).toBe('PENDING_REVIEW');
      expect(await journal(id)).toHaveLength(0);
    });

    it('a correction losing the race for its ISBN to a new proposal: 409 ISBN_EXISTS, never a 500 (P3-9)', async () => {
      const admin = await account('crace-desk', 'ADMIN');
      const shop = await seller('crace');
      const other = await seller('crace-other');
      const id = await proposal(shop);
      const isbn = nextIsbn();
      // Another shop's proposal of that ISBN, written but not yet committed.
      const hold = holdOpen(async (tx) => {
        const book = await tx.book.create({ data: { slug: `${PREFIX}${randomUUID().slice(0, 8)}`, title: `Concurrent ${unique('c')}`, author: 'Auteur', language: 'fr', rayon: 'ROMANS', status: 'PENDING_REVIEW' } });
        await tx.bookEdition.create({ data: { bookId: book.id, isbn, status: 'PENDING_REVIEW', proposedByStoreId: other.store.id, submittedAt: new Date() } });
      });
      await hold.ready;
      const corrected = correct(id, admin.cookie, { isbn }).then((res) => res);
      await waitingOnLocks(1);
      hold.release();
      await hold.done;
      const res = await corrected;
      expect(res.status).toBe(409);
      expect(res.body.error).toMatchObject({ code: 'ISBN_EXISTS', details: { status: 'PENDING_REVIEW' } });
      expect(await prisma.bookEdition.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'PENDING_REVIEW', isbn: null });
    });

    it('a WORK-level merge refuses « une autre édition » and a pending work holding another edition (P2-5, P3-6)', async () => {
      const admin = await account('wrong-desk', 'ADMIN');
      const shop = await seller('wrong');
      const work = await catalogueWork(`Cible œuvre ${unique('w')}`, 'Auteur Œuvre');
      const elsewhere = await catalogueWork(`Ailleurs ${unique('a')}`, 'Auteur Ailleurs');
      const otherEdition = await proposal(shop, { workId: elsewhere.id, isbn: nextIsbn() });
      expect((await merge(otherEdition, admin.cookie, { level: 'WORK', targetId: work.id }).expect(409)).body.error.code).toBe('WORK_APPROVED');

      const id = await proposal(shop);
      const pending = await prisma.bookEdition.findUniqueOrThrow({ where: { id } });
      const sibling = await prisma.bookEdition.create({ data: { bookId: pending.bookId, status: 'PENDING_REVIEW', proposedByStoreId: shop.store.id, submittedAt: new Date(), publisher: 'Autre' } });
      expect((await merge(id, admin.cookie, { level: 'WORK', targetId: work.id }).expect(409)).body.error.code).toBe('WORK_HAS_EDITIONS');
      expect(await prisma.bookEdition.findUniqueOrThrow({ where: { id: sibling.id } })).toMatchObject({ bookId: pending.bookId, status: 'PENDING_REVIEW' });
      expect(await prisma.bookEdition.findUniqueOrThrow({ where: { id } })).toMatchObject({ bookId: pending.bookId, status: 'PENDING_REVIEW' });
    });

    it('« Garder séparée » clears the likely duplicate; a merge points the other proposals at the target (P3-7, P3-8)', async () => {
      const admin = await account('dup-desk', 'ADMIN');
      const shop = await seller('dup');
      const known = await catalogueWork(`Connu ${unique('k')}`, 'Auteur Connu');
      const kept = await proposal(shop);
      await prisma.bookEdition.update({ where: { id: kept }, data: { duplicateOfEditionId: known.editionId, duplicateScore: 91 } });
      await approve(kept, admin.cookie).expect(200);
      expect(await prisma.bookEdition.findUniqueOrThrow({ where: { id: kept } })).toMatchObject({ status: 'APPROVED', duplicateOfEditionId: null, duplicateScore: null });

      const merged = await proposal(shop);
      const follower = await proposal(shop);
      await prisma.bookEdition.update({ where: { id: follower }, data: { duplicateOfEditionId: merged, duplicateScore: 77 } });
      await merge(merged, admin.cookie, { level: 'EDITION', targetId: known.editionId }).expect(200);
      expect(await prisma.bookEdition.findUniqueOrThrow({ where: { id: follower } })).toMatchObject({ duplicateOfEditionId: known.editionId, duplicateScore: 77 });
    });

    it('a merge tells each other shop whose copy moved, once (P3-13)', async () => {
      const admin = await account('tell-desk', 'ADMIN');
      const shop = await seller('tell');
      const other = await seller('tell-other');
      const target = await catalogueWork(`Cible dite ${unique('c')}`, 'Auteur Cible');
      const isbn = nextIsbn();
      const id = await proposal(shop, { isbn });
      for (let i = 0; i < 2; i++) await attachedByIsbn(other, id);
      await merge(id, admin.cookie, { level: 'EDITION', targetId: target.editionId }).expect(200);
      expect(sellerBooksMails(shop.email)).toHaveLength(1);
      const told = sellerBooksMails(other.email);
      expect(told).toHaveLength(1);
      expect(told[0]!.text).toContain('Cible dite');
      expect(told[0]!.subject).toContain('Votre exemplaire');
    });
  });
});
