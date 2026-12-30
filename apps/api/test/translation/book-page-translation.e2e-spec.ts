import { randomUUID } from 'node:crypto';
import { type FakeTranslationProvider, TranslationService } from '@binah/translation/server';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { TRANSLATION_SWITCH_ID } from '../../src/translation/translation-switch.service.js';
import { createWork } from '../fixtures/works.js';
import { TERMS_VERSION } from '../../src/identity/public/index.js';

/** Everything this file creates starts with this prefix and is deleted by it. */
const PREFIX = 'e2e-translation-';
const READER_PASS = 'lecture8';
const PROOF = process.env.EDGE_PROXY_SECRET!;
const NOTES = 'Notes au crayon sur les premières pages';

let ipCount = 0;
const nextIp = () => `10.43.${Math.floor(++ipCount / 250)}.${ipCount % 250}`;

function cookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown;
  const all = Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  return all.map((c) => c.split(';')[0]).join('; ');
}

async function boot(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = configureApp(moduleRef.createNestApplication());
  await app.init();
  return app;
}

/** The fake translator the app was built with (TRANSLATION_PROVIDER=fake in vitest.config.e2e.ts). */
function fakeOf(app: INestApplication): FakeTranslationProvider {
  const service = app.get(TranslationService, { strict: false });
  return (service as unknown as { options: { provider: FakeTranslationProvider } }).options.provider;
}

