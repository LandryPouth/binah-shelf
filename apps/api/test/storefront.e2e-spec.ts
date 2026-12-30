import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import type { UserRole } from '../src/identity/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cookieHeader } from './identity/account-email-helpers.js';
import { proveSecondFactor } from './fixtures/second-factor.js';
import { TERMS_VERSION } from '../src/identity/public/index.js';

/** This file's own prefix: users and shops it creates start with it and are deleted by it. */
const PREFIX = 'e2e-vitrine-';
const PASS = 'lecture8';
const email = (label: string) => `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
const freshPhone = () => `+2376${String(Math.floor(Math.random() * 1e8)).padStart(8, '0').replace(/(0000|9999)$/, '1234')}`;

const PROFILE = {
  tagline: 'Librairie de quartier : littérature africaine, jeunesse et nouveautés.',
  address: 'Rue 1.839, en face de la pharmacie',
  specialities: ['LITTERATURE_AFRICAINE', 'JEUNESSE'],
  activityType: 'SHOP_WITH_PREMISES',
};
const HOURS = 'Lun – sam · 9 h – 19 h · dimanche fermé';

type Account = { id: string; name: string; email: string; cookie: string; phone: string };
type Shop = { id: string; slug: string; name: string };

describe('« Ma vitrine »: changes go online at once (story 04-11)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  let reviewer: Account;

  async function account(label: string, role: UserRole = 'READER'): Promise<Account> {
    const address = email(label);
    const name = `${PREFIX}${label}`;
    const res = await http().post('/v1/auth/register').send({ name, email: address, password: PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
    const user = await prisma.user.update({ where: { email: address }, data: { role, emailVerifiedAt: new Date() } });
    if (role === 'ADMIN') await proveSecondFactor(prisma, user.id);
    const phone = freshPhone();
    const at = new Date();
    await prisma.phoneVerification.create({
      data: { userId: user.id, phoneE164: phone, codeHash: 'a'.repeat(64), createdAt: at, expiresAt: at, consumedAt: at, verifiedAt: at },
    });
    return { id: user.id, name, email: address, cookie: cookieHeader(res), phone };
  }

  /** `owner` applies with a complete profile and sends it: a PENDING shop. */
  async function applied(owner: Account, label: string): Promise<Shop> {
    const name = `${PREFIX}${label} ${randomUUID().slice(0, 6)}`;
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

  /** `owner`'s shop, approved by `reviewer`: an approved shop and a SELLER (an ADMIN stays one). */
  async function seller(label: string, role: UserRole = 'READER'): Promise<{ who: Account; shop: Shop }> {
    const who = await account(label, role);
    const shop = await applied(who, label);
    await http().post(`/v1/admin/shop-applications/${shop.id}/approve`).set('Cookie', reviewer.cookie).send({}).expect(200);
    return { who, shop };
  }

  const sellerStore = (cookie: string) => http().get('/v1/seller/store').set('Cookie', cookie);
  const publish = (cookie: string, body: unknown) => http().patch('/v1/seller/store').set('Cookie', cookie).send(body as object);
  const publicStore = async (slug: string) => (await http().get(`/v1/stores/${slug}`).expect(200)).body as Record<string, unknown>;
  const journal = (shopId: string) => prisma.auditEntry.findMany({ where: { subjectId: shopId, action: 'SHOP_PROFILE_CHANGED' }, orderBy: { createdAt: 'asc' } });

  async function cleanUp(): Promise<void> {
    const users = await prisma.user.findMany({ where: { email: { startsWith: PREFIX } }, select: { id: true } });
    const userIds = users.map((u) => u.id);
    const shops = await prisma.store.findMany({ where: { ownerId: { in: userIds } }, select: { id: true } });
    const shopIds = shops.map((s) => s.id);
    await prisma.auditEntry.deleteMany({ where: { subjectId: { in: [...shopIds, ...userIds] } } });
    await prisma.store.deleteMany({ where: { id: { in: shopIds } } });
    await prisma.phoneVerification.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    await cleanUp();
    reviewer = await account('reviewer', 'ADMIN');
  });

  afterAll(async () => {
    await cleanUp();
    await app.close();
  });

  it('the seller reads their live shop', async () => {
    const { who, shop } = await seller('reads');
    const res = await sellerStore(who.cookie).expect(200);
    expect(res.body).toMatchObject({ slug: shop.slug, status: 'APPROVED', name: shop.name, ...PROFILE, city: 'YAOUNDE', district: 'Bastos', about: null, hours: null });
    // Never the number, the owner or the admin's note; no change request any more.
    expect(Object.keys(res.body).sort()).toEqual(
      ['slug', 'status', 'name', 'tagline', 'about', 'city', 'district', 'address', 'hours', 'specialities', 'activityType'].sort(),
    );
  });

  it('changes are public at once and journaled', async () => {
    const { who, shop } = await seller('publish');
    const newName = `${PREFIX}Page 237 bis`;
    // The city and the specialities sent as they are live (in another order): not a change.
    const res = await publish(who.cookie, {
      changes: { name: newName, hours: HOURS, city: 'YAOUNDE', specialities: ['JEUNESSE', 'LITTERATURE_AFRICAINE'] },
    }).expect(200);
    expect(res.body).toMatchObject({ slug: shop.slug, name: newName, hours: HOURS, city: 'YAOUNDE' });

    expect(await publicStore(shop.slug)).toMatchObject({ slug: shop.slug, name: newName, hours: HOURS });
    expect(await prisma.store.findUniqueOrThrow({ where: { id: shop.id }, select: { slug: true, name: true, hours: true } })).toEqual({ slug: shop.slug, name: newName, hours: HOURS });

    const lines = await journal(shop.id);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ actorId: who.id, subjectType: 'Store', reason: null, before: { name: shop.name, hours: null }, after: { name: newName, hours: HOURS } });

    // HTML or a link in « À propos » is refused since story 14-02 (contact-guard.e2e-spec.ts); nothing is journaled.
    await publish(who.cookie, { changes: { about: '<b>Bienvenue</b> chez nous.' } }).expect(400);
    // A second publish clears the hours and changes « À propos » (spaces tidied, paragraphs kept): its own line.
    const about = 'Bienvenue   chez nous.\r\n\r\n\r\nVoir le rayon jeunesse.';
    await publish(who.cookie, { changes: { hours: '', about } }).expect(200);
    const kept = 'Bienvenue chez nous.\n\nVoir le rayon jeunesse.';
    // Story 12-06: « À propos » as a French reader reads it, in the language it was written in.
    expect(await publicStore(shop.slug)).toMatchObject({ name: newName, hours: null, about: { value: kept, original: kept, status: 'same-language' } });
    const second = (await journal(shop.id))[1];
    expect(second).toMatchObject({ actorId: who.id, before: { about: null, hours: HOURS }, after: { about: kept, hours: null } });
  });

  it('invalid or empty changes are 400', async () => {
    const { who, shop } = await seller('rules');
    const code = async (body: unknown) => (await publish(who.cookie, body).expect(400)).body.error.code as string;

    expect(await code({ changes: { tagline: 'x'.repeat(121) } })).toBe('VALIDATION_FAILED');
    expect(await code({ changes: { specialities: ['ROMANS_DE_GARE'] } })).toBe('VALIDATION_FAILED');
    expect(await code({ changes: { hours: 'x'.repeat(121) } })).toBe('VALIDATION_FAILED');
    expect(await code({ changes: { about: 'x'.repeat(1001) } })).toBe('VALIDATION_FAILED');
    expect(await code({ changes: { tagline: '' } })).toBe('VALIDATION_FAILED');
    expect(await code({ changes: { specialities: [] } })).toBe('VALIDATION_FAILED');
    expect(await code({ changes: { name: 'Un‮nom' } })).toBe('VALIDATION_FAILED');
    expect(await code({ changes: { name: '书店' } })).toBe('INVALID_SHOP_NAME');
    expect(await code({})).toBe('VALIDATION_FAILED');
    // The slug, the owner, the status, the number or the shop's id are no field of a change.
    for (const extra of [{ slug: 'autre' }, { storeId: randomUUID() }, { ownerId: randomUUID() }, { status: 'REFUSED' }, { phone: '+237699999999' }])
      expect(await code({ changes: { ...extra } })).toBe('VALIDATION_FAILED');
    // No actual change: nothing, or only the live values.
    expect(await code({ changes: {} })).toBe('NO_CHANGE');
    expect(await code({ changes: { name: `  ${shop.name}  `, city: 'YAOUNDE', about: '' } })).toBe('NO_CHANGE');
    // A variation selector counts as the database counts it: two characters, so 61 of them are too long.
    expect(await code({ changes: { hours: 'a\u{FE0F}'.repeat(61) } })).toBe('VALIDATION_FAILED');

    expect(await prisma.store.findUniqueOrThrow({ where: { id: shop.id }, select: { name: true, tagline: true, hours: true, about: true, specialities: true } })).toEqual({
      name: shop.name,
      tagline: PROFILE.tagline,
      hours: null,
      about: null,
      specialities: PROFILE.specialities,
    });
    expect(await journal(shop.id)).toEqual([]);
    // At the bound, the same characters pass and are written.
    await publish(who.cookie, { changes: { hours: 'a\u{FE0F}'.repeat(60) } }).expect(200);
    expect(await publicStore(shop.slug)).toMatchObject({ hours: 'a\u{FE0F}'.repeat(60) });
  });

  it('only the session’s approved shop', async () => {
    const a = await seller('owner-a');
    const b = await seller('owner-b');

    // A body naming B's shop is refused; A's calls only ever reach A's shop.
    expect((await publish(a.who.cookie, { changes: { hours: HOURS }, storeId: b.shop.id }).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    await publish(a.who.cookie, { changes: { hours: HOURS } }).expect(200);
    expect(await prisma.store.findUniqueOrThrow({ where: { id: a.shop.id }, select: { hours: true } })).toEqual({ hours: HOURS });
    expect(await prisma.store.findUniqueOrThrow({ where: { id: b.shop.id }, select: { hours: true } })).toEqual({ hours: null });
    expect((await sellerStore(b.who.cookie).expect(200)).body).toMatchObject({ slug: b.shop.slug, hours: null });

    // A reader, a visitor.
    const reader = await account('reader');
    await sellerStore(reader.cookie).expect(403);
    await publish(reader.cookie, { changes: { hours: HOURS } }).expect(403);
    await http().get('/v1/seller/store').expect(401);
    await http().patch('/v1/seller/store').send({ changes: { hours: HOURS } }).expect(401);

    // The seller of a pending or refused shop is still a reader: 403.
    const pendingOwner = await account('pending');
    const pending = await applied(pendingOwner, 'pending');
    const refusedOwner = await account('refused');
    const refused = await applied(refusedOwner, 'refused');
    await http().post(`/v1/admin/shop-applications/${refused.id}/refuse`).set('Cookie', reviewer.cookie).send({ reason: 'Aucune librairie à cette adresse.' }).expect(200);
    for (const [who, shop] of [
      [pendingOwner, pending],
      [refusedOwner, refused],
    ] as const) {
      await publish(who.cookie, { changes: { hours: HOURS } }).expect(403);
      expect(await prisma.store.findUniqueOrThrow({ where: { id: shop.id }, select: { hours: true } })).toEqual({ hours: null });
    }

    // A SELLER (as granted by the script) whose shop is not approved: no storefront (human decision of 02/12).
    const granted = await account('granted', 'SELLER');
    const underReview = await applied(granted, 'granted');
    expect((await publish(granted.cookie, { changes: { hours: HOURS } }).expect(404)).body.error.code).toBe('NO_STORE');
    expect(await prisma.store.findUniqueOrThrow({ where: { id: underReview.id }, select: { hours: true, status: true } })).toEqual({ hours: null, status: 'PENDING' });

    // An admin who owns a shop: their changes go live like any shop's.
    const owner = await seller('admin-owner', 'ADMIN');
    await publish(owner.who.cookie, { changes: { hours: HOURS } }).expect(200);
    expect(await publicStore(owner.shop.slug)).toMatchObject({ hours: HOURS });
  });

  it('two tabs publish at once: last write wins field by field, one journal line each', async () => {
    const { who, shop } = await seller('tabs');
    const [x, y] = await Promise.all([publish(who.cookie, { changes: { hours: HOURS } }), publish(who.cookie, { changes: { tagline: 'Une phrase toute neuve.' } })]);
    expect([x.status, y.status]).toEqual([200, 200]);
    expect(await publicStore(shop.slug)).toMatchObject({ hours: HOURS, tagline: { value: 'Une phrase toute neuve.', original: 'Une phrase toute neuve.' } });
    expect(await journal(shop.id)).toHaveLength(2);
  });

  it('removed routes are 404', async () => {
    const { who } = await seller('removed');
    const id = randomUUID();
    await http().post('/v1/seller/store/change-requests').set('Cookie', who.cookie).send({ changes: { hours: HOURS }, reason: 'Nous avons déménagé' }).expect(404);
    await http().delete('/v1/seller/store/change-requests/current').set('Cookie', who.cookie).expect(404);
    await http().get('/v1/seller/store/change-requests').set('Cookie', who.cookie).expect(404);
    await http().get('/v1/admin/store-change-requests').set('Cookie', reviewer.cookie).expect(404);
    await http().get(`/v1/admin/store-change-requests/${id}`).set('Cookie', reviewer.cookie).expect(404);
    await http().post(`/v1/admin/store-change-requests/${id}/approve`).set('Cookie', reviewer.cookie).send({}).expect(404);
    await http().post(`/v1/admin/store-change-requests/${id}/refuse`).set('Cookie', reviewer.cookie).send({ reason: 'Une raison valable.' }).expect(404);
  });
});
