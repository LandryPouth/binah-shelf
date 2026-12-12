import { randomUUID } from 'node:crypto';
import { type FakeTranslationProvider, TranslationService } from '@binah/translation/server';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { createWork } from '../fixtures/works.js';

/** Everything this file creates starts with this prefix and is deleted by it. */
const PREFIX = 'e2e-summary-';
const PROOF = process.env.EDGE_PROXY_SECRET!;
const SUMMARY = 'Trois femmes, un mariage, et ce que chacune tait.';

let ipCount = 0;
const nextIp = () => `10.47.${Math.floor(++ipCount / 250)}.${ipCount % 250}`;

describe('a book’s summary, translated on its page (story 12-06)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let fake: FakeTranslationProvider;
  const bookIds: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    const service = app.get(TranslationService, { strict: false });
    fake = (service as unknown as { options: { provider: FakeTranslationProvider } }).options.provider;
  });

  beforeEach(() => fake.configure({ latencyMs: 0, failWith: null, detectedSourceLang: 'fr' }));

  afterAll(async () => {
    await prisma.book.deleteMany({ where: { id: { in: bookIds } } });
    await prisma.translationMemory.deleteMany({ where: { provider: 'fake', text: { contains: PREFIX } } });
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