describe('a copy’s description, translated on the book page (story 12-04)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let fake: FakeTranslationProvider;
  const created = { bookIds: [] as string[], storeIds: [] as string[] };

  let switchWas = false;

  beforeAll(async () => {
    app = await boot();
    prisma = app.get(PrismaService);
    fake = fakeOf(app);
    await prisma.translationMemory.deleteMany({ where: { provider: 'fake' } });
    // Story 12-05: translation is off until the owner turns it on; this file reads it on (restored after).
    switchWas = (await prisma.translationSwitch.findUniqueOrThrow({ where: { id: TRANSLATION_SWITCH_ID } })).enabled;
    await prisma.translationSwitch.update({ where: { id: TRANSLATION_SWITCH_ID }, data: { enabled: true } });
  });

  beforeEach(() => fake.configure({ latencyMs: 0, failWith: null, detectedSourceLang: 'fr' }));

  afterAll(async () => {
    await prisma.listing.deleteMany({ where: { bookId: { in: created.bookIds } } });
    await prisma.photoUpload.deleteMany({ where: { storeId: { in: created.storeIds } } });
    await prisma.book.deleteMany({ where: { id: { in: created.bookIds } } });
    await prisma.store.deleteMany({ where: { id: { in: created.storeIds } } });
    const users = await prisma.user.findMany({ where: { email: { startsWith: PREFIX } }, select: { id: true } });
    await prisma.session.deleteMany({ where: { userId: { in: users.map((u) => u.id) } } });
    await prisma.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
    await prisma.translationMemory.deleteMany({ where: { provider: 'fake' } });
    await prisma.translationUsage.deleteMany({ where: { provider: 'fake', authorKey: { in: created.storeIds.map((id) => `store:${id}`) } } });
    await prisma.translationSwitch.update({ where: { id: TRANSLATION_SWITCH_ID }, data: { enabled: switchWas } });
    await app.close();
  });

  /** A book with one public copy per description, in an approved shop. */
  async function bookWith(label: string, descriptions: { text: string | null; lang: 'fr' | 'en' | null }[]) {
    const slug = `${PREFIX}${label}-${randomUUID().slice(0, 8)}`;
    const book = await createWork(prisma, { slug, title: `Livre ${label}`, author: 'Test' });
    created.bookIds.push(book.id);
    const store = await prisma.store.create({ data: { slug, name: `Boutique ${label}`, district: 'Bastos', city: 'DOUALA', status: 'APPROVED' } });
    created.storeIds.push(store.id);
    let price = 2000;
    const listingIds: string[] = [];
    for (const d of descriptions) {
      const listing = await prisma.listing.create({
        data: { bookId: book.id, editionId: book.editionId, storeId: store.id, priceXaf: price++, condition: 'GOOD', quantity: 1, description: d.text, descriptionLang: d.lang },
      });
      listingIds.push(listing.id);
    }
    return { slug, listingIds };
  }

  const page = (target: INestApplication, slug: string, language?: string) => {
    const req = request(target.getHttpServer()).get(`/v1/books/${slug}`).set('x-binah-client-ip', nextIp()).set('x-binah-edge', PROOF);
    return (language ? req.set('Accept-Language', language) : req).expect(200);
  };

  it('en reader gets translated description: the translation, the original kept, lang en', async () => {
    const { slug } = await bookWith('en', [{ text: NOTES, lang: 'fr' }]);
    const before = fake.calls.length;
    const res = await page(app, slug, 'en');
    expect(res.body.offers[0].description).toEqual({ value: `[en] ${NOTES}`, original: NOTES, sourceLang: 'fr', lang: 'en', status: 'translated' });
    expect(fake.calls.length).toBe(before + 1);
    expect(fake.calls.at(-1)!.request).toMatchObject({ sourceLang: 'fr', targetLang: 'en' });
    // Only the description is sent: never a price, a condition or a shop's name.
    expect(fake.calls.at(-1)!.texts).toEqual([NOTES]);
  });

  it('second read does not call provider: cached', async () => {
    const { slug } = await bookWith('cache', [{ text: `${NOTES} (cache)`, lang: 'fr' }]);
    await page(app, slug, 'en');
    const before = fake.calls.length;
    const res = await page(app, slug, 'en');
    expect(res.body.offers[0].description).toMatchObject({ value: `[en] ${NOTES} (cache)`, status: 'cached', lang: 'en' });
    expect(fake.calls.length).toBe(before);
    // The page differs by language: a shared cache keeps one per Accept-Language.
    expect(res.headers.vary).toMatch(/accept-language/i);
    // A hit writes `lastUsedAt` once a day at most: a fresh entry is left alone, a day-old one renewed.
    const where = { text: `[en] ${NOTES} (cache)`, provider: 'fake' };
    const fresh = await prisma.translationMemory.findFirstOrThrow({ where });
    await page(app, slug, 'en');
    expect((await prisma.translationMemory.findFirstOrThrow({ where })).lastUsedAt).toEqual(fresh.lastUsedAt);
    const old = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    await prisma.translationMemory.updateMany({ where, data: { lastUsedAt: old } });
    await page(app, slug, 'en');
    expect((await prisma.translationMemory.findFirstOrThrow({ where })).lastUsedAt.getTime()).toBeGreaterThan(old.getTime() + 24 * 60 * 60 * 1000);
  });

  it('same language never calls provider: the French page shows the original', async () => {
    const { slug } = await bookWith('fr', [{ text: `${NOTES} (fr)`, lang: 'fr' }]);
    const before = fake.calls.length;
    for (const language of ['fr', undefined, 'de']) {
      const res = await page(app, slug, language);
      expect(res.body.offers[0].description).toEqual({ value: `${NOTES} (fr)`, original: `${NOTES} (fr)`, sourceLang: 'fr', lang: 'fr', status: 'same-language' });
    }
    expect(fake.calls.length).toBe(before);
  });

  it('two offers with the same text: one provider call, one memory entry; no description stays null', async () => {
    const text = `${NOTES} (deux)`;
    const { slug } = await bookWith('twins', [
      { text, lang: 'fr' },
      { text, lang: 'fr' },
      { text: null, lang: null },
    ]);
    const before = fake.textsSent;
    const res = await page(app, slug, 'en');
    expect(res.body.offers.map((o: { description: { status: string } | null }) => o.description?.status ?? null)).toEqual(['translated', 'translated', null]);
    expect(fake.textsSent).toBe(before + 1);
  });

  it('a legacy description of unknown language is sent as auto; the detected language goes to the memory, not the listing', async () => {
    const text = `${NOTES} (ancienne)`;
    const { slug, listingIds } = await bookWith('legacy', [{ text, lang: null }]);
    const res = await page(app, slug, 'en');
    expect(fake.calls.at(-1)!.request.sourceLang).toBeNull();
    expect(res.body.offers[0].description).toMatchObject({ status: 'translated', sourceLang: 'fr', lang: 'en' });
    expect(await prisma.translationMemory.count({ where: { detectedSourceLang: 'fr', text: `[en] ${text}` } })).toBe(1);
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: listingIds[0]! } })).descriptionLang).toBeNull();
  });

  it('a provider error leaves the original, failed, and the page still answers', async () => {
    const { slug } = await bookWith('fail', [{ text: `${NOTES} (panne)`, lang: 'fr' }]);
    fake.configure({ failWith: new Error('provider down') });
    const res = await page(app, slug, 'en');
    expect(res.body.offers[0].description).toEqual({ value: `${NOTES} (panne)`, original: `${NOTES} (panne)`, sourceLang: 'fr', lang: 'fr', status: 'failed' });
  });

  it('a provider past 4 s: the page answers with the original within the budget', async () => {
    const { slug } = await bookWith('slow', [{ text: `${NOTES} (lent)`, lang: 'fr' }]);
    fake.configure({ latencyMs: 30_000 });
    const started = Date.now();
    const res = await page(app, slug, 'en');
    const took = Date.now() - started;
    expect(res.body.offers[0].description).toMatchObject({ value: `${NOTES} (lent)`, status: 'failed' });
    expect(took).toBeGreaterThanOrEqual(3_900);
    expect(took).toBeLessThan(8_000);
  });

  describe('the seller writes and reads the original', () => {
    let ip = nextIp();
    const http = () => {
      const agent = request(app.getHttpServer());
      const at = <T extends request.Test>(test: T) => test.set('x-binah-client-ip', ip).set('x-binah-edge', PROOF);
      return { get: (url: string) => at(agent.get(url)), post: (url: string) => at(agent.post(url)), patch: (url: string) => at(agent.patch(url)) };
    };
    beforeEach(() => {
      ip = nextIp();
    });

    async function seller(label: string, locale: 'fr' | 'en' | null) {
      const email = `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
      const res = await http().post('/v1/auth/register').send({ name: label, email, password: READER_PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
      const user = await prisma.user.update({ where: { email }, data: { role: 'SELLER', locale }, select: { id: true } });
      const slug = `${PREFIX}${label}-${randomUUID().slice(0, 8)}`;
      const store = await prisma.store.create({
        data: { slug, name: `Boutique ${label}`, district: 'Bastos', ownerId: user.id, status: 'APPROVED', reviewedAt: new Date(), reviewedById: user.id },
      });
      created.storeIds.push(store.id);
      return { cookie: cookieHeader(res), store };
    }

    async function photo(storeId: string) {
      const upload = await prisma.photoUpload.create({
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
      return upload.id;
    }

    async function list(me: { cookie: string; store: { id: string } }, label: string, description: string, language = 'fr') {
      const title = `Titre ${label} ${randomUUID().slice(0, 6)}`;
      const res = await http()
        .post('/v1/seller/listings')
        .set('Cookie', me.cookie)
        .set('Accept-Language', language)
        .send({ book: { title, author: 'Auteur Témoin' }, condition: 'GOOD', priceXaf: 2500, publish: true, description, photoUploadIds: [await photo(me.store.id)] })
        .expect(201);
      const listing = await prisma.listing.findUniqueOrThrow({ where: { id: res.body.id }, include: { book: { select: { id: true, slug: true } } } });
      created.bookIds.push(listing.book.id);
      return listing;
    }

    it('seller listing is the original: written in the account’s language, read back as written, never translated', async () => {
      const me = await seller('vendeur-fr', 'fr');
      const listing = await list(me, 'fr', NOTES, 'en');
      // The account's language wins over the page's.
      expect(listing.descriptionLang).toBe('fr');
      const reader = await page(app, listing.book.slug, 'en');
      expect(reader.body.offers[0].description.value).toBe(`[en] ${NOTES}`);
      const before = fake.calls.length;
      const mine = await http().get(`/v1/seller/listings/${listing.id}`).set('Cookie', me.cookie).set('Accept-Language', 'en').expect(200);
      expect(mine.body.description).toBe(NOTES);
      expect(fake.calls.length).toBe(before);
    });

    it('an account with no language: the page’s; a new description, a new language; none without one', async () => {
      const me = await seller('vendeur-sans', null);
      const listing = await list(me, 'sans', 'Light pencil notes', 'en-GB,en;q=0.9');
      expect(listing.descriptionLang).toBe('en');
      await http().patch(`/v1/seller/listings/${listing.id}`).set('Cookie', me.cookie).set('Accept-Language', 'fr').send({ description: 'Coins usés' }).expect(200);
      expect((await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } })).descriptionLang).toBe('fr');
      await http().patch(`/v1/seller/listings/${listing.id}`).set('Cookie', me.cookie).set('Accept-Language', 'en').send({ priceXaf: 3000 }).expect(200);
      expect((await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } })).descriptionLang).toBe('fr');
      // The form saves every field: the same text sent again from an English page keeps its language.
      await http().patch(`/v1/seller/listings/${listing.id}`).set('Cookie', me.cookie).set('Accept-Language', 'en').send({ priceXaf: 3100, description: '  Coins usés ' }).expect(200);
      expect((await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } })).descriptionLang).toBe('fr');
      await http().patch(`/v1/seller/listings/${listing.id}`).set('Cookie', me.cookie).send({ description: null }).expect(200);
      expect(await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } })).toMatchObject({ description: null, descriptionLang: null });
    });
  });

  describe('without a key and without the fake', () => {
    const saved = { provider: process.env.TRANSLATION_PROVIDER, key: process.env.DEEPL_API_KEY };
    let bare: INestApplication;

    beforeAll(async () => {
      process.env.TRANSLATION_PROVIDER = '';
      process.env.DEEPL_API_KEY = '';
      bare = await boot();
    });

    afterAll(async () => {
      process.env.TRANSLATION_PROVIDER = saved.provider;
      process.env.DEEPL_API_KEY = saved.key;
      await bare.close();
    });

    it('no provider serves original not-configured: the API is up and the page shows the original', async () => {
      const { slug } = await bookWith('nokey', [{ text: `${NOTES} (sans clé)`, lang: 'fr' }]);
      const res = await page(bare, slug, 'en');
      expect(res.body.offers[0].description).toEqual({ value: `${NOTES} (sans clé)`, original: `${NOTES} (sans clé)`, sourceLang: 'fr', lang: 'fr', status: 'not-configured' });
      await request(bare.getHttpServer()).get('/v1/health').expect(200);
    });
  });
});
