import { randomUUID } from 'node:crypto';
import { type FakeTranslationProvider, TranslationService } from '@binah/translation/server';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { TRANSLATION_SWITCH_ID, TranslationSwitchService } from '../../src/translation/translation-switch.service.js';
import { TERMS_VERSION } from '../../src/identity/public/index.js';

/** Everything this file creates starts with this prefix and is deleted by it. */
const PREFIX = 'e2e-shoptext-';
const PASS = 'lecture8';
const PROOF = process.env.EDGE_PROXY_SECRET!;
const TAGLINE = 'Livres d’occasion et nouveautés au cœur du quartier';
const ABOUT = 'Une petite librairie tenue en famille.\n\nRayon jeunesse au fond.';

let ipCount = 0;
const nextIp = () => `10.46.${Math.floor(++ipCount / 250)}.${ipCount % 250}`;

function cookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown;
  const all = Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  return all.map((c) => c.split(';')[0]).join('; ');
}

/** The fake translator the app was built with (TRANSLATION_PROVIDER=fake in vitest.config.e2e.ts). */
function fakeOf(app: INestApplication): FakeTranslationProvider {
  const service = app.get(TranslationService, { strict: false });
  return (service as unknown as { options: { provider: FakeTranslationProvider } }).options.provider;
}

/**
 * Story 12-05: translation is off until the owner turns it on. These files read it on and put it
 * back as found; `switchTo` writes the row and drops this instance's 30 s cache, so a test sees
 * the switch it set at once.
 */
async function switchTo(app: INestApplication, enabled: boolean) {
  await app.get(PrismaService).translationSwitch.update({ where: { id: TRANSLATION_SWITCH_ID }, data: { enabled } });
  (app.get(TranslationSwitchService) as unknown as { cached: unknown }).cached = null;
}

