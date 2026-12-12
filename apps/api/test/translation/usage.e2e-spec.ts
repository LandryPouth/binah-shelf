import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { type FakeTranslationProvider, TranslationService } from '@binah/translation/server';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { TRANSLATION_SWITCH_ID } from '../../src/translation/translation-switch.service.js';
import { createWork } from '../fixtures/works.js';

/** Everything this file creates starts with this prefix and is deleted by it. */
const PREFIX = 'e2e-translation-usage-';
const PROOF = process.env.EDGE_PROXY_SECRET!;
/** A shop's daily ceiling for this file: one short description passes, a second does not. */
const SHOP_DAILY = 80;

let ipCount = 0;
const nextIp = () => `10.45.${Math.floor(++ipCount / 250)}.${ipCount % 250}`;

describe('the register and the budgets, on the book page (story 12-05, R5–R6)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let switchWas = false;
  const saved = process.env.TRANSLATION_SHOP_DAILY_CHARACTERS;
  const created = { bookIds: [] as string[], storeIds: [] as string[] };

  beforeAll(async () => {
    process.env.TRANSLATION_SHOP_DAILY_CHARACTERS = String(SHOP_DAILY);
    const ref = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(ref.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    switchWas = (await prisma.translationSwitch.findUniqueOrThrow({ where: { id: TRANSLATION_SWITCH_ID } })).enabled;
    await prisma.translationSwitch.update({ where: { id: TRANSLATION_SWITCH_ID }, data: { enabled: true } });
  });

  afterAll(async () => {
    if (saved === undefined) delete process.env.TRANSLATION_SHOP_DAILY_CHARACTERS;
    else process.env.TRANSLATION_SHOP_DAILY_CHARACTERS = saved;
    await prisma.translationUsage.deleteMany({ where: { authorKey: { in: created.storeIds.map((id) => `store:${id}`) } } });
    await prisma.listing.deleteMany({ where: { bookId: { in: created.bookIds } } });
    await prisma.book.deleteMany({ where: { id: { in: created.bookIds } } });
    await prisma.store.deleteMany({ where: { id: { in: created.storeIds } } });
    await prisma.translationMemory.deleteMany({ where: { provider: 'fake' } });
    await prisma.translationSwitch.update({ where: { id: TRANSLATION_SWITCH_ID }, data: { enabled: switchWas } });
    await app.close();
  });

  async function shopWithBook(label: string, descriptions: string[]) {
    const store = await prisma.store.create({ data: { slug: `${PREFIX}${label}-${randomUUID().slice(0, 8)}`, name: `Boutique ${label}`, district: 'Bastos', city: 'DOUALA', status: 'APPROVED' } });
    created.storeIds.push(store.id);
    const slug = `${PREFIX}${label}-${randomUUID().slice(0, 8)}`;
    const book = await createWork(prisma, { slug, title: `Livre ${label}`, author: 'Test' });
    created.bookIds.push(book.id);
    let price = 2000;
    for (const description of descriptions) {
      await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: store.id, priceXaf: price++, condition: 'GOOD', quantity: 1, description, descriptionLang: 'fr' } });
    }
    return { slug, store };
  }

  const page = (slug: string) =>
    request(app.getHttpServer()).get(`/v1/books/${slug}`).set('x-binah-client-ip', nextIp()).set('x-binah-edge', PROOF).set('Accept-Language', 'en').expect(200);

  it('batch writes billed characters: today, that shop, the fake provider; no text in the register', async () => {
    const texts = ['Bon état général', 'Quelques pages cornées'];
    const { slug, store } = await shopWithBook('billed', texts);
    const res = await page(slug);
    expect(res.body.offers.map((o: { description: { status: string } }) => o.description.status)).toEqual(['translated', 'translated']);
    const rows = await prisma.translationUsage.findMany({ where: { authorKey: `store:${store.id}` } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ provider: 'fake', billedCharacters: texts.join('').length, calls: 1, failures: 0 });
    expect(rows[0]!.day.toISOString().slice(0, 10)).toBe(new Date().toISOString().slice(0, 10));
    expect(JSON.stringify(rows)).not.toMatch(/état|cornées/);
  });

  it('a phone in a description never reaches the provider: the contact screen withholds the text, skipped, nothing billed', async () => {
    const text = 'Pour le retrait appelez le 6 99 12 34 56';
    const { slug, store } = await shopWithBook('phone', [text]);
    const service = app.get(TranslationService, { strict: false });
    const fake = (service as unknown as { options: { provider: FakeTranslationProvider } }).options.provider;
    const sentBefore = fake.calls.length;
    const res = await page(slug);
    expect(res.body.offers[0].description).toMatchObject({ status: 'skipped', value: text });
    // Never reaches the provider: no call at all, not just no register row (review round 3).
    expect(fake.calls.slice(sentBefore)).toEqual([]);
    expect(await prisma.translationUsage.findMany({ where: { authorKey: `store:${store.id}` } })).toEqual([]);
  });

  it('shop over its daily budget: the original, skipped; another shop is still translated', async () => {
    const { store: spent } = await shopWithBook('spent', []);
    const day = new Date(new Date().toISOString().slice(0, 10));
    await prisma.translationUsage.create({ data: { day, authorKey: `store:${spent.id}`, provider: 'fake', billedCharacters: SHOP_DAILY, calls: 1, failures: 0 } });
    const slugSpent = `${PREFIX}spent-book-${randomUUID().slice(0, 8)}`;
    const book = await createWork(prisma, { slug: slugSpent, title: 'Livre dépensé', author: 'Test' });
    created.bookIds.push(book.id);
    await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: spent.id, priceXaf: 3000, condition: 'GOOD', quantity: 1, description: 'Dos légèrement plié', descriptionLang: 'fr' } });
    expect((await page(slugSpent)).body.offers[0].description).toMatchObject({ status: 'skipped', value: 'Dos légèrement plié' });
    const { slug: other } = await shopWithBook('fresh', ['Dos légèrement plié, bon état']);
    expect((await page(other)).body.offers[0].description.status).toBe('translated');
  });
});
