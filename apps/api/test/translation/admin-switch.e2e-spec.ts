import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import type { UserRole } from '../../src/identity/public/index.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { TRANSLATION_SWITCH_ID, TRANSLATION_SWITCHED } from '../../src/translation/translation-switch.service.js';
import { createWork } from '../fixtures/works.js';
import { cookieHeader } from '../identity/account-email-helpers.js';
import { proveSecondFactor } from '../fixtures/second-factor.js';
import { TERMS_VERSION } from '../../src/identity/public/index.js';

/** Everything this file creates starts with this prefix and is deleted by it. */
const PREFIX = 'e2e-translation-switch-';
const PASS = 'lecture8';
const PROOF = process.env.EDGE_PROXY_SECRET!;
const NOTES = 'Couverture un peu passée, intérieur propre';
const REASON = 'Lancement de la version anglaise du catalogue.';

let ipCount = 0;
const nextIp = () => `10.44.${Math.floor(++ipCount / 250)}.${ipCount % 250}`;

describe('the owner’s switch of machine translation (story 12-05, R7–R8)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let switchWas = false;
  const http = () => request(app.getHttpServer());
  const created = { bookIds: [] as string[], storeIds: [] as string[], userIds: [] as string[] };

  async function account(label: string, role: UserRole): Promise<{ id: string; cookie: string }> {
    const email = `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
    const res = await http().post('/v1/auth/register').send({ name: `${PREFIX}${label}`, email, password: PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
    const user = await prisma.user.update({ where: { email }, data: { role, emailVerifiedAt: new Date() } });
    if (role === 'ADMIN') await proveSecondFactor(prisma, user.id);
    created.userIds.push(user.id);
    return { id: user.id, cookie: cookieHeader(res) };
  }

  async function shopWithBook(label: string) {
    const slug = `${PREFIX}${label}-${randomUUID().slice(0, 8)}`;
    const book = await createWork(prisma, { slug, title: `Livre ${label}`, author: 'Test' });
    created.bookIds.push(book.id);
    const store = await prisma.store.create({ data: { slug, name: `Boutique ${label} ${slug.slice(-4)}`, district: 'Bastos', city: 'DOUALA', status: 'APPROVED' } });
    created.storeIds.push(store.id);
    await prisma.listing.create({
      data: { bookId: book.id, editionId: book.editionId, storeId: store.id, priceXaf: 2500, condition: 'GOOD', quantity: 1, description: `${NOTES} (${label})`, descriptionLang: 'fr' },
    });
    return { slug, store };
  }

  const page = (slug: string) => http().get(`/v1/books/${slug}`).set('x-binah-client-ip', nextIp()).set('x-binah-edge', PROOF).set('Accept-Language', 'en').expect(200);
  const flip = (cookie: string, body: unknown) => http().put('/v1/admin/translation').set('Cookie', cookie).send(body as object);

  beforeAll(async () => {
    const ref = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(ref.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    switchWas = (await prisma.translationSwitch.findUniqueOrThrow({ where: { id: TRANSLATION_SWITCH_ID } })).enabled;
    await prisma.translationSwitch.update({ where: { id: TRANSLATION_SWITCH_ID }, data: { enabled: false } });
  });

  afterAll(async () => {
    await prisma.auditEntry.deleteMany({ where: { actorId: { in: created.userIds } } });
    await prisma.translationUsage.deleteMany({ where: { authorKey: { in: created.storeIds.map((id) => `store:${id}`) } } });
    await prisma.listing.deleteMany({ where: { bookId: { in: created.bookIds } } });
    await prisma.book.deleteMany({ where: { id: { in: created.bookIds } } });
    await prisma.store.deleteMany({ where: { id: { in: created.storeIds } } });
    await prisma.session.deleteMany({ where: { userId: { in: created.userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: created.userIds } } });
    await prisma.translationMemory.deleteMany({ where: { provider: 'fake' } });
    await prisma.translationSwitch.update({ where: { id: TRANSLATION_SWITCH_ID }, data: { enabled: switchWas } });
    await app.close();
  });

  it('reader, seller and anonymous get 404 (story 10-07): only an admin reads or flips the switch', async () => {
    await http().get('/v1/admin/translation').expect(404);
    await http().put('/v1/admin/translation').send({ enabled: true, reason: REASON }).expect(404);
    for (const role of ['READER', 'SELLER'] as const) {
      const who = await account(role.toLowerCase(), role);
      await http().get('/v1/admin/translation').set('Cookie', who.cookie).expect(404);
      await flip(who.cookie, { enabled: true, reason: REASON }).expect(404);
    }
    expect((await prisma.translationSwitch.findUniqueOrThrow({ where: { id: TRANSLATION_SWITCH_ID } })).enabled).toBe(false);
  });

  it('a reason is required: missing, short or with a control character, 400 and nothing changes', async () => {
    const admin = await account('reasonless', 'ADMIN');
    for (const body of [{ enabled: true }, { enabled: true, reason: 'court' }, { enabled: true, reason: `${REASON}\u0007` }, { enabled: 'oui', reason: REASON }]) {
      expect((await flip(admin.cookie, body).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    }
    expect(await prisma.auditEntry.count({ where: { actorId: admin.id } })).toBe(0);
  });

  it('off serves original disabled and journals: on translates, off again serves the original, each change journaled', async () => {
    const admin = await account('owner', 'ADMIN');
    const { slug } = await shopWithBook('flip');
    const before = await http().get('/v1/admin/translation').set('Cookie', admin.cookie).expect(200);
    expect(before.body).toMatchObject({ configured: true, enabled: false, circuit: { open: false, reason: null, until: null } });
    expect((await page(slug)).body.offers[0].description).toMatchObject({ status: 'disabled', value: `${NOTES} (flip)` });

    const on = await flip(admin.cookie, { enabled: true, reason: `  ${REASON}  ` }).expect(200);
    expect(on.body).toMatchObject({ enabled: true });
    expect(new Date(on.body.changedAt).getTime()).toBeGreaterThan(Date.now() - 60_000);
    expect((await page(slug)).body.offers[0].description).toMatchObject({ status: 'translated', value: `[en] ${NOTES} (flip)` });

    await flip(admin.cookie, { enabled: false, reason: 'Budget du mois presque atteint.' }).expect(200);
    expect((await page(slug)).body.offers[0].description).toMatchObject({ status: 'disabled', value: `${NOTES} (flip)` });

    const lines = await prisma.auditEntry.findMany({ where: { actorId: admin.id, action: TRANSLATION_SWITCHED }, orderBy: { createdAt: 'asc' } });
    expect(lines.map((l) => [l.subjectId, l.reason, l.before, l.after])).toEqual([
      [TRANSLATION_SWITCH_ID, REASON, { enabled: false }, { enabled: true }],
      [TRANSLATION_SWITCH_ID, 'Budget du mois presque atteint.', { enabled: true }, { enabled: false }],
    ]);
    // Asking for the state it is in changes and journals nothing.
    await flip(admin.cookie, { enabled: false, reason: REASON }).expect(200);
    expect(await prisma.auditEntry.count({ where: { actorId: admin.id } })).toBe(2);
  });

  it('the overview: the month and the day against the budgets, today’s top shops by name, never a text', async () => {
    const admin = await account('reader-of-costs', 'ADMIN');
    const { store } = await shopWithBook('costly');
    const day = new Date(new Date().toISOString().slice(0, 10));
    await prisma.translationUsage.create({ data: { day, authorKey: `store:${store.id}`, provider: 'fake', billedCharacters: 1_000_000_000, calls: 3, failures: 0 } });
    const res = await http().get('/v1/admin/translation').set('Cookie', admin.cookie).expect(200);
    expect(res.body).toMatchObject({ monthlyBudget: 500_000, dailyBudget: 200_000, shopDailyBudget: 20_000 });
    expect(res.body.monthBilledCharacters).toBeGreaterThanOrEqual(1_000_000_000);
    expect(res.body.todayBilledCharacters).toBeGreaterThanOrEqual(1_000_000_000);
    expect(res.body.topShopsToday[0]).toEqual({ shopName: store.name, billedCharacters: 1_000_000_000 });
    expect(res.body.topShopsToday.length).toBeLessThanOrEqual(5);
    expect(JSON.stringify(res.body)).not.toContain(store.id);
  });
});
