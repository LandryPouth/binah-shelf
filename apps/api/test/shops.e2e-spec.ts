import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { BooksService } from '../src/catalog/books.service.js';
import { HOME_MAX_AGE_S } from '../src/catalog/home.service.js';
import type { UserRole } from '../src/identity/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

/** This file's own prefix: users, shops and books it creates start with it and are deleted by it. */
const PREFIX = 'e2e-shops-';
const READER_PASS = 'lecture8';
const email = (label: string) => `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
/** A Cameroon mobile number of its own per account (`+2376…`), never one the dev sender refuses. */
const freshPhone = () => `+2376${String(Math.floor(Math.random() * 1e8)).padStart(8, '0').replace(/(0000|9999)$/, '1234')}`;

/** The `name=value` pairs a response sets, ready to send back as a `Cookie` header. */
function cookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown;
  const list = Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  return list.map((c) => c.split(';')[0]).join('; ');
}

type Application = { id: string; slug: string | null; name: string; city: string; district: string; status: string };

describe('shops (story 03-01): apply, approve, publish', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  /** A signed-in account: confirmed email unless said otherwise, with `role`. */
  async function account(label: string, { role = 'READER', confirmed = true }: { role?: UserRole; confirmed?: boolean } = {}) {
    const address = email(label);
    const name = `${PREFIX}${label}`;
    const res = await http().post('/v1/auth/register').send({ name, email: address, password: READER_PASS }).expect(201);
    const user = await prisma.user.update({
      where: { email: address },
      data: { role, ...(confirmed && { emailVerifiedAt: new Date() }) },
    });
    const cookie = cookieHeader(res);
    // Story 03-02: an application needs its number verified; each account has one, verified now.
    const phone = freshPhone();
    await verify(user.id, phone);
    phones.set(cookie, phone);
    return { id: user.id, name, cookie, phone };
  }

  /** A verification of `phone` by `userId`, `at` (now by default), as the WhatsApp code leaves it. */
  const verify = (userId: string, phone: string, at = new Date()) =>
    prisma.phoneVerification.create({
      data: { userId, phoneE164: phone, codeHash: 'a'.repeat(64), createdAt: at, expiresAt: at, consumedAt: at, verifiedAt: at },
    });
  /** Each account's verified number, by its cookie: `apply` sends it unless the body names one. */
  const phones = new Map<string, string>();

  /** A shop name unique to this run, so slugs never clash with a previous run's leftovers. */
  const shopName = (label: string) => `${PREFIX}${label} ${randomUUID().slice(0, 6)}`;

  const apply = (cookie: string, body: Record<string, unknown>) =>
    http().post('/v1/shop-application').set('Cookie', cookie).send({ phone: phones.get(cookie), ...body });

  /** The slug stored for a shop: the applicant is not told it before approval. */
  const storedSlug = async (id: string) => (await prisma.store.findUniqueOrThrow({ where: { id }, select: { slug: true } })).slug;

  async function cleanUp(): Promise<void> {
    const shops = await prisma.store.findMany({
      where: { OR: [{ slug: { startsWith: PREFIX } }, { owner: { email: { startsWith: PREFIX } } }] },
      select: { id: true },
    });
    const shopIds = shops.map((s) => s.id);
    await prisma.auditEntry.deleteMany({ where: { subjectId: { in: shopIds } } });
    await prisma.listing.deleteMany({ where: { OR: [{ storeId: { in: shopIds } }, { book: { slug: { startsWith: PREFIX } } }] } });
    await prisma.book.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.store.deleteMany({ where: { id: { in: shopIds } } });
    const users = await prisma.user.findMany({ where: { email: { startsWith: PREFIX } }, select: { id: true } });
    const userIds = users.map((u) => u.id);
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    await cleanUp();
  });

  afterAll(async () => {
    await cleanUp();
    await app.close();
  });

  it('a reader applies once; a second application is 409', async () => {
    const reader = await account('applicant');
    await http().get('/v1/shop-application').set('Cookie', reader.cookie).expect(404).expect((res) => {
      expect(res.body.error.code).toBe('NO_APPLICATION');
    });

    const res = await apply(reader.cookie, { name: '  Page   Neuve  ', city: 'YAOUNDE', district: ' Bastos ' }).expect(201);
    const sent = res.body as Application;
    // The slug comes from the name; another run's or test's « page-neuve » gets a suffix.
    expect(sent).toMatchObject({ name: 'Page Neuve', city: 'YAOUNDE', district: 'Bastos', status: 'PENDING' });
    // While pending the applicant is not told the slug: a suffix would reveal another shop.
    expect(sent.slug).toBeNull();
    const row = await prisma.store.findUniqueOrThrow({ where: { id: sent.id } });
    expect(row.slug).toMatch(/^page-neuve(-[0-9]+)?$/);
    expect(row).toMatchObject({ ownerId: reader.id, status: 'PENDING', reviewedAt: null, phone: reader.phone });
    expect(row.submittedAt).toBeInstanceOf(Date);

    const mine = await http().get('/v1/shop-application').set('Cookie', reader.cookie).expect(200);
    expect(mine.body).toMatchObject({ id: sent.id, status: 'PENDING', slug: null });

    const again = await apply(reader.cookie, { name: 'Autre Boutique', city: 'DOUALA', district: 'Akwa' }).expect(409);
    expect(again.body.error.code).toBe('APPLICATION_EXISTS');
    expect(await prisma.store.count({ where: { ownerId: reader.id } })).toBe(1);

    // Signed out: 401, nothing created.
    await http().post('/v1/shop-application').send({ name: 'Anonyme', city: 'YAOUNDE', district: 'Bastos' }).expect(401);
    await http().get('/v1/shop-application').expect(401);
  });

  it('a name clash gets the next free suffix', async () => {
    const name = shopName('Doublon');
    const first = await apply((await account('first')).cookie, { name, city: 'YAOUNDE', district: 'Essos' }).expect(201);
    const second = await apply((await account('second')).cookie, { name, city: 'DOUALA', district: 'Akwa' }).expect(201);
    expect(await storedSlug(second.body.id)).toBe(`${await storedSlug(first.body.id)}-2`);
    // Neither applicant is told: the second's suffix would reveal the first, still pending.
    expect(JSON.stringify(second.body)).not.toContain(await storedSlug(first.body.id));
    expect([first.body.slug, second.body.slug]).toEqual([null, null]);
  });

  it('the body names only name, city, district and phone; a name with no letter is refused', async () => {
    const reader = await account('hostile');
    const other = await account('victim');
    for (const extra of [{ ownerId: other.id }, { status: 'APPROVED' }, { slug: 'choisi' }]) {
      const res = await apply(reader.cookie, { name: shopName('Pipe'), city: 'YAOUNDE', district: 'Bastos', ...extra }).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
    // No Latin letter or digit, so no slug: the message says which letters count.
    for (const name of ['!!!', 'Βιβλία', '书店']) {
      const empty = await apply(reader.cookie, { name, city: 'YAOUNDE', district: 'Bastos' }).expect(400);
      expect(empty.body.error.code).toBe('INVALID_SHOP_NAME');
      expect(empty.body.error.message).toMatch(/lettre latine .* ou un chiffre/);
    }
    // A control or format character (NUL, zero-width, bidi override) is refused, never a 500.
    for (const [body, fields] of [
      [{ name: 'Page\u0000Neuve', city: 'YAOUNDE', district: 'Bastos' }, ['name']],
      [{ name: 'Page\u202eNeuve', city: 'YAOUNDE', district: 'Bas\u200btos' }, ['name', 'district']],
      [{ name: 'Page Neuve', city: 'YAOUNDE', district: '\u2066Bastos\u001b' }, ['district']],
    ] as const) {
      const hidden = await apply(reader.cookie, body).expect(400);
      expect(hidden.body.error.code).toBe('INVALID_SHOP_TEXT');
      expect(hidden.body.error.message).toMatch(/caractère invisible ou de contrôle/);
      expect(hidden.body.error.details.map((d: { field: string }) => d.field)).toEqual(fields);
    }
    for (const bad of [
      { name: '', city: 'YAOUNDE', district: 'Bastos' },
      { name: 'x'.repeat(81), city: 'YAOUNDE', district: 'Bastos' },
      { name: 'Ailleurs', city: 'GAROUA', district: 'Bastos' },
      { name: 'Sans quartier', city: 'YAOUNDE', district: '   ' },
    ])
      await apply(reader.cookie, bad).expect(400);
    expect(await prisma.store.count({ where: { ownerId: { in: [reader.id, other.id] } } })).toBe(0);
  });

  it('two applications at once from one account: one shop, the other 409', async () => {
    const reader = await account('twice');
    const [a, b] = await Promise.all([
      apply(reader.cookie, { name: shopName('Premier'), city: 'YAOUNDE', district: 'Bastos' }),
      apply(reader.cookie, { name: shopName('Second'), city: 'DOUALA', district: 'Akwa' }),
    ]);
    expect([a.status, b.status].sort((x, y) => x - y)).toEqual([201, 409]);
    expect([a, b].find((r) => r.status === 409)!.body.error.code).toBe('APPLICATION_EXISTS');
    expect(await prisma.store.count({ where: { ownerId: reader.id } })).toBe(1);
  });

  it('an application needs its phone verified by its owner (story 03-02)', async () => {
    const reader = await account('phone-gate');
    const other = await account('phone-other');
    const body = (phone: string) => ({ name: shopName('Numéro'), city: 'YAOUNDE', district: 'Bastos', phone });
    const refused = async (phone: string, code: string, status = 409) => {
      const res = await apply(reader.cookie, body(phone)).expect(status);
      expect(res.body.error.code).toBe(code);
    };

    // Never verified; verified by another account; verified 31 days ago.
    const fresh = freshPhone();
    await refused(fresh, 'PHONE_NOT_VERIFIED');
    await refused(other.phone, 'PHONE_NOT_VERIFIED');
    const old = freshPhone();
    await verify(reader.id, old, new Date(Date.now() - 31 * 24 * 3600_000));
    await refused(old, 'PHONE_NOT_VERIFIED');
    // Not a Cameroon number: 400, before anything.
    await refused('+33 6 12 34 56 78', 'INVALID_PHONE', 400);
    // No phone at all: the pipe refuses it.
    const missing = await http().post('/v1/shop-application').set('Cookie', reader.cookie).send({ name: shopName('Sans'), city: 'YAOUNDE', district: 'Bastos' }).expect(400);
    expect(missing.body.error.code).toBe('VALIDATION_FAILED');
    expect(await prisma.store.count({ where: { ownerId: reader.id } })).toBe(0);

    // Verified, typed another way: accepted, stored as E.164.
    await verify(reader.id, fresh);
    const typed = `00237 ${fresh.slice(4, 5)} ${fresh.slice(5, 7)} ${fresh.slice(7, 9)} ${fresh.slice(9, 11)} ${fresh.slice(11)}`;
    const sent = await apply(reader.cookie, body(typed)).expect(201);
    expect((await prisma.store.findUniqueOrThrow({ where: { id: sent.body.id } })).phone).toBe(fresh);
    // The number is never echoed back to the web.
    expect(JSON.stringify(sent.body)).not.toContain(fresh.slice(4));
  });

  it('a number an approved shop of another account has is refused: one shop per number', async () => {
    const owner = await account('phone-owner');
    const admin = await account('phone-admin', { role: 'ADMIN' });
    const { body: shop } = (await apply(owner.cookie, { name: shopName('Première'), city: 'YAOUNDE', district: 'Bastos' }).expect(201)) as {
      body: Application;
    };
    // While the first shop is pending, another account may still verify and use it.
    const second = await account('phone-second');
    await verify(second.id, owner.phone);
    await http().post(`/v1/admin/shop-applications/${shop.id}/approve`).set('Cookie', admin.cookie).expect(200);
    const res = await apply(second.cookie, { name: shopName('Seconde'), city: 'DOUALA', district: 'Akwa', phone: owner.phone }).expect(409);
    expect(res.body.error.code).toBe('PHONE_IN_USE');
    expect(await prisma.store.count({ where: { ownerId: second.id } })).toBe(0);
  });

  it('two pending applications with one number: the second approval is 409 PHONE_IN_USE and changes nothing (review 1)', async () => {
    const admin = await account('phone-desk', { role: 'ADMIN' });
    const first = await account('phone-first');
    const second = await account('phone-again');
    await verify(second.id, first.phone);
    const one = (await apply(first.cookie, { name: shopName('Une'), city: 'YAOUNDE', district: 'Bastos' }).expect(201)).body as Application;
    const two = (await apply(second.cookie, { name: shopName('Deux'), city: 'DOUALA', district: 'Akwa', phone: first.phone }).expect(201))
      .body as Application;
    await http().post(`/v1/admin/shop-applications/${one.id}/approve`).set('Cookie', admin.cookie).expect(200);
    const res = await http().post(`/v1/admin/shop-applications/${two.id}/approve`).set('Cookie', admin.cookie).expect(409);
    expect(res.body.error.code).toBe('PHONE_IN_USE');
    expect((await prisma.store.findUniqueOrThrow({ where: { id: two.id } })).status).toBe('PENDING');
    expect((await prisma.user.findUniqueOrThrow({ where: { id: second.id } })).role).toBe('READER');
    expect(await prisma.auditEntry.count({ where: { subjectId: two.id } })).toBe(0);
  });

  it('two approvals at once of two shops with one number: one wins, the other is 409 PHONE_IN_USE (review 1)', async () => {
    const admin = await account('phone-race-desk', { role: 'ADMIN' });
    const first = await account('phone-race-a');
    const second = await account('phone-race-b');
    await verify(second.id, first.phone);
    const one = (await apply(first.cookie, { name: shopName('Course A'), city: 'YAOUNDE', district: 'Bastos' }).expect(201)).body as Application;
    const two = (await apply(second.cookie, { name: shopName('Course B'), city: 'DOUALA', district: 'Akwa', phone: first.phone }).expect(201))
      .body as Application;
    const answers = await Promise.all(
      [one.id, two.id].map((id) => http().post(`/v1/admin/shop-applications/${id}/approve`).set('Cookie', admin.cookie)),
    );
    expect(answers.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409]);
    expect(answers.find((r) => r.status === 409)!.body.error.code).toBe('PHONE_IN_USE');
    expect(await prisma.store.count({ where: { phone: first.phone, status: 'APPROVED' } })).toBe(1);
  });

  it('an unconfirmed email cannot apply', async () => {
    const reader = await account('unconfirmed', { confirmed: false });
    const res = await apply(reader.cookie, { name: shopName('Pas Confirmé'), city: 'YAOUNDE', district: 'Bastos' }).expect(403);
    expect(res.body.error.code).toBe('EMAIL_NOT_CONFIRMED');
    expect(await prisma.store.count({ where: { ownerId: reader.id } })).toBe(0);
  });

  it('a pending shop and its copies are invisible to visitors', async () => {
    const reader = await account('pending');
    const { body: shop } = (await apply(reader.cookie, { name: shopName('Invisible'), city: 'DOUALA', district: 'Akwa' }).expect(201)) as {
      body: Application;
    };
    const slug = await storedSlug(shop.id);
    // A copy in stock in the pending shop (no route makes one before epic 04): a title no other test uses.
    const title = `Inédit ${randomUUID().slice(0, 8)}`;
    const book = await prisma.book.create({ data: { slug: `${PREFIX}${randomUUID().slice(0, 8)}`, title, author: 'Plume Cachée' } });
    const copy = await prisma.listing.create({
      data: { bookId: book.id, storeId: shop.id, priceXaf: 4200, condition: 'NEW', quantity: 3, createdAt: new Date(Date.now() + 60_000) },
    });

    const unknown = await http().get(`/v1/stores/${PREFIX}nobody-${randomUUID()}`).expect(404);
    const hidden = await http().get(`/v1/stores/${slug}`).expect(404);
    expect(hidden.body.error).toMatchObject({ code: 'STORE_NOT_FOUND', message: unknown.body.error.message });
    expect(unknown.body.error.code).toBe('STORE_NOT_FOUND');

    const search = await http().get('/v1/search').query({ q: title }).expect(200);
    expect(search.body.total).toBe(0);
    expect(search.body.items).toEqual([]);
    // Filtered on its slug or its city, a pending shop keeps nothing and names nothing.
    const byShop = await http().get('/v1/search').query({ q: 'Plume', store: slug }).expect(200);
    expect(byShop.body.items).toEqual([]);
    expect(byShop.body.facets.stores.map((s: { slug: string }) => s.slug)).not.toContain(slug);
    const facets = await http().get('/v1/search').query({ city: 'DOUALA' }).expect(200);
    expect(JSON.stringify(facets.body)).not.toContain(slug);
    expect(JSON.stringify(facets.body)).not.toContain(copy.id);

    const home = await http().get('/v1/home').expect(200);
    const text = JSON.stringify(home.body);
    expect(text).not.toContain(slug);
    expect(text).not.toContain(copy.id);
    expect(text).not.toContain(book.slug);

    // The book page: its only copy is in the pending shop, so it answers as for a book no shop
    // ever listed (no copy, no shop named), even when that copy is asked for by id.
    const never = await prisma.book.create({ data: { slug: `${PREFIX}${randomUUID().slice(0, 8)}`, title: `Jamais ${title}`, author: 'Plume Cachée' } });
    for (const query of [{}, { listing: copy.id }]) {
      const page = await http().get(`/v1/books/${book.slug}`).query(query).expect(200);
      const neverListed = await http().get(`/v1/books/${never.slug}`).expect(200);
      expect(page.body).toMatchObject({ slug: book.slug, listing: null, lastCopy: false });
      expect(Object.keys(page.body).sort()).toEqual(Object.keys(neverListed.body).sort());
      expect(JSON.stringify(page.body)).not.toContain(slug);
      expect(JSON.stringify(page.body)).not.toContain(copy.id);
    }
    // Its rayon's rail « Du même rayon », on another book of that rayon, read fresh: the newest
    // copy of the rayon is the pending one, and it is not there.
    const books = app.get(BooksService);
    books.railMaxAgeMs = 0;
    try {
      const neighbour = await prisma.book.findFirstOrThrow({ where: { rayon: book.rayon, slug: { not: book.slug } }, select: { slug: true } });
      const rail = await http().get(`/v1/books/${neighbour.slug}`).expect(200);
      expect(JSON.stringify(rail.body.sameRayon)).not.toContain(copy.id);
      expect(JSON.stringify(rail.body)).not.toContain(slug);
    } finally {
      books.railMaxAgeMs = HOME_MAX_AGE_S * 1000;
    }
  });

  it('approval promotes the owner, journals it and publishes the shop', async () => {
    const reader = await account('approved');
    const admin = await account('admin', { role: 'ADMIN' });
    const { body: shop } = (await apply(reader.cookie, { name: shopName('Publiée'), city: 'YAOUNDE', district: 'Bastos' }).expect(201)) as {
      body: Application;
    };
    const slug = await storedSlug(shop.id);
    const title = `Parution ${randomUUID().slice(0, 8)}`;
    const book = await prisma.book.create({ data: { slug: `${PREFIX}${randomUUID().slice(0, 8)}`, title, author: 'Plume Visible' } });
    const copy = await prisma.listing.create({ data: { bookId: book.id, storeId: shop.id, priceXaf: 3100, condition: 'GOOD', quantity: 1 } });

    const queue = await http().get('/v1/admin/shop-applications').query({ status: 'PENDING' }).set('Cookie', admin.cookie).expect(200);
    const listed = (queue.body.items as Array<Application & { owner: { name: string }; submittedAt: string }>).find((i) => i.id === shop.id);
    expect(listed).toMatchObject({ name: shop.name, city: 'YAOUNDE', district: 'Bastos', status: 'PENDING', owner: { name: reader.name } });
    expect(Object.keys(listed!.owner)).toEqual(['name']);
    // Oldest first.
    const dates = (queue.body.items as Array<{ submittedAt: string }>).map((i) => i.submittedAt);
    expect([...dates].sort()).toEqual(dates);

    const res = await http().post(`/v1/admin/shop-applications/${shop.id}/approve`).set('Cookie', admin.cookie).expect(200);
    expect(res.body).toMatchObject({ id: shop.id, status: 'APPROVED', owner: { name: reader.name } });
    expect(res.body).not.toHaveProperty('ownerId');

    const row = await prisma.store.findUniqueOrThrow({ where: { id: shop.id } });
    expect(row).toMatchObject({ status: 'APPROVED', reviewedById: admin.id });
    expect(row.reviewedAt).toBeInstanceOf(Date);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: reader.id } })).role).toBe('SELLER');
    const journal = await prisma.auditEntry.findMany({ where: { subjectId: shop.id } });
    expect(journal).toHaveLength(1);
    expect(journal[0]).toMatchObject({ actorId: admin.id, action: 'SHOP_APPROVED', subjectType: 'Store', before: { status: 'PENDING', ownerRole: 'READER' }, after: { status: 'APPROVED', ownerRole: 'SELLER' } });

    // Public now: its page, its copy in search.
    const page = await http().get(`/v1/stores/${slug}`).expect(200);
    // Story 03-05 grew the page: its profile, the month it opened (approved now) and its stock.
    expect(page.body).toEqual({
      slug,
      name: shop.name,
      city: 'YAOUNDE',
      district: 'Bastos',
      tagline: null,
      address: null,
      specialities: [],
      activityType: null,
      since: expect.stringMatching(/^\d{4}-\d{2}-01$/),
      inStock: 1,
      usedInStock: 1,
    });
    const search = await http().get('/v1/search').query({ q: title }).expect(200);
    expect(search.body.items.map((i: { listingId: string }) => i.listingId)).toEqual([copy.id]);
    const bookPage = await http().get(`/v1/books/${book.slug}`).expect(200);
    expect(bookPage.body.listing).toMatchObject({ id: copy.id, store: { slug, name: shop.name } });

    // The new seller reaches the seller space at the next request; the application says APPROVED.
    await http().get('/v1/seller/ping').set('Cookie', reader.cookie).expect(200);
    const mine = await http().get('/v1/shop-application').set('Cookie', reader.cookie).expect(200);
    // Approved, the shop is public: its owner now gets the slug of its page.
    expect(mine.body).toMatchObject({ status: 'APPROVED', slug });
    const left = await http().get('/v1/admin/shop-applications').set('Cookie', admin.cookie).expect(200);
    expect((left.body.items as Application[]).map((i) => i.id)).not.toContain(shop.id);
  });

  it('admin routes answer 401, 403, 404 and 409', async () => {
    const reader = await account('outsider');
    const seller = await account('seller', { role: 'SELLER' });
    const admin = await account('desk', { role: 'ADMIN' });
    const owner = await account('owner');
    const { body: shop } = (await apply(owner.cookie, { name: shopName('Guichet'), city: 'YAOUNDE', district: 'Mvog-Ada' }).expect(201)) as {
      body: Application;
    };
    const routes = [
      () => http().get('/v1/admin/shop-applications'),
      () => http().post(`/v1/admin/shop-applications/${shop.id}/approve`),
    ];
    for (const route of routes) {
      expect((await route().expect(401)).body.error.code).toBe('UNAUTHENTICATED');
      for (const who of [reader, seller, owner])
        expect((await route().set('Cookie', who.cookie).expect(403)).body.error.code).toBe('FORBIDDEN');
    }
    expect((await prisma.store.findUniqueOrThrow({ where: { id: shop.id } })).status).toBe('PENDING');

    await http().get('/v1/admin/shop-applications').query({ status: 'NOPE' }).set('Cookie', admin.cookie).expect(400);
    for (const id of [randomUUID(), 'not-a-uuid'])
      expect((await http().post(`/v1/admin/shop-applications/${id}/approve`).set('Cookie', admin.cookie).expect(404)).body.error.code).toBe(
        'APPLICATION_NOT_FOUND',
      );
    // A seed shop (no owner) is no application.
    const seed = await prisma.store.findFirstOrThrow({ where: { ownerId: null }, select: { id: true } });
    await http().post(`/v1/admin/shop-applications/${seed.id}/approve`).set('Cookie', admin.cookie).expect(404);

    // Two approvals at once: one wins, the other is 409, one journal line.
    const [a, b] = await Promise.all([
      http().post(`/v1/admin/shop-applications/${shop.id}/approve`).set('Cookie', admin.cookie),
      http().post(`/v1/admin/shop-applications/${shop.id}/approve`).set('Cookie', admin.cookie),
    ]);
    expect([a.status, b.status].sort((x, y) => x - y)).toEqual([200, 409]);
    expect([a, b].find((r) => r.status === 409)!.body.error.code).toBe('NOT_PENDING');
    expect(await prisma.auditEntry.count({ where: { subjectId: shop.id } })).toBe(1);

    const again = await http().post(`/v1/admin/shop-applications/${shop.id}/approve`).set('Cookie', admin.cookie).expect(409);
    expect(again.body.error.code).toBe('NOT_PENDING');
  });

  it('an admin owner stays admin', async () => {
    const admin = await account('self', { role: 'ADMIN' });
    const other = await account('reviewer', { role: 'ADMIN' });
    const { body: shop } = (await apply(admin.cookie, { name: shopName('Admin Libraire'), city: 'DOUALA', district: 'Bonapriso' }).expect(201)) as {
      body: Application;
    };
    await http().post(`/v1/admin/shop-applications/${shop.id}/approve`).set('Cookie', other.cookie).expect(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: admin.id } })).role).toBe('ADMIN');
    const [entry] = await prisma.auditEntry.findMany({ where: { subjectId: shop.id } });
    expect(entry).toMatchObject({ actorId: other.id, before: { ownerRole: 'ADMIN' }, after: { ownerRole: 'ADMIN' } });
    await http().get('/v1/admin/ping').set('Cookie', admin.cookie).expect(200);
  });

  it('a deleted owner is not listed, and approving their shop changes nothing', async () => {
    const owner = await account('gone');
    const admin = await account('desk-gone', { role: 'ADMIN' });
    const { body: shop } = (await apply(owner.cookie, { name: shopName('Fantôme'), city: 'YAOUNDE', district: 'Bastos' }).expect(201)) as {
      body: Application;
    };
    await prisma.user.update({ where: { id: owner.id }, data: { deletedAt: new Date() } });
    const queue = await http().get('/v1/admin/shop-applications').set('Cookie', admin.cookie).expect(200);
    expect((queue.body.items as Application[]).map((i) => i.id)).not.toContain(shop.id);
    const res = await http().post(`/v1/admin/shop-applications/${shop.id}/approve`).set('Cookie', admin.cookie).expect(409);
    expect(res.body.error.code).toBe('OWNER_GONE');
    expect((await prisma.store.findUniqueOrThrow({ where: { id: shop.id } })).status).toBe('PENDING');
    expect(await prisma.auditEntry.count({ where: { subjectId: shop.id } })).toBe(0);
  });

  it('the seed shops are approved and have no owner; an owned shop is never approved unreviewed', async () => {
    expect(await prisma.store.count({ where: { ownerId: null, status: { not: 'APPROVED' } } })).toBe(0);
    expect(await prisma.store.count({ where: { ownerId: null } })).toBeGreaterThan(0);
    const owner = await account('check');
    // The database refuses an owned shop APPROVED without a reviewer (CHECK Store_owned_approved_reviewed).
    await expect(
      prisma.store.create({ data: { slug: `${PREFIX}${randomUUID().slice(0, 8)}`, name: 'Raccourci', district: 'Bastos', ownerId: owner.id } }),
    ).rejects.toThrow();
    expect(await prisma.store.count({ where: { ownerId: owner.id } })).toBe(0);
  });
});
