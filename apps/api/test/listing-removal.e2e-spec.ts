import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { type MailMessage, MailSender } from '../src/common/mail/mail-sender.js';
import type { ListingStatus } from '../src/generated/prisma/enums.js';
import type { UserRole } from '../src/identity/public/index.js';
import { StockHolds } from '../src/inventory/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cookieHeader } from './identity/account-email-helpers.js';
import { createWork } from './fixtures/works.js';
import { proveSecondFactor } from './fixtures/second-factor.js';
import { TERMS_VERSION } from '../src/identity/public/index.js';

/** This file's own prefix: users, shops and books it creates start with it and are deleted by it. */
const PREFIX = 'e2e-remove-';
const PASS = 'lecture8';
const email = (label: string) => `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
/** Letters only: a word the search reads as one token, unique to a test. */
const word = () => Array.from({ length: 8 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('');
const OTHER_COPY_PHOTOS = 'photos d’un autre exemplaire';
const FIXED = 'photos refaites par le libraire';

/** No account email leaves the test. */
class SilentMail extends MailSender {
  send(_message: MailMessage): Promise<void> {
    return Promise.resolve();
  }
}

type Account = { id: string; cookie: string };
type Shop = { id: string; slug: string };
type Copy = { id: string; bookSlug: string; word: string };

/** A copy photo the API serves: under our Cloudinary cloud (`allowedPhotoUrl`). */
const OUR_PHOTO = `https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME}/image/upload/v1/binah-test/other-copy.jpg`;

describe('remove a copy (story 10-04): the owner removes and restores, the copy leaves every public read', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  let admin: Account;
  let reader: Account;

  async function account(label: string, role: UserRole = 'READER'): Promise<Account> {
    const address = email(label);
    const res = await http().post('/v1/auth/register').send({ name: `Aïcha ${label}`, email: address, password: PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
    const user = await prisma.user.update({ where: { email: address }, data: { role, emailVerifiedAt: new Date() } });
    if (role === 'ADMIN') await proveSecondFactor(prisma, user.id);
    return { id: user.id, cookie: cookieHeader(res) };
  }

  /** A SELLER owning an approved shop, signed in. */
  async function seller(label: string): Promise<{ who: Account; shop: Shop }> {
    const who = await account(label, 'SELLER');
    const shop = await prisma.store.create({
      data: { slug: `${PREFIX}${label}-${randomUUID().slice(0, 8)}`, name: `Feuillets ${word()}`, district: 'Bastos', ownerId: who.id, status: 'APPROVED', reviewedAt: new Date(), reviewedById: admin.id },
      select: { id: true, slug: true },
    });
    return { who, shop };
  }

  /** A copy of a new work whose title holds a word of its own, at `storeId`. */
  async function copy(storeId: string, status: ListingStatus = 'PUBLISHED', quantity = 2): Promise<Copy> {
    const w = word();
    const book = await createWork(prisma, { slug: `${PREFIX}${randomUUID().slice(0, 8)}`, title: `Ville cruelle ${w}`, author: 'Mongo Beti' });
    const listing = await prisma.listing.create({
      data: { bookId: book.id, editionId: book.editionId, storeId, priceXaf: 4300, condition: 'GOOD', quantity, status, publishedAt: status === 'DRAFT' ? null : new Date() },
    });
    return { id: listing.id, bookSlug: book.slug, word: w };
  }

  const remove = (who: Account | null, id: string, reason: unknown = OTHER_COPY_PHOTOS) => {
    const req = http().post(`/v1/admin/listings/${id}/remove`);
    return (who ? req.set('Cookie', who.cookie) : req).send({ reason });
  };
  const restore = (who: Account | null, id: string, reason: unknown = FIXED) => {
    const req = http().post(`/v1/admin/listings/${id}/restore`);
    return (who ? req.set('Cookie', who.cookie) : req).send({ reason });
  };
  const list = (who: Account | null, query: Record<string, string> = {}) => {
    const req = http().get('/v1/admin/listings').query(query);
    return who ? req.set('Cookie', who.cookie) : req;
  };
  const lines = (listingId: string, action: string) => prisma.auditEntry.findMany({ where: { subjectId: listingId, action }, orderBy: { createdAt: 'asc' } });
  const facts = (id: string) => prisma.listing.findUniqueOrThrow({ where: { id }, select: { status: true, quantity: true, reservedQuantity: true, priceXaf: true, lowStockThreshold: true, photoUrl: true } });
  const code = (res: request.Response) => (res.body as { error: { code: string } }).error.code;

  /** Where a visitor finds `c`: the search, the book page's offers, the shop page's copies. */
  async function visible(shop: Shop, c: Copy) {
    const searched = ((await http().get('/v1/search').query({ q: c.word }).expect(200)).body.items as Array<{ slug: string }>).some((item) => item.slug === c.bookSlug);
    const page = await http().get(`/v1/books/${c.bookSlug}`);
    const offered = page.status === 200 && (page.body.offers as Array<{ listingId: string }>).some((offer) => offer.listingId === c.id);
    const storefront = ((await http().get('/v1/search/copies').query({ store: shop.slug }).expect(200)).body.items as Array<{ listingId: string }>).some(
      (item) => item.listingId === c.id,
    );
    return { searched, offered, storefront };
  }

  /** Whether the books sitemap lists `c`'s book: the page from just before its slug. */
  async function inSitemap(c: Copy) {
    const items = (await http().get('/v1/sitemap/books').query({ cursor: c.bookSlug.slice(0, -1) }).expect(200)).body.items as Array<{ slug: string }>;
    return items.some((item) => item.slug === c.bookSlug);
  }

  async function cleanUp(): Promise<void> {
    const users = await prisma.user.findMany({ where: { email: { startsWith: PREFIX } }, select: { id: true } });
    const userIds = users.map((u) => u.id);
    const shops = await prisma.store.findMany({ where: { slug: { startsWith: PREFIX } }, select: { id: true } });
    const shopIds = shops.map((s) => s.id);
    const books = await prisma.book.findMany({ where: { slug: { startsWith: PREFIX } }, select: { id: true } });
    const listings = await prisma.listing.findMany({ where: { storeId: { in: shopIds } }, select: { id: true } });
    await prisma.auditEntry.deleteMany({ where: { OR: [{ subjectId: { in: listings.map((l) => l.id) } }, { actorId: { in: userIds } }] } });
    await prisma.listingDraft.deleteMany({ where: { storeId: { in: shopIds } } });
    // Holds and movements go with their copies (cascade).
    await prisma.listing.deleteMany({ where: { storeId: { in: shopIds } } });
    await prisma.bookEdition.deleteMany({ where: { bookId: { in: books.map((b) => b.id) } } });
    await prisma.book.deleteMany({ where: { id: { in: books.map((b) => b.id) } } });
    await prisma.store.deleteMany({ where: { id: { in: shopIds } } });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailSender)
      .useValue(new SilentMail())
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    await cleanUp();
    admin = await account('admin', 'ADMIN');
    reader = await account('reader');
  });

  afterAll(async () => {
    await cleanUp();
    await app.close();
  });

  it('removed copy leaves search, book page and storefront', async () => {
    const { shop } = await seller('feuillets');
    const misleading = await copy(shop.id);
    const other = await copy(shop.id);
    expect(await visible(shop, misleading)).toEqual({ searched: true, offered: true, storefront: true });
    expect(await inSitemap(misleading)).toBe(true);

    const res = await remove(admin, misleading.id).expect(200);
    expect(res.body).toEqual({ id: misleading.id, status: 'REMOVED' });
    expect((await facts(misleading.id)).status).toBe('REMOVED');
    const removed = await lines(misleading.id, 'LISTING_REMOVED');
    expect(removed).toHaveLength(1);
    expect(removed[0]).toMatchObject({ actorId: admin.id, subjectType: 'Listing', reason: OTHER_COPY_PHOTOS, before: { status: 'PUBLISHED' }, after: { status: 'REMOVED' } });

    expect(await visible(shop, misleading)).toEqual({ searched: false, offered: false, storefront: false });
    // Its book, with no other copy ever published, leaves the sitemap too (review round 2, P3-3).
    expect(await inSitemap(misleading)).toBe(false);
    expect(await inSitemap(other)).toBe(true);
    // The shop's other copies still show.
    expect(await visible(shop, other)).toEqual({ searched: true, offered: true, storefront: true });

    // The guichet lists it under « Retirés » with its reason, no longer under « En ligne ».
    const online = (await list(admin, { q: misleading.word }).expect(200)).body.items as Array<{ id: string }>;
    expect(online.map((row) => row.id)).toEqual([]);
    const gone = (await list(admin, { q: misleading.word, status: 'removed' }).expect(200)).body.items as Array<Record<string, unknown>>;
    expect(gone).toEqual([
      expect.objectContaining({ id: misleading.id, status: 'REMOVED', title: `Ville cruelle ${misleading.word}`, author: 'Mongo Beti', shopSlug: shop.slug, priceXaf: 4300, removal: expect.objectContaining({ reason: OTHER_COPY_PHOTOS }) }),
    ]);
  });

  it("a reader's shelf keeps a removed copy as « Plus disponible », without its picture", async () => {
    const { shop } = await seller('shelf');
    const c = await copy(shop.id);
    await prisma.listing.update({ where: { id: c.id }, data: { photoUrl: OUR_PHOTO } });
    await http().put(`/v1/shelf/${c.id}`).set('Cookie', reader.cookie).expect(201);
    const row = async () =>
      ((await http().get('/v1/shelf').set('Cookie', reader.cookie).expect(200)).body.items as Array<Record<string, unknown>>).find((item) => item.listingId === c.id);
    expect(await row()).toMatchObject({ photoUrl: OUR_PHOTO, inStock: true, withdrawn: false });

    await remove(admin, c.id).expect(200);
    expect(await row()).toMatchObject({ photoUrl: null, photoIsCover: false, inStock: false, withdrawn: true });

    await restore(admin, c.id).expect(200);
    expect(await row()).toMatchObject({ photoUrl: OUR_PHOTO, inStock: true, withdrawn: false });
  });

  it("« Catalogue » shows the picture readers see: the edition's cover a seller kept, when the copy has no photo", async () => {
    const { shop } = await seller('cover');
    const c = await copy(shop.id);
    const isbn = `979${String(Date.now()).slice(-10)}`;
    const url = `https://res.cloudinary.com/demo/image/upload/covers/${isbn}.jpg`;
    const { editionId } = await prisma.listing.findUniqueOrThrow({ where: { id: c.id }, select: { editionId: true } });
    await prisma.bookEdition.update({ where: { id: editionId }, data: { isbn } });
    await prisma.editionCover.create({ data: { isbn, status: 'FOUND', source: 'OPEN_LIBRARY', sourceId: '42', url, publicId: `binah-test/covers/${isbn}`, width: 600, height: 900, checkedAt: new Date() } });
    try {
      await prisma.listing.update({ where: { id: c.id }, data: { photoUrl: null, useEditionCover: true } });
      const rows = (await list(admin, { q: c.word }).expect(200)).body.items as Array<{ id: string; photoUrl: string | null }>;
      expect(rows).toEqual([expect.objectContaining({ id: c.id, photoUrl: url })]);
    } finally {
      await prisma.editionCover.delete({ where: { isbn } });
    }
  });

  it('seller writes refused', async () => {
    const { who, shop } = await seller('writes');
    const c = await copy(shop.id);
    await remove(admin, c.id).expect(200);
    const before = await facts(c.id);

    const refusals = [
      http().patch(`/v1/seller/listings/${c.id}`).set('Cookie', who.cookie).send({ priceXaf: 5000 }),
      http().patch(`/v1/seller/listings/${c.id}`).set('Cookie', who.cookie).send({ photoUploadIds: [randomUUID()] }),
      // A change of its book locks its edition first: still LISTING_REMOVED, never another code (review round 2, P3-5).
      http().patch(`/v1/seller/listings/${c.id}`).set('Cookie', who.cookie).send({ book: { title: 'Ville cruelle', author: 'Mongo Beti' } }),
      http().post(`/v1/seller/listings/${c.id}/publish`).set('Cookie', who.cookie),
      http().post(`/v1/seller/listings/${c.id}/withdraw`).set('Cookie', who.cookie),
      http().delete(`/v1/seller/listings/${c.id}`).set('Cookie', who.cookie),
      http().post(`/v1/seller/listings/${c.id}/stock-movements`).set('Cookie', who.cookie).send({ delta: 1, expectedQuantity: 2, reason: 'RESTOCK_RECEIVED' }),
      http().put(`/v1/seller/listings/${c.id}/stock-threshold`).set('Cookie', who.cookie).send({ threshold: 3 }),
    ];
    for (const refusal of refusals) {
      const res = await refusal.expect(409);
      expect(code(res)).toBe('LISTING_REMOVED');
    }
    expect(await facts(c.id)).toEqual(before);
    expect(await prisma.stockMovement.count({ where: { listingId: c.id, type: { not: 'OPENING_BALANCE' } } })).toBe(0);

    // « Mes livres »: « Retiré par Binah Shelf », with the reason, to its seller.
    const mine = (await http().get('/v1/seller/listings').set('Cookie', who.cookie).expect(200)).body.items as Array<Record<string, unknown>>;
    expect(mine.find((row) => row.id === c.id)).toMatchObject({ status: 'REMOVED', state: 'REMOVED', removal: { reason: OTHER_COPY_PHOTOS } });
    const one = (await http().get(`/v1/seller/listings/${c.id}`).set('Cookie', who.cookie).expect(200)).body as Record<string, unknown>;
    expect(one).toMatchObject({ state: 'REMOVED', removal: { reason: OTHER_COPY_PHOTOS } });

    // Another shop's seller sees nothing of it.
    const stranger = await seller('stranger');
    expect(code(await http().get(`/v1/seller/listings/${c.id}`).set('Cookie', stranger.who.cookie).expect(404))).toBe('LISTING_NOT_FOUND');
  });

  it('studio draft of a removed copy refused, draft kept', async () => {
    // Criterion 7 (story 15-06's studio, review round 2 P1): a change opened before the removal never saves nor republishes it.
    const { who, shop } = await seller('studio');
    const c = await copy(shop.id);
    const draft = (await http().post(`/v1/seller/listings/${c.id}/draft`).set('Cookie', who.cookie).expect(200)).body as { id: string; revision: number };
    const saved = (await http().patch(`/v1/seller/drafts/${draft.id}`).set('Cookie', who.cookie).send({ revision: draft.revision, copy: { priceXaf: 5000 } }).expect(200)).body as { revision: number };
    await remove(admin, c.id).expect(200);
    const before = await facts(c.id);
    const kept = await prisma.listingDraft.findUniqueOrThrow({ where: { id: draft.id } });

    const save = await http().patch(`/v1/seller/drafts/${draft.id}`).set('Cookie', who.cookie).send({ revision: saved.revision, copy: { priceXaf: 6000 } }).expect(409);
    expect(code(save)).toBe('LISTING_REMOVED');
    const publish = await http().post(`/v1/seller/drafts/${draft.id}/publish`).set('Cookie', who.cookie).expect(409);
    expect(code(publish)).toBe('LISTING_REMOVED');
    // « Modifier » never opens the studio on it, its open draft or a new one.
    expect(code(await http().post(`/v1/seller/listings/${c.id}/draft`).set('Cookie', who.cookie).expect(409))).toBe('LISTING_REMOVED');

    expect(await facts(c.id)).toEqual(before);
    expect(before.status).toBe('REMOVED');
    // The draft is kept as it was: the owner may restore the copy.
    expect(await prisma.listingDraft.findUniqueOrThrow({ where: { id: draft.id } })).toEqual(kept);
    expect(await lines(c.id, 'LISTING_RESTORED')).toHaveLength(0);

    // The apply under the copy's lock refuses it too: src/listings/apply-draft-removed.spec.ts.

    // A copy removed before any change: no draft is created for it.
    const untouched = await copy(shop.id);
    await remove(admin, untouched.id).expect(200);
    expect(code(await http().post(`/v1/seller/listings/${untouched.id}/draft`).set('Cookie', who.cookie).expect(409))).toBe('LISTING_REMOVED');
    expect(await prisma.listingDraft.count({ where: { listingId: untouched.id } })).toBe(0);
  });

  it('restore returns the previous status', async () => {
    const { shop } = await seller('restore');
    const published = await copy(shop.id);
    const withdrawn = await copy(shop.id, 'WITHDRAWN');
    await remove(admin, published.id).expect(200);
    await remove(admin, withdrawn.id).expect(200);

    expect((await restore(admin, published.id).expect(200)).body).toEqual({ id: published.id, status: 'PUBLISHED' });
    expect((await restore(admin, withdrawn.id).expect(200)).body).toEqual({ id: withdrawn.id, status: 'WITHDRAWN' });
    expect((await facts(published.id)).status).toBe('PUBLISHED');
    expect((await facts(withdrawn.id)).status).toBe('WITHDRAWN');
    expect(await visible(shop, published)).toEqual({ searched: true, offered: true, storefront: true });
    expect(await visible(shop, withdrawn)).toEqual({ searched: false, offered: false, storefront: false });
    const restored = await lines(published.id, 'LISTING_RESTORED');
    expect(restored).toHaveLength(1);
    expect(restored[0]).toMatchObject({ actorId: admin.id, reason: FIXED, before: { status: 'REMOVED' }, after: { status: 'PUBLISHED' } });

    // Restoring again changes nothing and writes no line.
    expect((await restore(admin, published.id).expect(200)).body).toEqual({ id: published.id, status: 'PUBLISHED' });
    expect(await lines(published.id, 'LISTING_RESTORED')).toHaveLength(1);

    // A DRAFT copy (never published) comes back a DRAFT (review round 4).
    const draft = await copy(shop.id, 'DRAFT');
    await remove(admin, draft.id).expect(200);
    expect((await restore(admin, draft.id).expect(200)).body).toEqual({ id: draft.id, status: 'DRAFT' });
    expect((await facts(draft.id)).status).toBe('DRAFT');

    // The last removal decides (review round 4): WITHDRAWN, removed, restored, republished by its seller,
    // removed again for another reason → restore gives PUBLISHED, and « Mes livres » shows the second reason.
    const { who: chainSeller, shop: chainShop } = await seller('chain');
    const chained = await copy(chainShop.id, 'WITHDRAWN');
    await remove(admin, chained.id).expect(200);
    await restore(admin, chained.id).expect(200);
    expect((await facts(chained.id)).status).toBe('WITHDRAWN');
    // Its seller puts it back online (« Remettre en ligne », whose photo rule is 04-07's): only the status matters here.
    await prisma.listing.update({ where: { id: chained.id }, data: { status: 'PUBLISHED' } });
    expect((await facts(chained.id)).status).toBe('PUBLISHED');
    const SECOND_REASON = 'prix sans rapport avec le livre';
    await remove(admin, chained.id, SECOND_REASON).expect(200);
    const shelf = (await http().get(`/v1/seller/listings/${chained.id}`).set('Cookie', chainSeller.cookie).expect(200)).body as { removal: { reason: string } | null };
    expect(shelf.removal?.reason).toBe(SECOND_REASON);
    expect((await restore(admin, chained.id).expect(200)).body).toEqual({ id: chained.id, status: 'PUBLISHED' });

    // A suspended shop (10-03) keeps its restored copy hidden.
    const suspendedCopy = await copy(shop.id);
    await remove(admin, suspendedCopy.id).expect(200);
    await http().post(`/v1/admin/shops/${shop.id}/suspend`).set('Cookie', admin.cookie).send({ reason: 'vend des copies piratées' }).expect(200);
    await restore(admin, suspendedCopy.id).expect(200);
    expect((await facts(suspendedCopy.id)).status).toBe('PUBLISHED');
    const searched = ((await http().get('/v1/search').query({ q: suspendedCopy.word }).expect(200)).body.items as Array<{ slug: string }>).some((i) => i.slug === suspendedCopy.bookSlug);
    expect(searched).toBe(false);
  });

  it('active hold survives removal', async () => {
    const { shop } = await seller('hold');
    const c = await copy(shop.id, 'PUBLISHED', 3);
    const holderRef = `checkout-${randomUUID()}`;
    const held = await app.get(StockHolds).reserve({ holderRef, idempotencyKey: randomUUID(), lines: [{ listingId: c.id, quantity: 1 }] });
    expect(held.ok).toBe(true);
    const before = await facts(c.id);
    expect(before.reservedQuantity).toBe(1);
    const movements = await prisma.stockMovement.count({ where: { listingId: c.id } });

    await remove(admin, c.id).expect(200);
    const after = await facts(c.id);
    expect(after).toEqual({ ...before, status: 'REMOVED' });
    expect(await prisma.stockReservation.count({ where: { listingId: c.id, status: 'ACTIVE' } })).toBe(1);
    // No stock movement for the removal: stock is not moderation's.
    expect(await prisma.stockMovement.count({ where: { listingId: c.id } })).toBe(movements);

    // The hold keeps working: the paid order's sale completes on the removed copy (review round 2, P3-4).
    const sold = await prisma.$transaction((tx) => app.get(StockHolds).convertHolderToSaleIn(tx, holderRef));
    expect(sold.ok).toBe(true);
    expect(await facts(c.id)).toEqual({ ...after, quantity: after.quantity - 1, reservedQuantity: 0 });
    expect(await prisma.stockReservation.count({ where: { listingId: c.id, status: 'ACTIVE' } })).toBe(0);

    // A new checkout or a cart never takes a removed copy (review round 2, P3-3).
    const again = await app.get(StockHolds).reserve({ holderRef: `checkout-${randomUUID()}`, idempotencyKey: randomUUID(), lines: [{ listingId: c.id, quantity: 1 }] });
    expect(again).toEqual({ ok: false, unavailable: [c.id] });
    // cart.service put: a removed copy is not public, so `COPY_UNAVAILABLE` (409), nothing added (review round 3 P3).
    const put = await http().put(`/v1/cart/items/${c.id}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(409);
    expect(put.body.error.code).toBe('COPY_UNAVAILABLE');
    await http().delete('/v1/cart').set('Cookie', reader.cookie);
  });

  it('double remove one line, non-admin 404', async () => {
    const { who, shop } = await seller('twice');
    const c = await copy(shop.id);

    const [first, second] = await Promise.all([remove(admin, c.id), remove(admin, c.id)]);
    expect([first.status, second.status]).toEqual([200, 200]);
    await remove(admin, c.id).expect(200);
    expect(await lines(c.id, 'LISTING_REMOVED')).toHaveLength(1);

    // Readers, sellers (its own seller included) and visitors never reach the routes: admin routes
    // answer 404 to anyone who is not a confirmed ADMIN, signed out included (story 10-07).
    for (const who_ of [reader, who]) {
      await list(who_).expect(404);
      await remove(who_, c.id).expect(404);
      await restore(who_, c.id, 'remis en vente par erreur').expect(404);
    }
    await list(null).expect(404);
    await remove(null, c.id).expect(404);
    expect((await facts(c.id)).status).toBe('REMOVED');

    // The reason is 5 to 300 characters; an unknown or malformed id is 404.
    expect(code(await restore(admin, c.id, 'ok').expect(400))).toBe('VALIDATION_FAILED');
    expect(code(await remove(admin, c.id, 'x'.repeat(301)).expect(400))).toBe('VALIDATION_FAILED');
    expect(code(await remove(admin, randomUUID()).expect(404))).toBe('LISTING_NOT_FOUND');
    expect(code(await remove(admin, 'not-a-uuid').expect(404))).toBe('LISTING_NOT_FOUND');
    expect(code(await list(admin, { cursor: 'nope' }).expect(400))).toBe('INVALID_CURSOR');
  });

  it('an empty search lists the newest published copies, 20 a page, by shop', async () => {
    const { shop } = await seller('paged');
    const copies: Copy[] = [];
    for (let i = 0; i < 21; i++) copies.push(await copy(shop.id));
    // « En ligne » lists PUBLISHED copies only: a WITHDRAWN or DRAFT copy of the shop never appears (review round 4).
    const withdrawn = await copy(shop.id, 'WITHDRAWN');
    const draft = await copy(shop.id, 'DRAFT');
    const first = (await list(admin, { shop: shop.id }).expect(200)).body as { items: Array<{ id: string }>; nextCursor: string | null };
    expect(first.items).toHaveLength(20);
    expect(first.nextCursor).not.toBeNull();
    const second = (await list(admin, { shop: shop.id, cursor: first.nextCursor! }).expect(200)).body as { items: Array<{ id: string }>; nextCursor: string | null };
    expect(second.items).toHaveLength(1);
    expect(second.nextCursor).toBeNull();
    // Every copy once, newest first.
    const seen = [...first.items, ...second.items].map((row) => row.id);
    expect(new Set(seen)).toEqual(new Set(copies.map((c) => c.id)));
    expect(seen).not.toContain(withdrawn.id);
    expect(seen).not.toContain(draft.id);
    const created = await prisma.listing.findMany({ where: { id: { in: seen } }, select: { id: true, createdAt: true } });
    const at = new Map(created.map((row) => [row.id, row.createdAt.getTime()]));
    expect(seen.map((id) => at.get(id)!)).toEqual([...seen.map((id) => at.get(id)!)].sort((a, b) => b - a));
  });
});
