import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { SITEMAP_PAGE_SIZE, sitemapPaging } from '../src/common/sitemap/sitemap.dto.js';
import type { ListingStatus, StoreStatus } from '../src/generated/prisma/enums.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createWork } from './fixtures/works.js';
import { pairWorld } from './fixtures/pair.js';

/** This file's own prefix: its shops and books start with it, and are deleted by it. */
const PREFIX = 'e2e-sitemap-';
/** A cursor just before every slug of this file (`e2e-sitemap` < `e2e-sitemap-…`): its pages hold only them, then later slugs. */
const BEFORE_MINE = 'e2e-sitemap';

type Page = { items: { slug: string; updatedAt: string }[]; nextCursor: string | null };

describe('sitemap (story 14-06): the public books and approved shops, by slug', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  const run = randomUUID().slice(0, 6);
  const slug = (label: string) => `${PREFIX}${run}-${label}`;

  async function shop(label: string, status: StoreStatus) {
    return prisma.store.create({
      data: {
        slug: slug(label),
        name: `${label} ${run}`,
        district: 'Bastos',
        city: 'YAOUNDE',
        status,
        ...(status === 'PENDING' ? { submittedAt: new Date() } : {}),
      },
    });
  }

  async function book(label: string, storeId: string, status: ListingStatus | 'NEVER_PUBLISHED', quantity = 1) {
    const work = await createWork(prisma, { slug: slug(label), title: `${label} ${run}`, author: 'Plume Publique' });
    await prisma.listing.create({
      data: {
        bookId: work.id,
        editionId: work.editionId,
        storeId,
        priceXaf: 2500,
        condition: 'GOOD',
        quantity,
        status: status === 'NEVER_PUBLISHED' ? 'DRAFT' : status,
        ...(status === 'NEVER_PUBLISHED' ? { publishedAt: null } : {}),
      },
    });
    return work;
  }

  async function cleanUp(): Promise<void> {
    await prisma.listing.deleteMany({ where: { book: { slug: { startsWith: PREFIX } } } });
    await prisma.book.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.store.deleteMany({ where: { slug: { startsWith: PREFIX } } });
  }

  /** Every slug of this file the endpoint lists, read page by page from just before them. */
  async function mine(path: string): Promise<string[]> {
    const slugs: string[] = [];
    let cursor: string | null = BEFORE_MINE;
    while (cursor) {
      const page: Page = (await http().get(path).query({ cursor }).expect(200)).body;
      const ours = page.items.filter((item) => item.slug.startsWith(PREFIX));
      slugs.push(...ours.map((item) => item.slug));
      // Past this file's slugs: the rest is someone else's.
      cursor = ours.length === page.items.length ? page.nextCursor : null;
    }
    return slugs;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    // Small pages, so the cursor is walked over this file's few rows.
    sitemapPaging.size = 2;
    await cleanUp();

    const ango = await shop('ango', 'APPROVED');
    const bastos = await shop('bastos', 'APPROVED');
    const waiting = await shop('attente', 'PENDING');
    await book('a-en-stock', ango.id, 'PUBLISHED', 2);
    await book('b-epuise', bastos.id, 'PUBLISHED', 0);
    await book('c-retire', ango.id, 'WITHDRAWN');
    await book('d-brouillon', ango.id, 'NEVER_PUBLISHED');
    await book('e-boutique-en-attente', waiting.id, 'PUBLISHED', 3);
  });

  afterAll(async () => {
    sitemapPaging.size = SITEMAP_PAGE_SIZE;
    await cleanUp();
    await app.close();
  });

  it('lists every book a shop published, in stock, sold out or withdrawn, never a draft nor a pending shop\'s only book', async () => {
    expect(await mine('/v1/sitemap/books')).toEqual([slug('a-en-stock'), slug('b-epuise'), slug('c-retire')]);
  });

  it('lists the approved shops only', async () => {
    expect(await mine('/v1/sitemap/stores')).toEqual([slug('ango'), slug('bastos')]);
  });

  it('answers the slug, when it changed and the book’s addresses, nothing else', async () => {
    const page: Page = (await http().get('/v1/sitemap/books').query({ cursor: BEFORE_MINE }).expect(200)).body;
    const first = page.items[0]!;
    expect(Object.keys(first).sort()).toEqual(['addresses', 'slug', 'updatedAt']);
    // A book of one title: both languages at its one address (story 15-14).
    expect((first as unknown as { addresses: unknown }).addresses).toEqual({ fr: first.slug, en: first.slug });
    expect(new Date(first.updatedAt).toISOString()).toBe(first.updatedAt);
    expect(page.items).toHaveLength(2);
    expect(page.nextCursor).toBe(page.items[1]!.slug);
  });

  it('dates a book by its latest published copy when that changed after the book (a new price is a change)', async () => {
    const later = new Date(Date.now() + 60_000);
    const listing = await prisma.listing.findFirstOrThrow({ where: { book: { slug: slug('a-en-stock') } } });
    await prisma.$executeRaw`UPDATE "Listing" SET "updatedAt" = ${later} WHERE "id" = ${listing.id}`;
    const page: Page = (await http().get('/v1/sitemap/books').query({ cursor: BEFORE_MINE }).expect(200)).body;
    expect(page.items.find((item) => item.slug === slug('a-en-stock'))!.updatedAt).toBe(later.toISOString());
  });

  it('takes a numbered slug past the slug length as a cursor (a 100-character base plus « -12 »)', async () => {
    await http().get('/v1/sitemap/books').query({ cursor: `${'a'.repeat(100)}-12` }).expect(200);
    await http().get('/v1/sitemap/books').query({ cursor: 'a'.repeat(200) }).expect(400);
  });

  it('refuses a cursor that is not a slug', async () => {
    await http().get('/v1/sitemap/stores').query({ cursor: "x' OR 1=1" }).expect(400);
    await http().get('/v1/sitemap/books').query({ cursor: 'A' }).expect(400);
  });

  describe('one entry per book (story 15-14, criterion 9)', () => {
    const world = pairWorld(`${PREFIX}pair-`, () => prisma);
    afterEach(() => world.cleanUp());

    type Entry = { slug: string; updatedAt: string; addresses: { fr: string; en: string } };
    /** Every entry the books' sitemap lists for `slugs`, walking every page with its cursor. */
    async function entries(slugs: string[], size: number): Promise<Entry[]> {
      sitemapPaging.size = size;
      try {
        const found: Entry[] = [];
        let cursor: string | null = `${PREFIX}pair`;
        while (cursor) {
          const page: { items: Entry[]; nextCursor: string | null } = (await http().get('/v1/sitemap/books').query({ cursor }).expect(200)).body;
          found.push(...page.items.filter((item) => slugs.includes(item.addresses.fr) || slugs.includes(item.addresses.en)));
          cursor = page.items.some((item) => item.slug.startsWith(`${PREFIX}pair-`)) ? page.nextCursor : null;
        }
        return found;
      } finally {
        sitemapPaging.size = SITEMAP_PAGE_SIZE;
      }
    }

    it('the pair, in stock, sold out or withdrawn: one entry with its two canonical addresses, dated by either title; a cursor lists it once', async () => {
      const pair = await world.pair();
      const slugs = [pair.fr.slug, pair.en.slug];
      const expected = [{ slug: pair.fr.slug, addresses: { fr: pair.fr.slug, en: pair.en.slug }, updatedAt: expect.any(String) }];
      expect(await entries(slugs, SITEMAP_PAGE_SIZE)).toEqual(expected);
      expect(await entries(slugs, 1)).toEqual(expected);
      // A new price on either title dates the book.
      for (const [index, listing] of [pair.copies.english, pair.copies.first].entries()) {
        const later = new Date(Date.now() + (index + 1) * 60_000);
        await prisma.$executeRaw`UPDATE "Listing" SET "updatedAt" = ${later} WHERE "id" = ${listing.id}`;
        expect((await entries(slugs, SITEMAP_PAGE_SIZE))[0]!.updatedAt).toBe(later.toISOString());
      }
      await prisma.listing.updateMany({ where: { bookId: { in: [pair.fr.id, pair.en.id] } }, data: { quantity: 0 } });
      expect(await entries(slugs, SITEMAP_PAGE_SIZE)).toEqual(expected);
      await prisma.listing.updateMany({ where: { bookId: { in: [pair.fr.id, pair.en.id] } }, data: { status: 'WITHDRAWN' } });
      expect(await entries(slugs, SITEMAP_PAGE_SIZE)).toEqual(expected);
    });

    it('a book whose only published copies are on the newer title is listed once, by its oldest printing', async () => {
      const pair = await world.pair();
      await prisma.listing.deleteMany({ where: { bookId: pair.fr.id } });
      expect(await entries([pair.fr.slug, pair.en.slug], SITEMAP_PAGE_SIZE)).toEqual([
        { slug: pair.fr.slug, addresses: { fr: pair.fr.slug, en: pair.en.slug }, updatedAt: expect.any(String) },
      ]);
    });
  });
});
