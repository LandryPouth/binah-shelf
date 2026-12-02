import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { MailSender } from '../src/common/mail/mail-sender.js';
import type { UserRole } from '../src/identity/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cookieHeader, FakeMailSender } from './identity/account-email-helpers.js';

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
const MOVED = 'Nous avons déménagé';
const HOURS = 'Lun – sam · 9 h – 19 h · dimanche fermé';
const REFUSAL = 'Le nouveau nom ressemble trop à une autre boutique.';

type Account = { id: string; name: string; email: string; cookie: string; phone: string };
type Shop = { id: string; slug: string; name: string };

describe('« Ma vitrine » and the change requests (story 03-07)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const mail = new FakeMailSender();
  const http = () => request(app.getHttpServer());
  let reviewer: Account;

  async function account(label: string, role: UserRole = 'READER'): Promise<Account> {
    const address = email(label);
    const name = `${PREFIX}${label}`;
    const res = await http().post('/v1/auth/register').send({ name, email: address, password: PASS }).expect(201);
    const user = await prisma.user.update({ where: { email: address }, data: { role, emailVerifiedAt: new Date() } });
    const phone = freshPhone();
    const at = new Date();
    await prisma.phoneVerification.create({
      data: { userId: user.id, phoneE164: phone, codeHash: 'a'.repeat(64), createdAt: at, expiresAt: at, consumedAt: at, verifiedAt: at },
    });
    return { id: user.id, name, email: address, cookie: cookieHeader(res), phone };
  }

  /** `owner` applies with a complete profile and `reviewer` approves it: an approved shop and a SELLER (an ADMIN stays one). */
  async function approvedShop(owner: Account, label: string): Promise<Shop> {
    const name = `${PREFIX}${label} ${randomUUID().slice(0, 6)}`;
    const created = await http()
      .post('/v1/shop-application')
      .set('Cookie', owner.cookie)
      .send({ ...PROFILE, name, city: 'YAOUNDE', district: 'Bastos' })
      .expect(201);
    await http().post('/v1/shop-application/submit').set('Cookie', owner.cookie).send({ phone: owner.phone }).expect(200);
    const id = created.body.id as string;
    await http().post(`/v1/admin/shop-applications/${id}/approve`).set('Cookie', reviewer.cookie).send({}).expect(200);
    const { slug } = await prisma.store.findUniqueOrThrow({ where: { id }, select: { slug: true } });
    return { id, slug, name };
  }

  async function seller(label: string, role: UserRole = 'READER'): Promise<{ who: Account; shop: Shop }> {
    const who = await account(label, role);
    return { who, shop: await approvedShop(who, label) };
  }

  const sellerStore = (cookie: string) => http().get('/v1/seller/store').set('Cookie', cookie);
  const send = (cookie: string, body: unknown) => http().post('/v1/seller/store/change-requests').set('Cookie', cookie).send(body as object);
  const cancel = (cookie: string) => http().delete('/v1/seller/store/change-requests/current').set('Cookie', cookie);
  const history = (cookie: string) => http().get('/v1/seller/store/change-requests').set('Cookie', cookie);
  const desk = (path: string) => `/v1/admin/store-change-requests${path}`;
  const approve = (id: string, cookie: string) => http().post(desk(`/${id}/approve`)).set('Cookie', cookie).send({});
  const refuse = (id: string, cookie: string, reason?: unknown) =>
    http().post(desk(`/${id}/refuse`)).set('Cookie', cookie).send(reason === undefined ? {} : { reason });
  const publicStore = async (slug: string) => (await http().get(`/v1/stores/${slug}`).expect(200)).body as Record<string, unknown>;
  const sellerMails = (to: string) => mail.to(to).filter((m) => new URL(m.link).pathname === '/seller');

  /** Accounts deleted by a test: anonymised, they no longer carry the prefix. */
  const deleted: string[] = [];

  async function cleanUp(): Promise<void> {
    const users = await prisma.user.findMany({ where: { email: { startsWith: PREFIX } }, select: { id: true } });
    const userIds = [...users.map((u) => u.id), ...deleted];
    const shops = await prisma.store.findMany({ where: { ownerId: { in: userIds } }, select: { id: true } });
    const shopIds = shops.map((s) => s.id);
    await prisma.auditEntry.deleteMany({ where: { subjectId: { in: [...shopIds, ...userIds] } } });
    await prisma.storeChangeRequest.deleteMany({ where: { storeId: { in: shopIds } } });
    await prisma.store.deleteMany({ where: { id: { in: shopIds } } });
    await prisma.phoneVerification.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(MailSender).useValue(mail).compile();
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

  it('the seller reads their live shop, with no request yet', async () => {
    const { who, shop } = await seller('reads');
    const res = await sellerStore(who.cookie).expect(200);
    expect(res.body).toMatchObject({ slug: shop.slug, status: 'APPROVED', name: shop.name, ...PROFILE, city: 'YAOUNDE', district: 'Bastos', about: null, hours: null, request: null });
    // Never the number, the owner or the admin's note.
    expect(Object.keys(res.body).sort()).toEqual(
      ['slug', 'status', 'name', 'tagline', 'about', 'city', 'district', 'address', 'hours', 'specialities', 'activityType', 'request'].sort(),
    );
  });

  it('a pending request changes nothing public', async () => {
    const { who, shop } = await seller('moved');
    const newName = `${PREFIX}Page 237 bis`;
    // The city and the specialities sent as they are live (in another order): not a change.
    const res = await send(who.cookie, {
      changes: { name: newName, hours: HOURS, city: 'YAOUNDE', specialities: ['JEUNESSE', 'LITTERATURE_AFRICAINE'] },
      reason: MOVED,
    }).expect(201);
    expect(res.body).toMatchObject({ status: 'PENDING', reason: MOVED, proposed: { name: newName, hours: HOURS }, reviewNote: null });
    expect(Object.keys(res.body.proposed).sort()).toEqual(['hours', 'name']);
    const stored = await prisma.storeChangeRequest.findFirstOrThrow({ where: { storeId: shop.id } });
    expect(stored.proposed).toEqual({ name: newName, hours: HOURS });

    const live = await publicStore(shop.slug);
    expect(live).toMatchObject({ name: shop.name, hours: null, about: null });
    const mine = (await sellerStore(who.cookie).expect(200)).body;
    expect(mine).toMatchObject({ name: shop.name, hours: null, request: { status: 'PENDING', proposed: { name: newName, hours: HOURS } } });
  });

  it('reason, length, no change, one pending', async () => {
    const { who, shop } = await seller('rules');
    const code = async (body: unknown, status: number) => (await send(who.cookie, body).expect(status)).body.error.code as string;

    expect(await code({ changes: { hours: HOURS } }, 400)).toBe('VALIDATION_FAILED');
    expect(await code({ changes: { hours: HOURS }, reason: 'Trop bref' }, 400)).toBe('VALIDATION_FAILED');
    expect(await code({ changes: { tagline: 'x'.repeat(121) }, reason: MOVED }, 400)).toBe('VALIDATION_FAILED');
    expect(await code({ changes: { hours: 'x'.repeat(121) }, reason: MOVED }, 400)).toBe('VALIDATION_FAILED');
    expect(await code({ changes: { about: 'x'.repeat(1001) }, reason: MOVED }, 400)).toBe('VALIDATION_FAILED');
    expect(await code({ changes: { tagline: '' }, reason: MOVED }, 400)).toBe('VALIDATION_FAILED');
    expect(await code({ changes: { specialities: [] }, reason: MOVED }, 400)).toBe('VALIDATION_FAILED');
    expect(await code({ changes: { name: 'Un‮nom' }, reason: MOVED }, 400)).toBe('VALIDATION_FAILED');
    expect(await code({ changes: { name: '书店' }, reason: MOVED }, 400)).toBe('INVALID_SHOP_NAME');
    // The slug, the owner, the status or the shop's id are no field of a request.
    for (const extra of [{ slug: 'autre' }, { storeId: randomUUID() }, { ownerId: randomUUID() }, { status: 'APPROVED' }])
      expect(await code({ changes: { ...extra }, reason: MOVED }, 400)).toBe('VALIDATION_FAILED');
    expect(await code({ changes: { hours: HOURS }, reason: MOVED, storeId: randomUUID() }, 400)).toBe('VALIDATION_FAILED');
    // No actual change: nothing, or only the live values.
    expect(await code({ changes: {}, reason: MOVED }, 400)).toBe('NO_CHANGE');
    expect(await code({ changes: { name: `  ${shop.name}  `, city: 'YAOUNDE', about: '' }, reason: MOVED }, 400)).toBe('NO_CHANGE');
    expect(await prisma.storeChangeRequest.count({ where: { storeId: shop.id } })).toBe(0);

    // HTML and links are kept as text, paragraphs too.
    const about = '<b>Bienvenue</b>   chez nous.\r\n\r\n\r\nVoir <a href="https://exemple.test">ici</a>.';
    const sent = await send(who.cookie, { changes: { about }, reason: MOVED }).expect(201);
    expect(sent.body.proposed).toEqual({ about: '<b>Bienvenue</b> chez nous.\n\nVoir <a href="https://exemple.test">ici</a>.' });
    expect(await code({ changes: { hours: HOURS }, reason: MOVED }, 409)).toBe('CHANGE_PENDING');
    // Two sends at once: one waits, the other is refused (index StoreChangeRequest_one_pending_key).
    await cancel(who.cookie).expect(200);
    const both = await Promise.all([send(who.cookie, { changes: { hours: HOURS }, reason: MOVED }), send(who.cookie, { changes: { hours: 'Tous les jours' }, reason: MOVED })]);
    expect(both.map((r) => r.status).sort((x, y) => x - y)).toEqual([201, 409]);
    expect(await prisma.storeChangeRequest.count({ where: { storeId: shop.id, status: 'PENDING' } })).toBe(1);
  });

  it('approval writes the diff and journals it', async () => {
    const { who, shop } = await seller('approved');
    const newName = `${PREFIX}Page 237 neuve`;
    const sent = await send(who.cookie, { changes: { name: newName, hours: HOURS, city: 'DOUALA' }, reason: MOVED }).expect(201);
    const id = sent.body.id as string;

    const queue = (await http().get(desk('')).set('Cookie', reviewer.cookie).expect(200)).body.items as Record<string, unknown>[];
    const row = queue.find((item) => item.id === id);
    expect(row).toMatchObject({ store: { id: shop.id, name: shop.name, slug: shop.slug }, fields: ['name', 'city', 'hours'], ownedByYou: false });
    const times = queue.map((item) => Date.parse(item.createdAt as string));
    expect(times).toEqual([...times].sort((a, b) => a - b));

    const detail = (await http().get(desk(`/${id}`)).set('Cookie', reviewer.cookie).expect(200)).body;
    expect(detail).toMatchObject({ reason: MOVED, status: 'PENDING', current: { name: shop.name, city: 'YAOUNDE', hours: null }, proposed: { name: newName, city: 'DOUALA', hours: HOURS } });
    expect(detail.history).toEqual([]);

    const approved = await approve(id, reviewer.cookie).expect(200);
    expect(approved.body).toMatchObject({ id, status: 'APPROVED' });
    expect(await publicStore(shop.slug)).toMatchObject({ slug: shop.slug, name: newName, city: 'DOUALA', hours: HOURS });
    const line = await prisma.auditEntry.findFirstOrThrow({ where: { subjectId: shop.id, action: 'SHOP_PROFILE_CHANGED' } });
    expect(line).toMatchObject({ actorId: reviewer.id, subjectType: 'Store', reason: MOVED, before: { name: shop.name, city: 'YAOUNDE', hours: null }, after: { name: newName, city: 'DOUALA', hours: HOURS } });
    expect(sellerMails(who.email).at(-1)?.subject).toContain(newName);
    expect((await sellerStore(who.cookie).expect(200)).body).toMatchObject({ name: newName, request: { id, status: 'APPROVED' } });
    expect((await approve(id, reviewer.cookie).expect(409)).body.error.code).toBe('NOT_PENDING');

    // A proposed value already live by the time of the review is skipped.
    const again = await send(who.cookie, { changes: { tagline: 'Une phrase toute neuve.', hours: 'Tous les jours' }, reason: MOVED }).expect(201);
    await prisma.store.update({ where: { id: shop.id }, data: { hours: 'Tous les jours' } });
    await approve(again.body.id as string, reviewer.cookie).expect(200);
    const second = await prisma.auditEntry.findFirstOrThrow({ where: { subjectId: shop.id, action: 'SHOP_PROFILE_CHANGED' }, orderBy: { createdAt: 'desc' } });
    expect(second.after).toEqual({ tagline: 'Une phrase toute neuve.' });
    // The shop's history in the next detail: the earlier requests, newest first.
    const third = await send(who.cookie, { changes: { hours: HOURS }, reason: MOVED }).expect(201);
    const withHistory = (await http().get(desk(`/${third.body.id}`)).set('Cookie', reviewer.cookie).expect(200)).body;
    expect(withHistory.history.map((h: { status: string }) => h.status)).toEqual(['APPROVED', 'APPROVED']);
  });

  it('refusal needs a reason and leaves the shop', async () => {
    const { who, shop } = await seller('refused');
    const sent = await send(who.cookie, { changes: { name: `${PREFIX}Autre nom`, about: 'Une librairie.' }, reason: MOVED }).expect(201);
    const id = sent.body.id as string;
    for (const reason of [undefined, '', 'Trop bref', 'x'.repeat(501)])
      expect((await refuse(id, reviewer.cookie, reason).expect(400)).body.error.code).toBe('VALIDATION_FAILED');

    expect((await refuse(id, reviewer.cookie, REFUSAL).expect(200)).body).toMatchObject({ id, status: 'REFUSED', reviewNote: REFUSAL });
    expect(await publicStore(shop.slug)).toMatchObject({ name: shop.name, about: null });
    expect((await prisma.store.findUniqueOrThrow({ where: { id: shop.id } })).name).toBe(shop.name);
    expect(sellerMails(who.email).at(-1)?.text).toContain(REFUSAL);
    expect((await sellerStore(who.cookie).expect(200)).body.request).toMatchObject({ id, status: 'REFUSED', reviewNote: REFUSAL });
    expect(await prisma.auditEntry.count({ where: { subjectId: shop.id, action: 'SHOP_PROFILE_CHANGE_REFUSED', reason: REFUSAL } })).toBe(1);
    expect((await approve(id, reviewer.cookie).expect(409)).body.error.code).toBe('NOT_PENDING');
  });

  it('the seller cancels: the admin’s decision then gets 409', async () => {
    const { who } = await seller('cancels');
    expect((await cancel(who.cookie).expect(404)).body.error.code).toBe('NO_PENDING_CHANGE');
    const sent = await send(who.cookie, { changes: { hours: HOURS }, reason: MOVED }).expect(201);
    expect((await cancel(who.cookie).expect(200)).body).toMatchObject({ id: sent.body.id, status: 'CANCELLED' });
    expect((await approve(sent.body.id as string, reviewer.cookie).expect(409)).body.error.code).toBe('NOT_PENDING');
    expect((await refuse(sent.body.id as string, reviewer.cookie, REFUSAL).expect(409)).body.error.code).toBe('NOT_PENDING');
    expect((await sellerStore(who.cookie).expect(200)).body.request).toMatchObject({ status: 'CANCELLED' });
  });

  it('own shop only, roles enforced', async () => {
    const a = await seller('owner-a');
    const b = await seller('owner-b');
    const sentA = await send(a.who.cookie, { changes: { hours: HOURS }, reason: MOVED }).expect(201);

    // B's calls only ever reach B's shop, whatever the body says.
    expect((await sellerStore(b.who.cookie).expect(200)).body).toMatchObject({ slug: b.shop.slug, request: null });
    expect((await history(b.who.cookie).expect(200)).body.items).toEqual([]);
    expect((await cancel(b.who.cookie).expect(404)).body.error.code).toBe('NO_PENDING_CHANGE');
    const sentB = await send(b.who.cookie, { changes: { hours: 'Tous les jours' }, reason: MOVED }).expect(201);
    expect(await prisma.storeChangeRequest.findUniqueOrThrow({ where: { id: sentB.body.id } })).toMatchObject({ storeId: b.shop.id });
    expect(await prisma.storeChangeRequest.findUniqueOrThrow({ where: { id: sentA.body.id } })).toMatchObject({ status: 'PENDING', storeId: a.shop.id });
    expect((await history(a.who.cookie).expect(200)).body.items.map((r: { id: string }) => r.id)).toEqual([sentA.body.id]);

    // A seller with no shop (granted by the script).
    const bare = await account('bare', 'SELLER');
    expect((await sellerStore(bare.cookie).expect(404)).body.error.code).toBe('NO_STORE');
    expect((await send(bare.cookie, { changes: { hours: HOURS }, reason: MOVED }).expect(404)).body.error.code).toBe('NO_STORE');

    // A reader, a visitor; a seller on the admin's review.
    const reader = await account('reader');
    for (const call of [sellerStore(reader.cookie), history(reader.cookie), cancel(reader.cookie), send(reader.cookie, { changes: { hours: HOURS }, reason: MOVED })])
      expect((await call).status).toBe(403);
    await http().get('/v1/seller/store').expect(401);
    await http().get(desk('')).set('Cookie', a.who.cookie).expect(403);
    await http().get(desk(`/${sentB.body.id}`)).set('Cookie', a.who.cookie).expect(403);
    await approve(sentB.body.id as string, a.who.cookie).expect(403);
    await refuse(sentB.body.id as string, a.who.cookie, REFUSAL).expect(403);

    // An admin who owns a shop: their request is reviewed like any other, never by themselves.
    const owner = await seller('admin-owner', 'ADMIN');
    const own = await send(owner.who.cookie, { changes: { hours: HOURS }, reason: MOVED }).expect(201);
    const queue = (await http().get(desk('')).set('Cookie', owner.who.cookie).expect(200)).body.items as { id: string; ownedByYou: boolean }[];
    expect(queue.find((row) => row.id === own.body.id)?.ownedByYou).toBe(true);
    expect((await approve(own.body.id as string, owner.who.cookie).expect(403)).body.error.code).toBe('OWN_REQUEST');
    expect((await refuse(own.body.id as string, owner.who.cookie, REFUSAL).expect(403)).body.error.code).toBe('OWN_REQUEST');
    await approve(own.body.id as string, reviewer.cookie).expect(200);
    expect((await approve(randomUUID(), reviewer.cookie).expect(404)).body.error.code).toBe('CHANGE_NOT_FOUND');
    expect((await http().get(desk('/pas-un-id')).set('Cookie', reviewer.cookie).expect(404)).body.error.code).toBe('CHANGE_NOT_FOUND');
  });

  it('a shop not approved is no storefront: every seller route says NO_STORE (human decision of 02/12)', async () => {
    // A SELLER (as granted by the script) whose application is under review, sent back, or refused.
    async function applied(label: string): Promise<{ who: Account; id: string }> {
      const who = await account(label, 'SELLER');
      const created = await http()
        .post('/v1/shop-application')
        .set('Cookie', who.cookie)
        .send({ ...PROFILE, name: `${PREFIX}${label} ${randomUUID().slice(0, 6)}`, city: 'YAOUNDE', district: 'Bastos' })
        .expect(201);
      await http().post('/v1/shop-application/submit').set('Cookie', who.cookie).send({ phone: who.phone }).expect(200);
      return { who, id: created.body.id as string };
    }
    const pending = await applied('pending');
    const sentBack = await applied('sent-back');
    await http().post(`/v1/admin/shop-applications/${sentBack.id}/request-changes`).set('Cookie', reviewer.cookie).send({ note: 'Ajoutez une photo de la devanture.' }).expect(200);
    const refused = await applied('refused');
    await http().post(`/v1/admin/shop-applications/${refused.id}/refuse`).set('Cookie', reviewer.cookie).send({ reason: 'Aucune librairie à cette adresse.' }).expect(200);

    for (const [{ who, id }, status] of [
      [pending, 'PENDING'],
      [sentBack, 'CHANGES_REQUESTED'],
      [refused, 'REFUSED'],
    ] as const) {
      expect(await prisma.store.findUniqueOrThrow({ where: { id }, select: { status: true } })).toEqual({ status });
      for (const call of [sellerStore(who.cookie), history(who.cookie), cancel(who.cookie), send(who.cookie, { changes: { hours: HOURS }, reason: MOVED })]) {
        const res = await call;
        expect([status, res.status, res.body.error?.code]).toEqual([status, 404, 'NO_STORE']);
      }
      expect(await prisma.storeChangeRequest.count({ where: { storeId: id } })).toBe(0);
    }
  });

  it('lengths count as the database does: a variation selector is a character, so an approval never fails', async () => {
    const { who, shop } = await seller('lengths');
    // « a » + U+FE0F: one character for validator.js, two for Postgres char_length.
    const doubled = (n: number) => 'a\u{FE0F}'.repeat(n);
    for (const changes of [{ hours: doubled(61) }, { tagline: doubled(61) }, { about: doubled(501) }, { name: doubled(41) }]) {
      const res = await send(who.cookie, { changes, reason: MOVED }).expect(400);
      expect([Object.keys(changes)[0], res.body.error.code]).toEqual([Object.keys(changes)[0], 'VALIDATION_FAILED']);
    }
    expect((await send(who.cookie, { changes: { hours: HOURS }, reason: doubled(251) }).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    // At the bound, the same characters pass and are written.
    const fits = await send(who.cookie, { changes: { hours: doubled(60) }, reason: doubled(250) }).expect(201);
    await approve(fits.body.id as string, reviewer.cookie).expect(200);
    expect(await publicStore(shop.slug)).toMatchObject({ hours: doubled(60) });

    // A request stored under looser rules: the approval answers 409 CHANGE_INVALID, never 500; it can still be refused.
    const old = await prisma.storeChangeRequest.create({ data: { storeId: shop.id, proposed: { hours: doubled(70) }, reason: MOVED } });
    const res = await approve(old.id, reviewer.cookie).expect(409);
    expect(res.body.error).toMatchObject({ code: 'CHANGE_INVALID', details: [{ field: 'hours', rules: ['storefront'] }] });
    expect(await prisma.storeChangeRequest.findUniqueOrThrow({ where: { id: old.id }, select: { status: true } })).toEqual({ status: 'PENDING' });
    expect(await publicStore(shop.slug)).toMatchObject({ hours: doubled(60) });
    await refuse(old.id, reviewer.cookie, REFUSAL).expect(200);
    expect((await refuse(fits.body.id as string, reviewer.cookie, doubled(251)).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
  });

  it('deleting the account cancels its pending request', async () => {
    const { who, shop } = await seller('leaves');
    const sent = await send(who.cookie, { changes: { hours: HOURS }, reason: MOVED }).expect(201);
    deleted.push(who.id);
    await http().delete('/v1/me').set('Cookie', who.cookie).send({ confirmation: 'SUPPRIMER', current: PASS }).expect(204);
    expect(await prisma.storeChangeRequest.findUniqueOrThrow({ where: { id: sent.body.id as string }, select: { status: true } })).toEqual({ status: 'CANCELLED' });
    expect((await approve(sent.body.id as string, reviewer.cookie).expect(409)).body.error.code).toBe('NOT_PENDING');
    expect((await http().get(desk('')).set('Cookie', reviewer.cookie).expect(200)).body.items.map((r: { id: string }) => r.id)).not.toContain(sent.body.id);
    expect(await prisma.store.findUniqueOrThrow({ where: { id: shop.id }, select: { hours: true } })).toEqual({ hours: null });
  });
});