describe('a shop’s tagline and « À propos », translated (story 12-06)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let fake: FakeTranslationProvider;
  const storeIds: string[] = [];
  let switchWas = false;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    fake = fakeOf(app);
    switchWas = (await prisma.translationSwitch.findUniqueOrThrow({ where: { id: TRANSLATION_SWITCH_ID } })).enabled;
    await switchTo(app, true);
  });

  beforeEach(() => fake.configure({ latencyMs: 0, failWith: null, detectedSourceLang: 'fr' }));

  afterAll(async () => {
    await prisma.auditEntry.deleteMany({ where: { subjectId: { in: storeIds } } });
    await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
    const users = await prisma.user.findMany({ where: { email: { startsWith: PREFIX } }, select: { id: true } });
    await prisma.auditEntry.deleteMany({ where: { actorId: { in: users.map((u) => u.id) } } });
    await prisma.store.deleteMany({ where: { ownerId: { in: users.map((u) => u.id) } } });
    await prisma.session.deleteMany({ where: { userId: { in: users.map((u) => u.id) } } });
    await prisma.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
    await prisma.translationMemory.deleteMany({ where: { provider: 'fake', text: { contains: PREFIX } } });
    await prisma.translationUsage.deleteMany({ where: { provider: 'fake', authorKey: { in: storeIds.map((id) => `store:${id}`) } } });
    await switchTo(app, switchWas);
    await app.close();
  });

  const http = (ip = nextIp()) => {
    const agent = request(app.getHttpServer());
    const at = <T extends request.Test>(test: T) => test.set('x-binah-client-ip', ip).set('x-binah-edge', PROOF);
    return { get: (url: string) => at(agent.get(url)), post: (url: string) => at(agent.post(url)), patch: (url: string) => at(agent.patch(url)) };
  };

  /** An approved, ownerless shop whose texts are written in `textLang`; each text carries a unique marker. */
  async function shop(
    label: string,
    textLang: 'fr' | 'en' | null = 'fr',
    texts: { tagline?: string | null; about?: string | null } = {},
    status: 'DRAFT' | 'PENDING' | 'APPROVED' | 'REFUSED' | 'CHANGES_REQUESTED' = 'APPROVED',
  ) {
    const slug = `${PREFIX}${label}-${randomUUID().slice(0, 8)}`;
    const tagline = texts.tagline === undefined ? `${TAGLINE} ${slug}` : texts.tagline;
    const about = texts.about === undefined ? `${ABOUT} ${slug}` : texts.about;
    const store = await prisma.store.create({
      data: { slug, name: `Boutique ${label}`, district: 'Bastos', city: 'DOUALA', status, tagline, about, textLang },
    });
    storeIds.push(store.id);
    return { slug, tagline: tagline!, about: about! };
  }

  const storefront = (slug: string, language?: string) => {
    const req = http().get(`/v1/stores/${slug}`);
    return (language ? req.set('Accept-Language', language) : req).expect(200);
  };
  const list = async (language: string) => (await http().get('/v1/stores').set('Accept-Language', language).expect(200)).body.items as { slug: string; tagline: unknown }[];

  it('en reader gets tagline and about: each translated, its original kept, lang en; the French page reads the originals', async () => {
    const s = await shop('en');
    const before = fake.calls.length;
    const res = await storefront(s.slug, 'en');
    expect(res.body.tagline).toEqual({ value: `[en] ${s.tagline}`, original: s.tagline, sourceLang: 'fr', lang: 'en', status: 'translated' });
    expect(res.body.about).toEqual({ value: `[en] ${s.about}`, original: s.about, sourceLang: 'fr', lang: 'en', status: 'translated' });
    // One call, the two texts only: never the shop's name, district, address or hours.
    expect(fake.calls.length).toBe(before + 1);
    expect(fake.calls.at(-1)!.texts.sort()).toEqual([s.about, s.tagline].sort());
    expect(res.headers.vary).toMatch(/accept-language/i);

    for (const language of ['fr', undefined]) {
      const fr = await storefront(s.slug, language);
      expect(fr.body.tagline).toEqual({ value: s.tagline, original: s.tagline, sourceLang: 'fr', lang: 'fr', status: 'same-language' });
      expect(fr.body.about).toMatchObject({ value: s.about, status: 'same-language' });
    }
    expect(fake.calls.length).toBe(before + 1);
  });

  it('switch off: the storefront and the list show the originals, no label, nothing sent (criterion 5)', async () => {
    const s = await shop('eteint');
    await switchTo(app, false);
    try {
      const before = fake.calls.length;
      const res = await storefront(s.slug, 'en');
      expect(res.body.tagline).toEqual({ value: s.tagline, original: s.tagline, sourceLang: 'fr', lang: 'fr', status: 'disabled' });
      expect(res.body.about).toMatchObject({ value: s.about, original: s.about, lang: 'fr', status: 'disabled' });
      expect((await list('en')).find((i) => i.slug === s.slug)!.tagline).toMatchObject({ value: s.tagline, lang: 'fr', status: 'disabled' });
      expect(fake.calls.length).toBe(before);
    } finally {
      await switchTo(app, true);
    }
  });

  it('a shop without « À propos » or tagline: null, nothing sent', async () => {
    const s = await shop('vide', 'fr', { tagline: null, about: null });
    const before = fake.calls.length;
    const res = await storefront(s.slug, 'en');
    expect(res.body).toMatchObject({ tagline: null, about: null });
    expect(fake.calls.length).toBe(before);
  });

  it('a shop not approved is never sent to the translator: 404, and the list leaves it out (review 1)', async () => {
    for (const status of ['DRAFT', 'PENDING', 'REFUSED', 'CHANGES_REQUESTED'] as const) {
      const s = await shop(`non-${status.toLowerCase()}`, 'fr', {}, status);
      const before = fake.calls.length;
      await http().get(`/v1/stores/${s.slug}`).set('Accept-Language', 'en').expect(404);
      expect((await list('en')).some((i) => i.slug === s.slug)).toBe(false);
      expect(fake.calls.length).toBe(before);
      expect(fake.calls.some((call) => call.texts.some((text) => text.includes(s.slug)))).toBe(false);
    }
  });

  it('a shop of unknown language: sent as auto, the detected language read back', async () => {
    const s = await shop('inconnue', null);
    const res = await storefront(s.slug, 'en');
    expect(fake.calls.at(-1)!.request.sourceLang).toBeNull();
    expect(res.body.tagline).toMatchObject({ status: 'translated', sourceLang: 'fr', lang: 'en' });
  });

  it('list never calls provider: a tagline not in the memory shows as written, no label; once the storefront was read in English, the list shows the translation', async () => {
    const s = await shop('liste');
    const before = fake.calls.length;
    const row = () => list('en').then((items) => items.find((i) => i.slug === s.slug)!);
    expect((await row()).tagline).toEqual({ value: s.tagline, original: s.tagline, sourceLang: 'fr', lang: 'fr', status: 'original' });
    expect(fake.calls.length).toBe(before);

    await storefront(s.slug, 'en');
    const after = fake.calls.length;
    expect((await row()).tagline).toMatchObject({ value: `[en] ${s.tagline}`, status: 'cached', lang: 'en' });
    expect(fake.calls.length).toBe(after);
    // The French list reads the original, same-language.
    expect((await list('fr')).find((i) => i.slug === s.slug)!.tagline).toMatchObject({ value: s.tagline, status: 'same-language' });
  });

  it('a provider error leaves the originals, failed, and the storefront still answers', async () => {
    const s = await shop('panne');
    fake.configure({ failWith: new Error('provider down') });
    const res = await storefront(s.slug, 'en');
    expect(res.body.tagline).toMatchObject({ value: s.tagline, status: 'failed' });
    expect(res.body.about).toMatchObject({ value: s.about, status: 'failed' });
  });

  describe('the seller writes in their language and reads their own words', () => {
    async function seller(label: string, locale: 'fr' | 'en' | null) {
      const email = `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
      const ip = nextIp();
      const res = await http(ip).post('/v1/auth/register').send({ name: label, email, password: PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
      const user = await prisma.user.update({ where: { email }, data: { role: 'SELLER', locale }, select: { id: true } });
      const slug = `${PREFIX}${label}-${randomUUID().slice(0, 8)}`;
      const store = await prisma.store.create({
        data: { slug, name: `Boutique ${label}`, district: 'Bastos', city: 'DOUALA', tagline: 'Une phrase', ownerId: user.id, status: 'APPROVED', reviewedAt: new Date(), reviewedById: user.id, textLang: 'fr' },
      });
      storeIds.push(store.id);
      return { cookie: cookieHeader(res), store, ip };
    }
    const publish = (me: { cookie: string; ip: string }, changes: Record<string, unknown>, language?: string) => {
      const req = http(me.ip).patch('/v1/seller/store').set('Cookie', me.cookie);
      return (language ? req.set('Accept-Language', language) : req).send({ changes });
    };
    const textLang = async (id: string) => (await prisma.store.findUniqueOrThrow({ where: { id }, select: { textLang: true } })).textLang;

    it('en seller text translated for fr reader, form keeps original', async () => {
      const me = await seller('anglais', 'en');
      const about = `We buy and sell second-hand novels. ${me.store.slug}`;
      // The account's language wins over the page's.
      await publish(me, { about }, 'fr').expect(200);
      expect(await textLang(me.store.id)).toBe('en');

      const reader = await storefront(me.store.slug, 'fr');
      expect(reader.body.about).toEqual({ value: `[fr] ${about}`, original: about, sourceLang: 'en', lang: 'fr', status: 'translated' });

      const before = fake.calls.length;
      const mine = await http(me.ip).get('/v1/seller/store').set('Cookie', me.cookie).set('Accept-Language', 'fr').expect(200);
      expect(mine.body.about).toBe(about);
      expect(mine.body.tagline).toBe('Une phrase');
      expect(fake.calls.length).toBe(before);
    });

    it('an account with no language: the page’s; a change to name or hours keeps the texts’ language', async () => {
      const me = await seller('sans', null);
      await publish(me, { tagline: `Second-hand books in Bastos ${me.store.slug}` }, 'en-GB,en;q=0.9').expect(200);
      expect(await textLang(me.store.id)).toBe('en');
      await publish(me, { hours: 'Lun – sam · 9 h – 18 h' }, 'fr').expect(200);
      expect(await textLang(me.store.id)).toBe('en');
      await publish(me, { about: `Librairie de quartier ${me.store.slug}` }, 'fr').expect(200);
      expect(await textLang(me.store.id)).toBe('fr');
      // Clearing « À propos » writes no text: the tagline keeps its language (review 1).
      await publish(me, { tagline: `Livres d’occasion à Bastos ${me.store.slug}` }, 'fr').expect(200);
      expect(await textLang(me.store.id)).toBe('fr');
      await publish(me, { about: null }, 'en').expect(200);
      expect(await textLang(me.store.id)).toBe('fr');
    });

    it('the onboarding form writes the tagline’s language, and reads it back as written', async () => {
      const email = `${PREFIX}candidat-${randomUUID().slice(0, 8)}@example.com`;
      const ip = nextIp();
      const reg = await http(ip).post('/v1/auth/register').send({ name: 'Candidat', email, password: PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
      const cookie = cookieHeader(reg);
      await prisma.user.update({ where: { email }, data: { locale: null } });
      const created = await http(ip)
        .post('/v1/shop-application')
        .set('Cookie', cookie)
        .set('Accept-Language', 'en')
        .send({ name: `${PREFIX}Shop ${randomUUID().slice(0, 6)}`, city: 'DOUALA', district: 'Akwa', tagline: 'New and used books' })
        .expect(201);
      expect(created.body.tagline).toBe('New and used books');
      const row = await prisma.store.findFirstOrThrow({ where: { owner: { email } }, select: { id: true, textLang: true } });
      storeIds.push(row.id);
      expect(row.textLang).toBe('en');
      await http(ip).patch('/v1/shop-application').set('Cookie', cookie).set('Accept-Language', 'fr').send({ tagline: 'Livres neufs et d’occasion' }).expect(200);
      expect(await textLang(row.id)).toBe('fr');
      // A save that leaves the tagline out keeps its language.
      await http(ip).patch('/v1/shop-application').set('Cookie', cookie).set('Accept-Language', 'en').send({ address: 'Rue 1' }).expect(200);
      expect(await textLang(row.id)).toBe('fr');
      const mine = await http(ip).get('/v1/shop-application').set('Cookie', cookie).set('Accept-Language', 'en').expect(200);
      expect(mine.body.tagline).toBe('Livres neufs et d’occasion');
    });
  });
});
