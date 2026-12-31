import { randomBytes, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { vi } from 'vitest';
import { SEED_STORE_SLUGS } from '../prisma/seed.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { BooksService } from '../src/catalog/books.service.js';
import { HOME_MAX_AGE_S } from '../src/catalog/home.service.js';
import type { UserRole } from '../src/identity/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createWork } from './fixtures/works.js';
import { proveSecondFactor } from './fixtures/second-factor.js';
import { TERMS_VERSION } from '../src/identity/public/index.js';

/** This file's own prefix: users, shops and books it creates start with it and are deleted by it. */
const PREFIX = 'e2e-shops-';
/** Random lowercase letters: a suffix with no digit, so it never joins a number in a guarded text. */
const randomLetters = (length: number) => Array.from(randomBytes(length), (byte) => String.fromCodePoint(97 + (byte % 26))).join('');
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
    const res = await http().post('/v1/auth/register').send({ name, email: address, password: READER_PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
    const user = await prisma.user.update({
      where: { email: address },
      data: { role, ...(confirmed && { emailVerifiedAt: new Date() }) },
    });
    if (role === 'ADMIN') await proveSecondFactor(prisma, user.id);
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

  /** The rest of a complete profile (story 03-03): `apply` sends it unless the body names a field. */
  const PROFILE = {
    tagline: 'Librairie de quartier : littérature africaine, jeunesse et nouveautés.',
    address: 'Rue 1.839, en face de la pharmacie',
    specialities: ['LITTERATURE_AFRICAINE', 'JEUNESSE'],
    activityType: 'SHOP_WITH_PREMISES',
  };
  const draft = (cookie: string, body: Record<string, unknown>) => http().post('/v1/shop-application').set('Cookie', cookie).send(body);
  const save = (cookie: string, body: Record<string, unknown>) => http().patch('/v1/shop-application').set('Cookie', cookie).send(body);
  const submit = (cookie: string, phone?: string) => http().post('/v1/shop-application/submit').set('Cookie', cookie).send({ phone: phone ?? phones.get(cookie) });

  /**
   * Applies as the stepper does (story 03-03): the draft created (or, when one exists, saved)
   * with a complete profile, then sent with the account's verified number unless the body names
   * one. Answers the first refusal, or the send's answer.
   */
  async function send(cookie: string, body: Record<string, unknown>): Promise<request.Response> {
    const { phone, ...profile } = body;
    const fields = { ...PROFILE, ...profile };
    let created = await draft(cookie, fields);
    if (created.status === 409 && created.body.error?.code === 'APPLICATION_EXISTS') created = await save(cookie, fields);
    if (created.status >= 300) return created;
    return submit(cookie, phone as string | undefined);
  }
  const apply = (cookie: string, body: Record<string, unknown>) => ({
    expect: async (status: number) => {
      const res = await send(cookie, body);
      // The error travels with the status, so a wrong answer says why.
      expect({ status: res.status, error: res.body?.error }).toMatchObject({ status });
      return res;
    },
  });

  /** The slug stored for a shop: the applicant is not told it before approval. */
  const storedSlug = async (id: string) => (await prisma.store.findUniqueOrThrow({ where: { id }, select: { slug: true } })).slug;

  /** Accounts deleted here: anonymised, their email no longer carries the prefix. */
  const gone: string[] = [];

  async function cleanUp(): Promise<void> {
    const shops = await prisma.store.findMany({
      where: { OR: [{ slug: { startsWith: PREFIX } }, { owner: { email: { startsWith: PREFIX } } }, { ownerId: { in: gone } }] },
      select: { id: true },
    });
    const shopIds = shops.map((s) => s.id);
    await prisma.auditEntry.deleteMany({ where: { subjectId: { in: shopIds } } });
    await prisma.listing.deleteMany({ where: { OR: [{ storeId: { in: shopIds } }, { book: { slug: { startsWith: PREFIX } } }] } });
    await prisma.book.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.store.deleteMany({ where: { id: { in: shopIds } } });
    const users = await prisma.user.findMany({ where: { email: { startsWith: PREFIX } }, select: { id: true } });
    const userIds = [...users.map((u) => u.id), ...gone];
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

    const res = await apply(reader.cookie, { name: '  Page   Neuve  ', city: 'YAOUNDE', district: ' Bastos ' }).expect(200);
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

    const again = await draft(reader.cookie, { name: 'Autre Boutique', city: 'DOUALA', district: 'Akwa' }).expect(409);
    expect(again.body.error.code).toBe('APPLICATION_EXISTS');
    expect(await prisma.store.count({ where: { ownerId: reader.id } })).toBe(1);

    // Signed out: 401, nothing created.
    await http().post('/v1/shop-application').send({ name: 'Anonyme', city: 'YAOUNDE', district: 'Bastos' }).expect(401);
    await http().patch('/v1/shop-application').send({ name: 'Anonyme' }).expect(401);
    await http().post('/v1/shop-application/submit').send({ phone: reader.phone }).expect(401);
    await http().get('/v1/shop-application').expect(401);
  });

  it('a name clash gets the next free suffix', async () => {
    const name = shopName('Doublon');
    const first = await apply((await account('first')).cookie, { name, city: 'YAOUNDE', district: 'Essos' }).expect(200);
    const second = await apply((await account('second')).cookie, { name, city: 'DOUALA', district: 'Akwa' }).expect(200);
    expect(await storedSlug(second.body.id)).toBe(`${await storedSlug(first.body.id)}-2`);
    // Neither applicant is told: the second's suffix would reveal the first, still pending.
    expect(JSON.stringify(second.body)).not.toContain(await storedSlug(first.body.id));
    expect([first.body.slug, second.body.slug]).toEqual([null, null]);
  });

  it('the body names only the profile; a name with no letter is refused', async () => {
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

  it('two drafts at once from one account: one shop, the other 409', async () => {
    const reader = await account('twice');
    const [a, b] = await Promise.all([
      draft(reader.cookie, { name: shopName('Premier'), city: 'YAOUNDE', district: 'Bastos' }),
      draft(reader.cookie, { name: shopName('Second'), city: 'DOUALA', district: 'Akwa' }),
    ]);
    expect([a.status, b.status].sort((x, y) => x - y)).toEqual([201, 409]);
    expect([a, b].find((r) => r.status === 409)!.body.error.code).toBe('APPLICATION_EXISTS');
    expect(await prisma.store.count({ where: { ownerId: reader.id } })).toBe(1);
  });

  it('a draft created between the check and the insert keeps its owner: the late one is refused', async () => {
    const reader = await account('late');
    const first = await draft(reader.cookie, { name: shopName('Premier'), city: 'YAOUNDE', district: 'Bastos' }).expect(201);
    // The late request's check ran before the first draft was committed.
    const check = vi.spyOn(prisma.store, 'findUnique').mockResolvedValueOnce(null as never);
    try {
      const late = await draft(reader.cookie, { name: shopName('Second'), city: 'DOUALA', district: 'Akwa' });
      expect(check).toHaveBeenCalled();
      expect(late.status).toBe(409);
      expect(late.body.error.code).toBe('APPLICATION_EXISTS');
    } finally {
      check.mockRestore();
    }
    expect(await prisma.store.findMany({ where: { ownerId: reader.id }, select: { id: true } })).toEqual([{ id: first.body.id }]);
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
    const missing = await http().post('/v1/shop-application/submit').set('Cookie', reader.cookie).send({}).expect(400);
    expect(missing.body.error.code).toBe('VALIDATION_FAILED');
    // Every refusal left the draft a draft (story 03-03).
    expect((await prisma.store.findUniqueOrThrow({ where: { ownerId: reader.id } })).status).toBe('DRAFT');

    // Verified, typed another way: accepted, stored as E.164.
    await verify(reader.id, fresh);
    const typed = `00237 ${fresh.slice(4, 5)} ${fresh.slice(5, 7)} ${fresh.slice(7, 9)} ${fresh.slice(9, 11)} ${fresh.slice(11)}`;
    const sent = await apply(reader.cookie, body(typed)).expect(200);
    expect((await prisma.store.findUniqueOrThrow({ where: { id: sent.body.id } })).phone).toBe(fresh);
    // The number is never echoed back to the web.
    expect(JSON.stringify(sent.body)).not.toContain(fresh.slice(4));
  });

  it('a number an approved shop of another account has is refused: one shop per number', async () => {
    const owner = await account('phone-owner');
    const admin = await account('phone-admin', { role: 'ADMIN' });
    const { body: shop } = (await apply(owner.cookie, { name: shopName('Première'), city: 'YAOUNDE', district: 'Bastos' }).expect(200)) as {
      body: Application;
    };
    // While the first shop is pending, another account may still verify and use it.
    const second = await account('phone-second');
    await verify(second.id, owner.phone);
    await http().post(`/v1/admin/shop-applications/${shop.id}/approve`).set('Cookie', admin.cookie).expect(200);
    const res = await apply(second.cookie, { name: shopName('Seconde'), city: 'DOUALA', district: 'Akwa', phone: owner.phone }).expect(409);
    expect(res.body.error.code).toBe('PHONE_IN_USE');
    expect((await prisma.store.findUniqueOrThrow({ where: { ownerId: second.id } })).status).toBe('DRAFT');
  });

  it('two pending applications with one number: the second approval is 409 PHONE_IN_USE and changes nothing (review 1)', async () => {
    const admin = await account('phone-desk', { role: 'ADMIN' });
    const first = await account('phone-first');
    const second = await account('phone-again');
    await verify(second.id, first.phone);
    const one = (await apply(first.cookie, { name: shopName('Une'), city: 'YAOUNDE', district: 'Bastos' }).expect(200)).body as Application;
    const two = (await apply(second.cookie, { name: shopName('Deux'), city: 'DOUALA', district: 'Akwa', phone: first.phone }).expect(200))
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
    const one = (await apply(first.cookie, { name: shopName('Course A'), city: 'YAOUNDE', district: 'Bastos' }).expect(200)).body as Application;
    const two = (await apply(second.cookie, { name: shopName('Course B'), city: 'DOUALA', district: 'Akwa', phone: first.phone }).expect(200))
      .body as Application;
    const answers = await Promise.all(
      [one.id, two.id].map((id) => http().post(`/v1/admin/shop-applications/${id}/approve`).set('Cookie', admin.cookie)),
    );
    expect(answers.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409]);
    expect(answers.find((r) => r.status === 409)!.body.error.code).toBe('PHONE_IN_USE');
    expect(await prisma.store.count({ where: { phone: first.phone, status: 'APPROVED' } })).toBe(1);
  });

  it('an unconfirmed email cannot send its application (its draft is kept)', async () => {
    const reader = await account('unconfirmed', { confirmed: false });
    const res = await apply(reader.cookie, { name: shopName('Pas Confirmé'), city: 'YAOUNDE', district: 'Bastos' }).expect(403);
    expect(res.body.error.code).toBe('EMAIL_NOT_CONFIRMED');
    expect((await prisma.store.findUniqueOrThrow({ where: { ownerId: reader.id } })).status).toBe('DRAFT');
  });

  it('a pending shop and its copies are invisible to visitors', async () => {
    const reader = await account('pending');
    const { body: shop } = (await apply(reader.cookie, { name: shopName('Invisible'), city: 'DOUALA', district: 'Akwa' }).expect(200)) as {
      body: Application;
    };
    const slug = await storedSlug(shop.id);
    // A copy in stock in the pending shop (no route makes one before epic 04): a title no other test uses.
    const title = `Inédit ${randomUUID().slice(0, 8)}`;
    const book = await createWork(prisma, { slug: `${PREFIX}${randomUUID().slice(0, 8)}`, title, author: 'Plume Cachée' });
    const copy = await prisma.listing.create({
      data: { bookId: book.id, editionId: book.editionId, storeId: shop.id, priceXaf: 4200, condition: 'NEW', quantity: 3, createdAt: new Date(Date.now() + 60_000) },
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
    const never = await createWork(prisma, { slug: `${PREFIX}${randomUUID().slice(0, 8)}`, title: `Jamais ${title}`, author: 'Plume Cachée' });
    for (const query of [{}, { listing: copy.id }]) {
      const page = await http().get(`/v1/books/${book.slug}`).query(query).expect(200);
      const neverListed = await http().get(`/v1/books/${never.slug}`).expect(200);
      expect(page.body).toMatchObject({ slug: book.slug, offers: [], shopsCount: 0, minPriceXaf: null });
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
    const { body: shop } = (await apply(reader.cookie, { name: shopName('Publiée'), city: 'YAOUNDE', district: 'Bastos' }).expect(200)) as {
      body: Application;
    };
    const slug = await storedSlug(shop.id);
    const title = `Parution ${randomUUID().slice(0, 8)}`;
    const book = await createWork(prisma, { slug: `${PREFIX}${randomUUID().slice(0, 8)}`, title, author: 'Plume Visible' });
    const copy = await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: shop.id, priceXaf: 3100, condition: 'GOOD', quantity: 1 } });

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
      // Story 03-03: the profile the seller filled in; story 12-06: as a French reader reads it, written in French.
      tagline: { value: PROFILE.tagline, original: PROFILE.tagline, sourceLang: 'fr', lang: 'fr', status: 'same-language' },
      address: PROFILE.address,
      specialities: PROFILE.specialities,
      activityType: PROFILE.activityType,
      // Story 03-07: « À propos » and the hours, empty until the seller writes them (04-11: online at once).
      about: null,
      hours: null,
      since: expect.stringMatching(/^\d{4}-\d{2}-01$/),
      inStock: 1,
      usedInStock: 1,
    });
    const search = await http().get('/v1/search').query({ q: title }).expect(200);
    // One card for its book (story 04-10); the book page lists the copy.
    expect(search.body.items.map((i: { slug: string }) => i.slug)).toEqual([book.slug]);
    const bookPage = await http().get(`/v1/books/${book.slug}`).expect(200);
    expect(bookPage.body.offers).toMatchObject([{ listingId: copy.id, store: { slug, name: shop.name } }]);

    // The new seller reaches the seller space at the next request; the application says APPROVED.
    await http().get('/v1/seller/ping').set('Cookie', reader.cookie).expect(200);
    const mine = await http().get('/v1/shop-application').set('Cookie', reader.cookie).expect(200);
    // Approved, the shop is public: its owner now gets the slug of its page.
    expect(mine.body).toMatchObject({ status: 'APPROVED', slug });
    const left = await http().get('/v1/admin/shop-applications').set('Cookie', admin.cookie).expect(200);
    expect((left.body.items as Application[]).map((i) => i.id)).not.toContain(shop.id);
  });

  it('admin routes answer 404 to anyone but an admin (story 10-07), then 400, 404 and 409', async () => {
    const reader = await account('outsider');
    const seller = await account('seller', { role: 'SELLER' });
    const admin = await account('desk', { role: 'ADMIN' });
    const owner = await account('owner');
    const { body: shop } = (await apply(owner.cookie, { name: shopName('Guichet'), city: 'YAOUNDE', district: 'Mvog-Ada' }).expect(200)) as {
      body: Application;
    };
    const routes = [
      () => http().get('/v1/admin/shop-applications'),
      () => http().post(`/v1/admin/shop-applications/${shop.id}/approve`),
    ];
    for (const route of routes) {
      // The guichet hides itself (story 10-07): 404 to the signed-out and to every other role.
      expect((await route().expect(404)).body.error.code).toBe('NOT_FOUND');
      for (const who of [reader, seller, owner])
        expect((await route().set('Cookie', who.cookie).expect(404)).body.error.code).toBe('NOT_FOUND');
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
    const { body: shop } = (await apply(admin.cookie, { name: shopName('Admin Libraire'), city: 'DOUALA', district: 'Bonapriso' }).expect(200)) as {
      body: Application;
    };
    await http().post(`/v1/admin/shop-applications/${shop.id}/approve`).set('Cookie', other.cookie).expect(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: admin.id } })).role).toBe('ADMIN');
    const [entry] = await prisma.auditEntry.findMany({ where: { subjectId: shop.id } });
    expect(entry).toMatchObject({ actorId: other.id, before: { ownerRole: 'ADMIN' }, after: { ownerRole: 'ADMIN' } });
    await http().get('/v1/admin/ping').set('Cookie', admin.cookie).expect(200);
  });

  it('a deleted owner’s application is refused by the platform and leaves the queue (story 03-04, décidé par l’humain le 02/12)', async () => {
    const owner = await account('gone');
    const admin = await account('desk-gone', { role: 'ADMIN' });
    const { body: shop } = (await apply(owner.cookie, { name: shopName('Fantôme'), city: 'YAOUNDE', district: 'Bastos' }).expect(200)) as {
      body: Application;
    };
    await http().delete('/v1/me').set('Cookie', owner.cookie).send({ confirmation: 'SUPPRIMER', current: READER_PASS }).expect(204);
    gone.push(owner.id);
    const queue = await http().get('/v1/admin/shop-applications').set('Cookie', admin.cookie).expect(200);
    expect((queue.body.items as Application[]).map((i) => i.id)).not.toContain(shop.id);
    expect(await prisma.store.findUniqueOrThrow({ where: { id: shop.id } })).toMatchObject({ status: 'REFUSED', phone: null, address: null });
    const res = await http().post(`/v1/admin/shop-applications/${shop.id}/approve`).set('Cookie', admin.cookie).expect(409);
    expect(res.body.error.code).toBe('NOT_PENDING');
    expect(await prisma.auditEntry.findMany({ where: { subjectId: shop.id }, select: { action: true, reason: true } })).toEqual([
      { action: 'SHOP_REFUSED', reason: 'Compte supprimé' },
    ]);
  });

  it('the seed shops are approved and have no owner; an owned shop is never approved unreviewed', async () => {
    // Only the seed's own shops: other e2e files create ownerless PENDING or REFUSED shops of their own, and one
    // left behind by an interrupted run stays until that file's next clean-up, which may come after this file.
    const seeded = await prisma.store.findMany({ where: { slug: { in: [...SEED_STORE_SLUGS] } }, select: { slug: true, status: true, ownerId: true } });
    expect(seeded.map((s) => s.slug).sort()).toEqual([...SEED_STORE_SLUGS].sort());
    expect(seeded.filter((s) => s.status !== 'APPROVED' || s.ownerId !== null)).toEqual([]);
    const owner = await account('check');
    // The database refuses an owned shop APPROVED without a reviewer (CHECK Store_owned_approved_reviewed).
    await expect(
      prisma.store.create({ data: { slug: `${PREFIX}${randomUUID().slice(0, 8)}`, name: 'Raccourci', district: 'Bastos', ownerId: owner.id } }),
    ).rejects.toThrow();
    expect(await prisma.store.count({ where: { ownerId: owner.id } })).toBe(0);
  });
  describe('the draft (story 03-03)', () => {
    const START = { name: '', city: 'DOUALA', district: 'Akwa' };

    it('a draft is created at the first « Continuer », saved at each step, and kept for its owner only', async () => {
      const reader = await account('draft');
      const name = shopName('Brouillon');
      const created = await draft(reader.cookie, { ...START, name }).expect(201);
      expect(created.body).toMatchObject({ name, status: 'DRAFT', slug: null, tagline: null, address: null, specialities: [], activityType: null, submittedAt: null });
      expect(Date.parse(created.body.updatedAt)).not.toBeNaN();

      // Step 2, saved: tidied, the chips collapsed, an empty text cleared.
      const saved = await save(reader.cookie, {
        tagline: '  Livres   neufs  ',
        address: 'Marché central',
        specialities: ['NEUF', 'NEUF', 'OCCASION'],
        activityType: 'MARKET_STAND',
      }).expect(200);
      expect(saved.body).toMatchObject({ name, tagline: 'Livres neufs', specialities: ['NEUF', 'OCCASION'], activityType: 'MARKET_STAND', status: 'DRAFT' });
      expect(Date.parse(saved.body.updatedAt)).toBeGreaterThanOrEqual(Date.parse(created.body.updatedAt));
      expect((await save(reader.cookie, { address: '' }).expect(200)).body.address).toBeNull();

      // Back the next day: the same fields, the last save.
      const mine = await http().get('/v1/shop-application').set('Cookie', reader.cookie).expect(200);
      expect(mine.body).toMatchObject({ name, tagline: 'Livres neufs', address: null, specialities: ['NEUF', 'OCCASION'], status: 'DRAFT' });
      expect(mine.body.updatedAt).toBe((await prisma.store.findUniqueOrThrow({ where: { ownerId: reader.id } })).updatedAt.toISOString());

      // A draft is nobody else's: not in the admin's queue, not public.
      const admin = await account('draft-desk', { role: 'ADMIN' });
      const queue = await http().get('/v1/admin/shop-applications').set('Cookie', admin.cookie).expect(200);
      expect((queue.body.items as Application[]).map((i) => i.id)).not.toContain(created.body.id);
      await http().get(`/v1/stores/${await storedSlug(created.body.id)}`).expect(404);
      // Nor can an admin approve a draft.
      await http().post(`/v1/admin/shop-applications/${created.body.id}/approve`).set('Cookie', admin.cookie).expect(409);
    });

    it('an unknown chip, a hidden character or an empty name is refused; nothing is saved', async () => {
      const reader = await account('draft-bad');
      const name = shopName('Refus');
      await draft(reader.cookie, { ...START, name }).expect(201);
      for (const [body, code, field] of [
        [{ specialities: ['NEUF', 'POLAR'] }, 'VALIDATION_FAILED', 'specialities'],
        [{ activityType: 'KIOSQUE' }, 'VALIDATION_FAILED', 'activityType'],
        [{ name: '' }, 'VALIDATION_FAILED', 'name'],
        [{ address: 'Rue\u202e1' }, 'INVALID_SHOP_TEXT', 'address'],
        [{ tagline: 'Une\u200bphrase' }, 'INVALID_SHOP_TEXT', 'tagline'],
        [{ status: 'PENDING' }, 'VALIDATION_FAILED', 'status'],
      ] as const) {
        const res = await save(reader.cookie, body).expect(400);
        expect(res.body.error.code).toBe(code);
        expect(res.body.error.details.map((d: { field: string }) => d.field)).toContain(field);
      }
      expect(await prisma.store.findUniqueOrThrow({ where: { ownerId: reader.id } })).toMatchObject({ name, status: 'DRAFT', specialities: [], address: null });
      // No draft yet: nothing to save.
      const none = await account('draft-none');
      expect((await save(none.cookie, { tagline: 'Une phrase' }).expect(404)).body.error.code).toBe('NO_APPLICATION');
    });

    it('a text over its bound counted as the database counts it (code points) is 400, never a 500 from its CHECK', async () => {
      // validator.js `isLength` skips the variation selector U+FE0F that Postgres `char_length` counts.
      const over = (max: number) => 'a\uFE0F'.repeat(Math.ceil((max + 1) / 2));
      const created = await account('draft-len-post');
      const posted = await draft(created.cookie, { ...START, name: shopName('Long'), tagline: over(120) }).expect(400);
      expect(posted.body.error.details.map((d: { field: string }) => d.field)).toContain('tagline');
      expect(await prisma.store.count({ where: { ownerId: created.id } })).toBe(0);

      const saved = await account('draft-len-patch');
      await draft(saved.cookie, { ...START, name: shopName('Long') }).expect(201);
      for (const [field, max] of [['tagline', 120], ['address', 300]] as const) {
        const res = await save(saved.cookie, { [field]: over(max) }).expect(400);
        expect(res.body.error.details.map((d: { field: string }) => d.field)).toContain(field);
      }
    });

    it('the slug follows the name until approval', async () => {
      const reader = await account('draft-slug');
      const id = (await draft(reader.cookie, { ...START, name: shopName('Ancien') }).expect(201)).body.id as string;
      expect(await storedSlug(id)).toMatch(/ancien/);
      const renamed = shopName('Nouveau');
      await save(reader.cookie, { name: renamed }).expect(200);
      const slug = await storedSlug(id);
      expect(slug).toMatch(/nouveau/);
      // The same name again keeps it.
      await save(reader.cookie, { name: renamed }).expect(200);
      expect(await storedSlug(id)).toBe(slug);
    });

    it('the slug follows a rename to a prefix of the old name (review 1)', async () => {
      const reader = await account('draft-prefix');
      // Letters only: six random hex digits followed by « 237 » read as a 9-digit phone number, and the
      // contact guard refused the name about one run in seventeen ((10/16)^6).
      const suffix = randomLetters(6);
      const base = `${PREFIX}prefixe ${suffix}`;
      const id = (await draft(reader.cookie, { ...START, name: `${base} 237` }).expect(201)).body.id as string;
      expect(await storedSlug(id)).toMatch(/-237$/);
      // « Page 237 » renamed « Page »: the slug is « page », not still « page-237 ».
      await save(reader.cookie, { name: base }).expect(200);
      expect(await storedSlug(id)).not.toMatch(/-237$/);
      expect(await storedSlug(id)).toBe(`e2e-shops-prefixe-${suffix}`);
    });

    it('null is refused on every field that cannot be cleared, and clears the sentence and the address (review 1)', async () => {
      // Each case on a fresh account: a draft created by one never answers 409 to the next.
      for (const field of ['tagline', 'address'] as const) {
        const reader = await account(`draft-null-${field.toLowerCase()}`);
        const res = await draft(reader.cookie, { ...START, name: shopName('Nul'), ...PROFILE, [field]: null }).expect(201);
        expect(res.body[field]).toBeNull();
        expect((await prisma.store.findUniqueOrThrow({ where: { ownerId: reader.id } }))[field]).toBeNull();
      }
      for (const field of ['name', 'city', 'district', 'specialities', 'activityType']) {
        const reader = await account(`draft-null-post-${field.toLowerCase()}`);
        const res = await draft(reader.cookie, { ...START, name: shopName('Nul'), [field]: null }).expect(400);
        expect(res.body.error.code).toBe('VALIDATION_FAILED');
        expect(res.body.error.details.map((d: { field: string }) => d.field)).toContain(field);
        expect(await prisma.store.count({ where: { ownerId: reader.id } })).toBe(0);
      }
      const reader = await account('draft-null-patch');
      await draft(reader.cookie, { ...START, name: shopName('Nul'), ...PROFILE }).expect(201);
      for (const field of ['name', 'city', 'district', 'specialities', 'activityType']) {
        const res = await save(reader.cookie, { [field]: null }).expect(400);
        expect(res.body.error.code).toBe('VALIDATION_FAILED');
        expect(res.body.error.details.map((d: { field: string }) => d.field)).toContain(field);
      }
      const cleared = await save(reader.cookie, { tagline: null, address: null }).expect(200);
      expect(cleared.body).toMatchObject({ tagline: null, address: null, specialities: PROFILE.specialities, activityType: PROFILE.activityType });
    });

    it('a save emptying a field between the send’s check and its write leaves the application a draft (review 2)', async () => {
      const reader = await account('race-forced');
      await draft(reader.cookie, { ...PROFILE, name: shopName('Course'), city: 'YAOUNDE', district: 'Bastos' }).expect(201);
      // The interleaving forced: the profile was checked whole and the number verified; just
      // before the send's write, a save empties the sentence.
      const store = prisma.store;
      const write = store.update.bind(store);
      const spy = vi.spyOn(store, 'update').mockImplementationOnce(((args: Parameters<typeof write>[0]) =>
        store
          .updateMany({ where: { ownerId: reader.id }, data: { tagline: null } })
          .then(() => write(args))) as unknown as typeof store.update);
      try {
        const sent = await submit(reader.cookie).expect(400);
        expect(sent.body.error).toMatchObject({ code: 'APPLICATION_INCOMPLETE', details: [{ field: 'tagline', rules: ['required'] }] });
        expect(spy).toHaveBeenCalled();
      } finally {
        spy.mockRestore();
      }
      expect(await prisma.store.findUniqueOrThrow({ where: { ownerId: reader.id } })).toMatchObject({ status: 'DRAFT', tagline: null });
    });

    it('a slug already suffixed stays when the new name gives that same slug (review 2)', async () => {
      const first = await account('slug-own-1');
      const mine = await account('slug-own-2');
      const name = `${PREFIX}propre ${randomUUID().slice(0, 6)}`;
      await draft(first.cookie, { ...START, name }).expect(201);
      const id = (await draft(mine.cookie, { ...START, name }).expect(201)).body.id as string;
      const suffixed = await storedSlug(id);
      expect(suffixed).toMatch(/-2$/);
      // « Page » (page-2, page taken) renamed « Page 2 »: still page-2, never page-2-2.
      await save(mine.cookie, { name: `${name} 2` }).expect(200);
      expect(await storedSlug(id)).toBe(suffixed);
    });

    it('a send after a change request forgets the previous review (review 1)', async () => {
      const reader = await account('review-reset');
      const admin = await account('review-reset-desk', { role: 'ADMIN' });
      const sent = await apply(reader.cookie, { name: shopName('Revue'), city: 'YAOUNDE', district: 'Bastos' }).expect(200);
      await prisma.store.update({ where: { id: sent.body.id }, data: { status: 'CHANGES_REQUESTED', reviewNote: 'Une note.', reviewedAt: new Date(), reviewedById: admin.id } });
      const again = await submit(reader.cookie).expect(200);
      expect(again.body).toMatchObject({ status: 'PENDING', reviewedAt: null });
      expect(await prisma.store.findUniqueOrThrow({ where: { id: sent.body.id } })).toMatchObject({ reviewedAt: null, reviewedById: null, reviewNote: 'Une note.' });
    });

    it('submit refuses missing fields and a long sentence', async () => {
      const reader = await account('incomplete');
      await draft(reader.cookie, { ...START, name: shopName('Incomplète') }).expect(201);
      const empty = await submit(reader.cookie).expect(400);
      expect(empty.body.error.code).toBe('APPLICATION_INCOMPLETE');
      expect(empty.body.error.details.map((d: { field: string }) => d.field)).toEqual(['tagline', 'address', 'specialities', 'activityType']);

      await save(reader.cookie, { tagline: 'Une phrase', address: 'Rue 1', activityType: 'MARKET_STAND' }).expect(200);
      const noChip = await submit(reader.cookie).expect(400);
      expect(noChip.body.error.details).toEqual([{ field: 'specialities', rules: ['required'] }]);

      // 121 characters: refused whatever the browser checked; the draft keeps its sentence.
      const long = await save(reader.cookie, { tagline: 'x'.repeat(121), specialities: ['SCOLAIRE'] }).expect(400);
      expect(long.body.error.code).toBe('VALIDATION_FAILED');
      // The bound travels with the rule, for the page to say it (story 12-02).
      expect(long.body.error.details).toEqual([{ field: 'tagline', rules: ['charLength'], limits: { min: 0, max: 120 } }]);
      await save(reader.cookie, { tagline: 'x'.repeat(120), specialities: ['SCOLAIRE'] }).expect(200);
      expect(await prisma.store.findUniqueOrThrow({ where: { ownerId: reader.id } })).toMatchObject({ status: 'DRAFT', tagline: 'x'.repeat(120) });
      expect((await submit(reader.cookie).expect(200)).body.status).toBe('PENDING');
    });

    it('submit locks the application', async () => {
      const reader = await account('locked');
      const sent = await apply(reader.cookie, { name: shopName('Envoyée'), city: 'YAOUNDE', district: 'Bastos' }).expect(200);
      expect(sent.body).toMatchObject({ status: 'PENDING', tagline: PROFILE.tagline, specialities: PROFILE.specialities, activityType: PROFILE.activityType });
      expect(sent.body.submittedAt).not.toBeNull();
      expect((await save(reader.cookie, { tagline: 'Changée' }).expect(409)).body.error.code).toBe('APPLICATION_LOCKED');
      expect((await submit(reader.cookie).expect(409)).body.error.code).toBe('APPLICATION_LOCKED');
      expect((await prisma.store.findUniqueOrThrow({ where: { ownerId: reader.id } })).tagline).toBe(PROFILE.tagline);
      // Two sends at once: one wins, the other is 409.
      const twice = await account('locked-twice');
      await draft(twice.cookie, { ...PROFILE, name: shopName('Deux Fois'), city: 'YAOUNDE', district: 'Bastos' }).expect(201);
      const answers = await Promise.all([submit(twice.cookie), submit(twice.cookie)]);
      expect(answers.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409]);
      // Approved or refused: locked too.
      for (const status of ['APPROVED', 'REFUSED'] as const) {
        await prisma.store.update({ where: { ownerId: reader.id }, data: { status, reviewedAt: new Date(), reviewedById: reader.id } });
        expect((await save(reader.cookie, { name: shopName('Après') }).expect(409)).body.error.code).toBe('APPLICATION_LOCKED');
      }
    });

    it('a change request reopens the draft', async () => {
      const reader = await account('changes');
      const sent = await apply(reader.cookie, { name: shopName('À Revoir'), city: 'YAOUNDE', district: 'Bastos' }).expect(200);
      const note = 'Précisez le repère : quelle pharmacie ?';
      await prisma.store.update({ where: { id: sent.body.id }, data: { status: 'CHANGES_REQUESTED', reviewNote: note, reviewedAt: new Date(), reviewedById: reader.id } });
      const mine = await http().get('/v1/shop-application').set('Cookie', reader.cookie).expect(200);
      expect(mine.body).toMatchObject({ status: 'CHANGES_REQUESTED', reviewNote: note });
      await save(reader.cookie, { address: 'Rue 1.839, en face de la pharmacie du Soleil' }).expect(200);
      const again = await submit(reader.cookie).expect(200);
      expect(again.body).toMatchObject({ status: 'PENDING', address: 'Rue 1.839, en face de la pharmacie du Soleil' });
      expect(Date.parse(again.body.submittedAt)).toBeGreaterThanOrEqual(Date.parse(sent.body.submittedAt));
    });

    it('another account cannot touch the draft', async () => {
      const owner = await account('mine');
      const other = await account('theirs');
      const name = shopName('À Moi');
      const id = (await draft(owner.cookie, { ...START, name }).expect(201)).body.id as string;
      // No id in any route: the other account reaches only its own (none), whatever it sends.
      expect((await save(other.cookie, { name: 'Volée' }).expect(404)).body.error.code).toBe('NO_APPLICATION');
      await save(other.cookie, { id, name: 'Volée' }).expect(400);
      expect((await submit(other.cookie).expect(404)).body.error.code).toBe('NO_APPLICATION');
      await http().patch(`/v1/shop-application/${id}`).set('Cookie', other.cookie).send({ name: 'Volée' }).expect(404);
      await http().post(`/v1/shop-application/${id}/submit`).set('Cookie', other.cookie).send({ phone: other.phone }).expect(404);
      // Its own draft, then: still only its own.
      await draft(other.cookie, { ...START, name: shopName('À Lui') }).expect(201);
      await save(other.cookie, { name: 'Volée' }).expect(200);
      expect(await prisma.store.findUniqueOrThrow({ where: { id } })).toMatchObject({ name, ownerId: owner.id, status: 'DRAFT' });
      const theirs = await http().get('/v1/shop-application').set('Cookie', other.cookie).expect(200);
      expect(theirs.body.id).not.toBe(id);
    });
  });
});
