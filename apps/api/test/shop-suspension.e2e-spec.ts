import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { HomeService } from '../src/catalog/home.service.js';
import { configureApp } from '../src/app.setup.js';
import { type MailMessage, MailSender } from '../src/common/mail/mail-sender.js';
import type { UserRole } from '../src/identity/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cookieHeader } from './identity/account-email-helpers.js';
import { proveSecondFactor } from './fixtures/second-factor.js';
import { createWork } from './fixtures/works.js';
import { TERMS_VERSION } from '../src/identity/public/index.js';

/** This file's own prefix: users, shops and books it creates start with it and are deleted by it. */
const PREFIX = 'e2e-suspend-';
const PASS = 'lecture8';
const email = (label: string) => `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
const freshPhone = () => `+2376${String(Math.floor(Math.random() * 1e8)).padStart(8, '0').replace(/(0000|9999)$/, '1234')}`;
/** Letters only: a word the search reads as one token, unique to a test. */
const word = () => Array.from({ length: 8 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('');

const PROFILE = {
  tagline: 'Librairie de quartier : littérature africaine, jeunesse et nouveautés.',
  address: 'Rue 1.839, en face de la pharmacie',
  specialities: ['LITTERATURE_AFRICAINE'],
  activityType: 'SHOP_WITH_PREMISES',
};
const PIRATED = 'vend des copies piratées';
const PROVIDED = 'pièces fournies';

/** No account email leaves the test (approval and deletion tell the owner). */
class SilentMail extends MailSender {
  send(_message: MailMessage): Promise<void> {
    return Promise.resolve();
  }
}

type Account = { id: string; cookie: string; phone: string };
type Shop = { id: string; slug: string; name: string };
type Copy = { id: string; bookSlug: string; title: string };

describe('suspend a shop (story 10-03): the owner suspends and reinstates, the shop leaves every public read', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  let admin: Account;
  /** Accounts deleted here: anonymised, their email no longer carries the prefix. */
  const deletedIds: string[] = [];

  async function account(label: string, role: UserRole = 'READER', name = `Aïcha Ndongo ${label}`): Promise<Account> {
    const address = email(label);
    const res = await http().post('/v1/auth/register').send({ name, email: address, password: PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
    const user = await prisma.user.update({ where: { email: address }, data: { role, emailVerifiedAt: new Date() } });
    const phone = freshPhone();
    const at = new Date();
    await prisma.phoneVerification.create({
      data: { userId: user.id, phoneE164: phone, codeHash: 'a'.repeat(64), createdAt: at, expiresAt: at, consumedAt: at, verifiedAt: at },
    });
    // An ADMIN here has given the second factor (story 10-07): this file tests suspension, not the gate.
    if (role === 'ADMIN') await proveSecondFactor(prisma, user.id);
    return { id: user.id, cookie: cookieHeader(res), phone };
  }

  /** `owner` applies with a complete profile and sends it: a PENDING shop. */
  async function applied(owner: Account, name: string): Promise<Shop> {
    const created = await http()
      .post('/v1/shop-application')
      .set('Cookie', owner.cookie)
      .send({ ...PROFILE, name, city: 'YAOUNDE', district: 'Bastos' })
      .expect(201);
    await http().post('/v1/shop-application/submit').set('Cookie', owner.cookie).send({ phone: owner.phone }).expect(200);
    const id = created.body.id as string;
    const { slug } = await prisma.store.findUniqueOrThrow({ where: { id }, select: { slug: true } });
    return { id, slug, name };
  }

  /** An approved shop of a new seller (approved by `admin`). */
  async function seller(label: string, name = `${PREFIX}${label} ${word()}`): Promise<{ who: Account; shop: Shop }> {
    const who = await account(label, 'READER', `Aïcha Ndongo ${label}`);
    const shop = await applied(who, name);
    await http().post(`/v1/admin/shop-applications/${shop.id}/approve`).set('Cookie', admin.cookie).send({}).expect(200);
    return { who, shop };
  }

  /** A published copy (in stock) of a new work whose title holds a word of its own, at `storeId`. */
  async function copy(storeId: string, status: 'PUBLISHED' | 'DRAFT' = 'PUBLISHED'): Promise<Copy> {
    const title = `Kalabanda ${word()}`;
    const book = await createWork(prisma, { slug: `${PREFIX}${randomUUID().slice(0, 8)}`, title, author: 'Mongo Beti' });
    const listing = await prisma.listing.create({
      data: {
        bookId: book.id,
        editionId: book.editionId,
        storeId,
        priceXaf: 2500,
        condition: 'VERY_GOOD',
        quantity: 2,
        status,
        ...(status === 'PUBLISHED' ? { publishedAt: new Date() } : {}),
      },
    });
    return { id: listing.id, bookSlug: book.slug, title };
  }

  const suspend = (who: Account | null, id: string, reason: unknown = PIRATED) => {
    const req = http().post(`/v1/admin/shops/${id}/suspend`);
    return (who ? req.set('Cookie', who.cookie) : req).send({ reason });
  };
  const reinstate = (who: Account | null, id: string, reason: unknown = PROVIDED) => {
    const req = http().post(`/v1/admin/shops/${id}/reinstate`);
    return (who ? req.set('Cookie', who.cookie) : req).send({ reason });
  };
  const list = (who: Account | null, query: Record<string, string> = {}) => {
    const req = http().get('/v1/admin/shops').query(query);
    return who ? req.set('Cookie', who.cookie) : req;
  };
  const lines = (shopId: string, action: string) => prisma.auditEntry.findMany({ where: { subjectId: shopId, action }, orderBy: { createdAt: 'asc' } });
  const statusOf = async (shopId: string) => (await prisma.store.findUniqueOrThrow({ where: { id: shopId }, select: { status: true } })).status;

  /**
   * What a visitor sees of `shop` and its copies: the search, the live search's suggestions, each
   * book page, the stores list, the storefront. Each is read fresh from the API (the HTTP caches on
   * the way are bounded in the plan's Decisions, review P2).
   */
  async function visible(shop: Shop, copies: Copy[]) {
    const searched = await Promise.all(
      copies.map(async (c) => {
        const res = await http().get('/v1/search').query({ q: c.title.split(' ')[1] }).expect(200);
        return (res.body.items as Array<{ slug: string }>).some((item) => item.slug === c.bookSlug);
      }),
    );
    const suggested = await Promise.all(
      copies.map(async (c) => {
        const res = await http().get('/v1/search/suggest').query({ q: c.title.split(' ')[1] }).expect(200);
        return (res.body.items as Array<{ slug: string }>).some((item) => item.slug === c.bookSlug);
      }),
    );
    const offered = await Promise.all(
      copies.map(async (c) => {
        const res = await http().get(`/v1/books/${c.bookSlug}`);
        return res.status === 200 && (res.body.offers as Array<{ listingId: string }>).some((offer) => offer.listingId === c.id);
      }),
    );
    const stores = (await http().get('/v1/stores').expect(200)).body.items as Array<{ slug: string }>;
    const storefront = (await http().get(`/v1/stores/${shop.slug}`)).status;
    // The sitemap's shops, read from just before this shop's slug (review 2, P3).
    const sitemap = (await http().get('/v1/sitemap/stores').query({ cursor: shop.slug.slice(0, -1) }).expect(200)).body.items as Array<{ slug: string }>;
    return { searched, suggested, offered, listed: stores.some((s) => s.slug === shop.slug), storefront, sitemapped: sitemap.some((s) => s.slug === shop.slug) };
  }

  async function cleanUp(): Promise<void> {
    const users = await prisma.user.findMany({ where: { email: { startsWith: PREFIX } }, select: { id: true } });
    const userIds = [...users.map((u) => u.id), ...deletedIds];
    const shops = await prisma.store.findMany({ where: { OR: [{ ownerId: { in: userIds } }, { slug: { startsWith: PREFIX } }] }, select: { id: true } });
    const shopIds = shops.map((s) => s.id);
    const books = await prisma.book.findMany({ where: { slug: { startsWith: PREFIX } }, select: { id: true } });
    await prisma.auditEntry.deleteMany({ where: { subjectId: { in: [...shopIds, ...userIds] } } });
    await prisma.listing.deleteMany({ where: { storeId: { in: shopIds } } });
    await prisma.bookEdition.deleteMany({ where: { bookId: { in: books.map((b) => b.id) } } });
    await prisma.book.deleteMany({ where: { id: { in: books.map((b) => b.id) } } });
    await prisma.store.deleteMany({ where: { id: { in: shopIds } } });
    await prisma.phoneVerification.deleteMany({ where: { userId: { in: userIds } } });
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
    admin = await account('admin', 'ADMIN', 'Landry Admin');
  });

  afterAll(async () => {
    await cleanUp();
    await app.close();
  });

  it('suspended shop leaves search, book page, list and storefront', async () => {
    const { shop } = await seller('feuillets');
    const copies = [await copy(shop.id), await copy(shop.id), await copy(shop.id)];
    expect(await visible(shop, copies)).toEqual({ searched: [true, true, true], suggested: [true, true, true], offered: [true, true, true], listed: true, storefront: 200, sitemapped: true });

    const res = await suspend(admin, shop.id).expect(200);
    expect(res.body).toMatchObject({ id: shop.id, status: 'SUSPENDED' });
    expect(await statusOf(shop.id)).toBe('SUSPENDED');
    const suspended = await lines(shop.id, 'SHOP_SUSPENDED');
    expect(suspended).toHaveLength(1);
    expect(suspended[0]).toMatchObject({ actorId: admin.id, subjectType: 'Store', reason: PIRATED, before: { status: 'APPROVED' }, after: { status: 'SUSPENDED' } });

    expect(await visible(shop, copies)).toEqual({ searched: [false, false, false], suggested: [false, false, false], offered: [false, false, false], listed: false, storefront: 404, sitemapped: false });
    // The home as computed now (its 60 s memo aside, bounded in the Decisions) names neither the shop nor its books.
    const home = JSON.stringify(await app.get(HomeService).home());
    expect(home).not.toContain(shop.slug);
    for (const c of copies) expect(home).not.toContain(c.bookSlug);
  });

  it('owner writes refused', async () => {
    const { who, shop } = await seller('writes');
    const published = await copy(shop.id);
    const draft = await copy(shop.id, 'DRAFT');
    await suspend(admin, shop.id).expect(200);

    const code = (res: request.Response) => (res.body as { error: { code: string } }).error.code;
    const refused = await http().post(`/v1/seller/listings/${draft.id}/publish`).set('Cookie', who.cookie).expect(403);
    expect(code(refused)).toBe('SHOP_NOT_APPROVED');
    // The words say the shop is suspended, not waiting for its approval (review P3).
    expect((refused.body as { error: { message: string } }).error.message).toMatch(/suspendue/);
    expect(code(await http().post(`/v1/seller/listings/${published.id}/withdraw`).set('Cookie', who.cookie).expect(403))).toBe('SHOP_NOT_APPROVED');
    expect(
      code(
        await http()
          .post(`/v1/seller/listings/${published.id}/stock-movements`)
          .set('Cookie', who.cookie)
          .send({ delta: 1, expectedQuantity: 2, reason: 'RESTOCK_RECEIVED' })
          .expect(403),
      ),
    ).toBe('SHOP_NOT_APPROVED');
    expect(code(await http().patch('/v1/seller/store').set('Cookie', who.cookie).send({ changes: { hours: 'Lun – sam · 9 h – 19 h' } }).expect(403))).toBe('SHOP_NOT_APPROVED');
    // A new copy, even a draft (review 2, P3).
    expect(
      code(
        await http()
          .post('/v1/seller/listings')
          .set('Cookie', who.cookie)
          .send({ book: { title: `Kalabanda ${word()}`, author: 'Mongo Beti' }, condition: 'GOOD', priceXaf: 2500, publish: false })
          .expect(403),
      ),
    ).toBe('SHOP_NOT_APPROVED');
    expect(await prisma.listing.count({ where: { storeId: shop.id } })).toBe(2);
    // Nothing changed.
    expect(await prisma.listing.findMany({ where: { storeId: shop.id }, select: { id: true, status: true, quantity: true }, orderBy: { status: 'asc' } })).toEqual(
      expect.arrayContaining([
        { id: published.id, status: 'PUBLISHED', quantity: 2 },
        { id: draft.id, status: 'DRAFT', quantity: 2 },
      ]),
    );
    expect((await prisma.store.findUniqueOrThrow({ where: { id: shop.id }, select: { hours: true } })).hours).toBeNull();

    // « Mes livres » and « Vos colis » stay readable, and the seller reads why and since when.
    const mine = await http().get('/v1/seller/listings').set('Cookie', who.cookie).expect(200);
    expect(JSON.stringify(mine.body)).toContain(published.id);
    expect((await http().get('/v1/seller/orders').set('Cookie', who.cookie).expect(200)).body).toMatchObject({ counts: { toAccept: 0, toPrepare: 0 } });
    expect((await http().get('/v1/seller/orders/count').set('Cookie', who.cookie).expect(200)).body).toMatchObject({ toAccept: 0, toPrepare: 0 });
    const why = await http().get('/v1/seller/store/suspension').set('Cookie', who.cookie).expect(200);
    expect(why.body).toEqual({ since: expect.any(String), reason: PIRATED });
    expect(Number.isNaN(Date.parse(why.body.since as string))).toBe(false);
  });

  it('a shop not suspended has no suspension to read (404 NOT_SUSPENDED)', async () => {
    const { who } = await seller('fine');
    expect((await http().get('/v1/seller/store/suspension').set('Cookie', who.cookie).expect(404)).body.error.code).toBe('NOT_SUSPENDED');
  });

  it('reinstated shop shows again', async () => {
    const { who, shop } = await seller('back');
    const copies = [await copy(shop.id)];
    await suspend(admin, shop.id).expect(200);
    const res = await reinstate(admin, shop.id).expect(200);
    expect(res.body).toMatchObject({ id: shop.id, status: 'APPROVED', suspendedAt: null });
    expect(await statusOf(shop.id)).toBe('APPROVED');
    const back = await lines(shop.id, 'SHOP_REINSTATED');
    expect(back).toHaveLength(1);
    expect(back[0]).toMatchObject({ actorId: admin.id, reason: PROVIDED, before: { status: 'SUSPENDED' }, after: { status: 'APPROVED' } });
    expect(await visible(shop, copies)).toEqual({ searched: [true], suggested: [true], offered: [true], listed: true, storefront: 200, sitemapped: true });
    // Reinstating again: the same state, no new line.
    await reinstate(admin, shop.id).expect(200);
    expect(await lines(shop.id, 'SHOP_REINSTATED')).toHaveLength(1);

    // Suspended again for another reason: the seller reads the new one, never the first (review 2, P3).
    const again = 'stock fictif signalé deux fois';
    await suspend(admin, shop.id, again).expect(200);
    expect((await http().get('/v1/seller/store/suspension').set('Cookie', who.cookie).expect(200)).body).toMatchObject({ reason: again });
  });

  it('pending shop and short reason refused', async () => {
    const pendingOwner = await account('pending');
    const pending = await applied(pendingOwner, `${PREFIX}pending ${word()}`);
    expect((await suspend(admin, pending.id).expect(409)).body.error.code).toBe('SHOP_NOT_SUSPENDABLE');
    expect((await reinstate(admin, pending.id).expect(409)).body.error.code).toBe('SHOP_NOT_SUSPENDABLE');

    const refusedOwner = await account('refused');
    const refused = await applied(refusedOwner, `${PREFIX}refused ${word()}`);
    await http().post(`/v1/admin/shop-applications/${refused.id}/refuse`).set('Cookie', admin.cookie).send({ reason: 'Le RCCM est illisible sur la photo.' }).expect(200);
    expect((await suspend(admin, refused.id).expect(409)).body.error.code).toBe('SHOP_NOT_SUSPENDABLE');
    expect(await statusOf(pending.id)).toBe('PENDING');
    expect(await statusOf(refused.id)).toBe('REFUSED');

    const { shop } = await seller('short');
    // `undefined` would be the helper's default reason: a missing one is sent as `{}` below.
    for (const reason of ['abcd', '    abcd   ', 'x'.repeat(301), 42, null, 'vend\u200b des copies'])
      expect((await suspend(admin, shop.id, reason).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    expect((await http().post(`/v1/admin/shops/${shop.id}/suspend`).set('Cookie', admin.cookie).send({}).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    expect(await statusOf(shop.id)).toBe('APPROVED');
    expect(await lines(shop.id, 'SHOP_SUSPENDED')).toHaveLength(0);

    expect((await suspend(admin, randomUUID()).expect(404)).body.error.code).toBe('SHOP_NOT_FOUND');
    expect((await suspend(admin, 'pas-un-id').expect(404)).body.error.code).toBe('SHOP_NOT_FOUND');
    expect((await reinstate(admin, randomUUID()).expect(404)).body.error.code).toBe('SHOP_NOT_FOUND');
  });

  it('double suspend writes one line', async () => {
    const { shop } = await seller('twice');
    await copy(shop.id);
    const [a, b] = await Promise.all([suspend(admin, shop.id), suspend(admin, shop.id)]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(await statusOf(shop.id)).toBe('SUSPENDED');
    expect(await lines(shop.id, 'SHOP_SUSPENDED')).toHaveLength(1);
    // And once more, later: the same state, no new line, the first date kept.
    const { suspendedAt } = await prisma.store.findUniqueOrThrow({ where: { id: shop.id }, select: { suspendedAt: true } });
    await suspend(admin, shop.id, 'une autre raison encore').expect(200);
    expect(await lines(shop.id, 'SHOP_SUSPENDED')).toHaveLength(1);
    expect((await prisma.store.findUniqueOrThrow({ where: { id: shop.id }, select: { suspendedAt: true } })).suspendedAt).toEqual(suspendedAt);
  });

  it('reader, seller and signed out get 404: the guichet is not there for them (story 10-07)', async () => {
    const { who: sellerAccount, shop } = await seller('roles');
    const reader = await account('reader');
    for (const who of [reader, sellerAccount, null]) {
      expect((await list(who).expect(404)).body.error.code).toBe('NOT_FOUND');
      expect((await suspend(who, shop.id).expect(404)).body.error.code).toBe('NOT_FOUND');
      expect((await reinstate(who, shop.id).expect(404)).body.error.code).toBe('NOT_FOUND');
    }
    expect(await statusOf(shop.id)).toBe('APPROVED');
    expect(await prisma.auditEntry.count({ where: { subjectId: shop.id, action: { in: ['SHOP_SUSPENDED', 'SHOP_REINSTATED'] } } })).toBe(0);
  });

  it('the guichet lists approved and suspended shops: search, status, owner first name and initial, copies; never phone or email', async () => {
    const tag = word();
    const { who, shop } = await seller('baobab', `${PREFIX}Librairie Le Baobab ${tag}`);
    await prisma.user.update({ where: { id: who.id }, data: { name: 'Aïcha Ndongo' } });
    await copy(shop.id);
    await copy(shop.id);
    await copy(shop.id, 'DRAFT');
    const { shop: other } = await seller('other', `${PREFIX}Page 237 ${tag}`);
    await suspend(admin, other.id).expect(200);
    const pendingOwner = await account('listpending');
    await applied(pendingOwner, `${PREFIX}Baobab en attente ${tag}`);

    const found = await list(admin, { q: `baob` }).expect(200);
    const rows = (found.body.items as Array<Record<string, unknown>>).filter((row) => String(row.name).endsWith(tag));
    expect(rows).toEqual([
      {
        id: shop.id,
        name: shop.name,
        slug: shop.slug,
        city: 'YAOUNDE',
        district: 'Bastos',
        owner: 'Aïcha N.',
        status: 'APPROVED',
        publishedCount: 2,
        suspendedAt: null,
      },
    ]);
    const text = JSON.stringify(found.body);
    expect(text).not.toContain(who.phone);
    expect(text).not.toContain('@example.com');

    const byTag = async (status?: string) =>
      ((await list(admin, { q: tag, ...(status ? { status } : {}) }).expect(200)).body.items as Array<{ id: string; status: string; suspendedAt: string | null }>).map((row) => row.id);
    expect((await byTag()).sort()).toEqual([shop.id, other.id].sort());
    expect(await byTag('suspended')).toEqual([other.id]);
    expect(await byTag('approved')).toEqual([shop.id]);
    const refused: Array<Record<string, string>> = [{ status: 'pending' }, { q: 'x'.repeat(81) }, { cursor: 'nope' }, { unknown: '1' }];
    for (const query of refused)
      expect((await list(admin, query).expect(400)).body.error.code).toMatch(/VALIDATION_FAILED|INVALID_CURSOR/);
  });

  it('the guichet list pages with a cursor, in name order', async () => {
    const tag = word();
    const made: string[] = [];
    for (const n of [1, 2, 3]) made.push((await seller(`page${n}`, `${PREFIX}Page ${n} ${tag}`)).shop.id);
    const first = await list(admin, { q: tag, limit: '2' }).expect(200);
    expect((first.body.items as Array<{ id: string }>).map((r) => r.id)).toEqual(made.slice(0, 2));
    expect(typeof first.body.nextCursor).toBe('string');
    const second = await list(admin, { q: tag, limit: '2', cursor: first.body.nextCursor as string }).expect(200);
    expect((second.body.items as Array<{ id: string }>).map((r) => r.id)).toEqual([made[2]]);
    expect(second.body.nextCursor).toBeNull();
  });

  it('a paused shop suspended then reinstated is paused again; « Reprendre » is refused while suspended', async () => {
    const { who, shop } = await seller('paused');
    const today = new Date(new Date().toISOString().slice(0, 10));
    const later = new Date(today.getTime() + 5 * 86_400_000);
    await prisma.store.update({ where: { id: shop.id }, data: { ordersPausedFrom: today, ordersPausedUntil: later, ordersPausedNote: 'Inventaire' } });

    await suspend(admin, shop.id).expect(200);
    expect((await http().put('/v1/seller/delivery/pause').set('Cookie', who.cookie).send({ pause: null }).expect(403)).body.error.code).toBe('SHOP_NOT_APPROVED');
    await reinstate(admin, shop.id).expect(200);
    expect(await prisma.store.findUniqueOrThrow({ where: { id: shop.id }, select: { status: true, ordersPausedFrom: true, ordersPausedUntil: true, ordersPausedNote: true } })).toEqual({
      status: 'APPROVED',
      ordersPausedFrom: today,
      ordersPausedUntil: later,
      ordersPausedNote: 'Inventaire',
    });
  });

  it('a suspended shop keeps its number: no other shop is approved with it, and reinstating never clashes', async () => {
    const { who, shop } = await seller('number');
    await suspend(admin, shop.id).expect(200);
    // Another account verifies the same number and applies with it: refused, the number is still held.
    const other = await account('samephone');
    const at = new Date();
    await prisma.phoneVerification.create({
      data: { userId: other.id, phoneE164: who.phone, codeHash: 'b'.repeat(64), createdAt: at, expiresAt: at, consumedAt: at, verifiedAt: at },
    });
    await http()
      .post('/v1/shop-application')
      .set('Cookie', other.cookie)
      .send({ ...PROFILE, name: `${PREFIX}copie ${word()}`, city: 'YAOUNDE', district: 'Bastos' })
      .expect(201);
    const sent = await http().post('/v1/shop-application/submit').set('Cookie', other.cookie).send({ phone: who.phone }).expect(409);
    expect(sent.body.error.code).toBe('PHONE_IN_USE');
    await reinstate(admin, shop.id).expect(200);
  });

  it('an owner who deletes his account leaves his suspended shop suspended, as an approved one stays', async () => {
    const { who, shop } = await seller('gone');
    await suspend(admin, shop.id).expect(200);
    deletedIds.push(who.id);
    await http().delete('/v1/me').set('Cookie', who.cookie).send({ confirmation: 'SUPPRIMER', current: PASS }).expect(204);
    expect(await prisma.store.findUniqueOrThrow({ where: { id: shop.id }, select: { status: true, phone: true } })).toEqual({ status: 'SUSPENDED', phone: who.phone });
  });
});
