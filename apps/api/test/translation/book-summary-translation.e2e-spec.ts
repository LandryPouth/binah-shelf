import { randomUUID } from 'node:crypto';
import { type FakeTranslationProvider, TranslationService } from '@binah/translation/server';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { TRANSLATION_SWITCH_ID, TranslationSwitchService } from '../../src/translation/translation-switch.service.js';
import { createWork } from '../fixtures/works.js';

/** Everything this file creates starts with this prefix and is deleted by it. */
const PREFIX = 'e2e-summary-';
const PROOF = process.env.EDGE_PROXY_SECRET!;
const SUMMARY = 'Trois femmes, un mariage, et ce que chacune tait.';

let ipCount = 0;
const nextIp = () => `10.47.${Math.floor(++ipCount / 250)}.${ipCount % 250}`;

/**
 * Story 12-05: translation is off until the owner turns it on. These files read it on and put it
 * back as found; `switchTo` writes the row and drops this instance's 30 s cache, so a test sees
 * the switch it set at once.
 */
async function switchTo(app: INestApplication, enabled: boolean) {
  await app.get(PrismaService).translationSwitch.update({ where: { id: TRANSLATION_SWITCH_ID }, data: { enabled } });
  (app.get(TranslationSwitchService) as unknown as { cached: unknown }).cached = null;
}

describe('a book’s summary, translated on its page (story 12-06)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let fake: FakeTranslationProvider;
  const bookIds: string[] = [];
  let switchWas = false;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    const service = app.get(TranslationService, { strict: false });
    fake = (service as unknown as { options: { provider: FakeTranslationProvider } }).options.provider;
    switchWas = (await prisma.translationSwitch.findUniqueOrThrow({ where: { id: TRANSLATION_SWITCH_ID } })).enabled;
    await switchTo(app, true);
  });

  beforeEach(() => fake.configure({ latencyMs: 0, failWith: null, detectedSourceLang: 'fr' }));

  afterAll(async () => {
    await prisma.book.deleteMany({ where: { id: { in: bookIds } } });
    await prisma.translationMemory.deleteMany({ where: { provider: 'fake', text: { contains: PREFIX } } });
    await switchTo(app, switchWas);
    await app.close();
  });

  async function book(label: string, summary: string | null, summaryLang: 'fr' | 'en' | null) {
    const slug = `${PREFIX}${label}-${randomUUID().slice(0, 8)}`;
    const text = summary === null ? null : `${summary} ${slug}`;
    const work = await createWork(prisma, { slug, title: `Livre ${label}`, author: 'Test', summary: text, summaryLang });
    bookIds.push(work.id);
    return { slug, summary: text };
  }

  const page = (slug: string, language?: string) => {
    const req = request(app.getHttpServer()).get(`/v1/books/${slug}`).set('x-binah-client-ip', nextIp()).set('x-binah-edge', PROOF);
    return (language ? req.set('Accept-Language', language) : req).expect(200);
  };

  it('en reader gets summary: translated, the original kept, lang en; the French page reads it as written', async () => {
    const b = await book('en', SUMMARY, 'fr');
    const before = fake.calls.length;
    const res = await page(b.slug, 'en');
    expect(res.body.summary).toEqual({ value: `[en] ${b.summary}`, original: b.summary, sourceLang: 'fr', lang: 'en', status: 'translated' });
    expect(fake.calls.length).toBe(before + 1);
    // Only the summary: never the title or the author.
    expect(fake.calls.at(-1)!.texts).toEqual([b.summary]);
    expect((await page(b.slug, 'fr')).body.summary).toEqual({ value: b.summary, original: b.summary, sourceLang: 'fr', lang: 'fr', status: 'same-language' });
  });

  it('a second English read comes from the memory: one entry per target, whichever shops sell the book', async () => {
    const b = await book('cache', SUMMARY, 'fr');
    await page(b.slug, 'en');
    const before = fake.calls.length;
    expect((await page(b.slug, 'en')).body.summary).toMatchObject({ value: `[en] ${b.summary}`, status: 'cached' });
    expect(fake.calls.length).toBe(before);
  });

  it('switch off: the summary shows as written, no label, nothing sent (criterion 5)', async () => {
    const b = await book('eteint', SUMMARY, 'fr');
    await switchTo(app, false);
    try {
      const before = fake.calls.length;
      expect((await page(b.slug, 'en')).body.summary).toEqual({ value: b.summary, original: b.summary, sourceLang: 'fr', lang: 'fr', status: 'disabled' });
      expect(fake.calls.length).toBe(before);
    } finally {
      await switchTo(app, true);
    }
  });

  it('a book with no summary: null, nothing sent', async () => {
    const b = await book('none', null, null);
    const before = fake.calls.length;
    expect((await page(b.slug, 'en')).body.summary).toBeNull();
    expect(fake.calls.length).toBe(before);
  });

  it('the database refuses a summary language without a summary', async () => {
    await expect(book('orphan', null, 'fr')).rejects.toThrow(/Book_summaryLang_with_summary/);
  });
});
