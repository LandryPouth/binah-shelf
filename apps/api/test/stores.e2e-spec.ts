import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import type {
  BookCondition,
  City,
  StoreSpeciality,
  StoreStatus,
} from '../src/generated/prisma/enums.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { TRANSLATION_SWITCH_ID } from '../src/translation/translation-switch.service.js';
import { createWork } from './fixtures/works.js';

/** This file's own prefix: the shops and books it creates start with it and are deleted by it. */
const PREFIX = 'e2e-stores-';

/**
 * A speciality only this file's shops carry (the seed's have none): `?speciality=` narrows the
 * list to them, so the city counts are theirs alone.
 */
const MINE: StoreSpeciality = 'ANGLAIS';

/** Every field a public shop may show; anything else is a leak (criterion 4). */
const LIST_FIELDS = [
  'city',
  'conditions',
  'district',
  'inStock',
  'name',
  'slug',
  'specialities',
  'tagline',
];
// Story 03-07 adds exactly « À propos » and « Horaires », live values only.
const PAGE_FIELDS = [
  'about',
  'activityType',
  'address',
  'city',
  'district',
  'hours',
  'inStock',
  'name',
  'since',
  'slug',
  'specialities',
  'tagline',
  'usedInStock',
];

type ListItem = {
  slug: string;
  name: string;
  city: string;
  inStock: number;
  conditions: string[];
};

describe("public shops (story 03-05): the list and a shop's page", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  const run = randomUUID().slice(0, 6);

  async function shop(
    label: string,
    data: {
      city?: City;
      status?: StoreStatus;
      specialities?: StoreSpeciality[];
    } & Record<string, unknown> = {},
  ) {
    const {
      city = 'YAOUNDE',
      status = 'APPROVED',
      specialities = [MINE],
      ...rest
    } = data;
    return prisma.store.create({
      data: {
        slug: `${PREFIX}${label.toLowerCase().replace(/ /g, '-')}-${run}`,
        name: `${label} ${run}`,
        district: 'Bastos',
        city,
        status,
        specialities,
        ...rest,
      },
    });
  }

  async function copies(
    storeId: string,
    ...list: Array<{ condition: BookCondition; quantity: number }>
  ) {
    for (const { condition, quantity } of list) {
      const book = await createWork(prisma, {
        slug: `${PREFIX}${randomUUID().slice(0, 8)}`,
        title: `${PREFIX}livre ${run}`,
        author: 'Plume Publique',
      });
      await prisma.listing.create({
        data: {
          bookId: book.id,
          editionId: book.editionId,
          storeId,
          priceXaf: 2500,
          condition,
          quantity,
        },
      });
    }
  }

  const list = async (query: Record<string, string> = {}) =>
    (
      await http()
        .get('/v1/stores')
        .query({ speciality: MINE, ...query })
        .expect(200)
    ).body as { items: ListItem[]; cities: unknown[] };

  async function cleanUp(): Promise<void> {
    const shops = await prisma.store.findMany({
      where: { slug: { startsWith: PREFIX } },
      select: { id: true },
    });
    const ids = shops.map((s) => s.id);
    await prisma.listing.deleteMany({
      where: {
        OR: [
          { storeId: { in: ids } },
          { book: { slug: { startsWith: PREFIX } } },
        ],
      },
    });
    await prisma.book.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.store.deleteMany({ where: { id: { in: ids } } });
  }

  let ango: { slug: string; name: string };
  let bastos: { slug: string; name: string };
  let akwa: { slug: string; name: string };
  let pending: { slug: string };
  let empty: { slug: string; name: string };
  let switchWas = false;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    await cleanUp();
    // Story 12-05: translation is off until the owner turns it on. The shop page below reads a
    // tagline whose language the translator detects, so this file reads it on (put back after).
    switchWas = (await prisma.translationSwitch.findUniqueOrThrow({ where: { id: TRANSLATION_SWITCH_ID } })).enabled;
    await prisma.translationSwitch.update({ where: { id: TRANSLATION_SWITCH_ID }, data: { enabled: true } });

    // Named so that the order by name is not the order of creation.
    bastos = await shop('Bastos Livres');
    ango = await shop('Ango', {
      tagline: 'Des classiques et des occasions.',
      address: 'Rue 1.839, face à la pharmacie',
      activityType: 'SHOP_WITH_PREMISES',
    });
    akwa = await shop('Comptoir Akwa', { city: 'DOUALA', district: 'Akwa' });
    pending = await shop('Attente', {
      status: 'PENDING',
      submittedAt: new Date(),
    });
    // Approved, in another speciality list: no copies at all.
    empty = await shop('Rayon Vide', { specialities: [] });

    // Ango: new and used in stock (25 copies, 6 used). Bastos: new only, its used one sold out.
    // Akwa: used only. The pending shop has copies, which nobody sees.
    await copies(
      (await prisma.store.findUniqueOrThrow({ where: { slug: ango.slug } })).id,
      { condition: 'NEW', quantity: 19 },
      { condition: 'GOOD', quantity: 6 },
    );
    await copies(
      (await prisma.store.findUniqueOrThrow({ where: { slug: bastos.slug } }))
        .id,
      { condition: 'NEW', quantity: 2 },
      { condition: 'ACCEPTABLE', quantity: 0 },
    );
    await copies(
      (await prisma.store.findUniqueOrThrow({ where: { slug: akwa.slug } })).id,
      { condition: 'VERY_GOOD', quantity: 1 },
    );
    await copies(
      (await prisma.store.findUniqueOrThrow({ where: { slug: pending.slug } }))
        .id,
      { condition: 'GOOD', quantity: 3 },
    );
  });

  afterAll(async () => {
    await cleanUp();
    await prisma.translationSwitch.update({ where: { id: TRANSLATION_SWITCH_ID }, data: { enabled: switchWas } });
    await app.close();
  });

  it('lists approved shops with city counts', async () => {
    const body = await list();
    expect(body.items.map((s) => s.slug)).toEqual([
      ango.slug,
      bastos.slug,
      akwa.slug,
    ]);
    expect(body.cities).toEqual([
      { city: 'YAOUNDE', count: 2 },
      { city: 'DOUALA', count: 1 },
    ]);
    expect(body.items.find((s) => s.slug === ango.slug)).toMatchObject({
      inStock: 25,
      conditions: ['NEW', 'USED'],
    });
    expect(body.items.find((s) => s.slug === bastos.slug)).toMatchObject({
      inStock: 2,
      conditions: ['NEW'],
    });
    expect(body.items.find((s) => s.slug === akwa.slug)).toMatchObject({
      inStock: 1,
      conditions: ['USED'],
    });

    // With no filter: every approved shop, the empty one included, never the pending one.
    const all = (
      (await http().get('/v1/stores').expect(200)).body as { items: ListItem[] }
    ).items.map((s) => s.slug);
    expect(all).toEqual(
      expect.arrayContaining([ango.slug, bastos.slug, akwa.slug, empty.slug]),
    );
    expect(all).not.toContain(pending.slug);

    // The city narrows the items, not the chips' counts.
    const douala = await list({ city: 'DOUALA' });
    expect(douala.items.map((s) => s.slug)).toEqual([akwa.slug]);
    expect(douala.cities).toEqual(body.cities);
  });

  it('condition filter', async () => {
    const used = await list({ condition: 'USED' });
    // Bastos's used copy is sold out: it has no used copy in stock.
    expect(used.items.map((s) => s.slug)).toEqual([ango.slug, akwa.slug]);
    expect(used.cities).toEqual([
      { city: 'YAOUNDE', count: 1 },
      { city: 'DOUALA', count: 1 },
    ]);
    expect((await list({ condition: 'NEW' })).items.map((s) => s.slug)).toEqual(
      [ango.slug, bastos.slug],
    );

    for (const query of [
      { condition: 'GOOD' },
      { city: 'PARIS' },
      { speciality: 'POLAR' },
      { owner: 'x' },
    ]) {
      const res = await http().get('/v1/stores').query(query).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
  });

  it('public responses hold no private field', async () => {
    const admin = await prisma.user.create({
      data: {
        email: `${PREFIX}admin-${run}@example.com`,
        name: `${PREFIX}admin`,
        passwordHash: '',
        role: 'ADMIN',
      },
    });
    try {
      // An approved shop with all its private fields set: an owner, a number, a review note.
      await prisma.store.update({
        where: { slug: ango.slug },
        data: {
          phone: '+237690000123',
          reviewNote: `Note privée ${run}`,
          ownerId: admin.id,
          reviewedById: admin.id,
          reviewedAt: new Date(Date.UTC(2026, 10, 14)),
        },
      });
      const listed = (await list()).items.find((s) => s.slug === ango.slug)!;
      expect(Object.keys(listed).sort()).toEqual(LIST_FIELDS);
      const page = (await http().get(`/v1/stores/${ango.slug}`).expect(200))
        .body as Record<string, unknown>;
      expect(Object.keys(page).sort()).toEqual(PAGE_FIELDS);
      expect(page).toEqual({
        slug: ango.slug,
        name: ango.name,
        city: 'YAOUNDE',
        district: 'Bastos',
        // Story 12-06: a shop's own words as a French reader reads them (the shop's language detected: French).
        tagline: {
          value: 'Des classiques et des occasions.',
          original: 'Des classiques et des occasions.',
          sourceLang: 'fr',
          lang: 'fr',
          status: 'same-language',
        },
        address: 'Rue 1.839, face à la pharmacie',
        about: null,
        hours: null,
        specialities: [MINE],
        activityType: 'SHOP_WITH_PREMISES',
        since: '2026-11-01',
        inStock: 25,
        usedInStock: 6,
      });
      // Story 12-06: a shop's words carry their own translation `status`; checked for its keys, then
      // read as their texts (value and original), so a store's status anywhere else still fails the scan below.
      const LOCALIZED_KEYS = ['lang', 'original', 'sourceLang', 'status', 'value'];
      const words = (row: Record<string, unknown>) =>
        Object.fromEntries(
          Object.entries(row).map(([key, value]) => {
            if (key !== 'tagline' && key !== 'about') return [key, value];
            if (value === null) return [key, null];
            expect(Object.keys(value as object).sort()).toEqual(LOCALIZED_KEYS);
            // Both texts the reader can get: the translation and the original (review 1).
            const { value: text, original } = value as { value: string; original: string };
            return [key, { text, original }];
          }),
        );
      for (const body of [JSON.stringify(words(listed as unknown as Record<string, unknown>)), JSON.stringify(words(page))]) {
        for (const secret of [
          '+237690000123',
          `Note privée ${run}`,
          admin.id,
          'APPROVED',
          'status',
          'owner',
          'phone',
          'review',
        ])
          expect(body).not.toContain(secret);
      }
    } finally {
      await prisma.store.update({
        where: { slug: ango.slug },
        data: {
          ownerId: null,
          reviewedById: null,
          reviewedAt: null,
          phone: null,
          reviewNote: null,
        },
      });
      await prisma.user.delete({ where: { id: admin.id } });
    }
  });

  it('approved shop with no copies answers 200', async () => {
    const page = await http().get(`/v1/stores/${empty.slug}`).expect(200);
    expect(page.body).toMatchObject({
      slug: empty.slug,
      inStock: 0,
      usedInStock: 0,
      specialities: [],
    });
    // Its copies come from the search's shop filter (06-02): none here, and that is an answer.
    const search = await http()
      .get('/v1/search')
      .query({ store: empty.slug })
      .expect(200);
    expect(search.body).toMatchObject({ total: 0, items: [] });

    // A pending shop: 404 as an unknown slug, its copies in no search.
    const hidden = await http().get(`/v1/stores/${pending.slug}`).expect(404);
    const unknown = await http()
      .get(`/v1/stores/${PREFIX}nobody-${run}`)
      .expect(404);
    expect(hidden.body.error).toMatchObject({
      code: 'STORE_NOT_FOUND',
      message: unknown.body.error.message,
    });
    expect(
      (
        await http()
          .get('/v1/search')
          .query({ store: pending.slug })
          .expect(200)
      ).body.total,
    ).toBe(0);
  });

  it("the shop page's copies: one per copy from GET /v1/search/copies, its words and filters (story 04-10)", async () => {
    const first = await http()
      .get('/v1/search/copies')
      .query({ store: ango.slug })
      .expect(200);
    // Two listings (19 new, 6 used): one item each, the page's figure counts copies.
    expect(first.body).toMatchObject({ total: 2, next: null, page: 1 });
    expect(first.body.items.map((item: { store: { slug: string } }) => item.store.slug)).toEqual([ango.slug, ango.slug]);
    const narrowed = await http()
      .get('/v1/search/copies')
      .query({ store: ango.slug, q: 'Plume Publique' })
      .expect(200);
    expect(narrowed.body.total).toBe(2);
    const nothing = await http()
      .get('/v1/search/copies')
      .query({ store: ango.slug, q: 'Introuvable Zzz' })
      .expect(200);
    expect(nothing.body.total).toBe(0);
    // A pending shop's copies are in no list.
    expect((await http().get('/v1/search/copies').query({ store: pending.slug }).expect(200)).body.total).toBe(0);
    // A shop's list only: no `store`, no list.
    const refused = await http().get('/v1/search/copies').query({ q: 'Plume Publique' }).expect(400);
    expect(refused.body.error.code).toBe('INVALID_FILTER');
  });

  it("a shop's two copies of one book: two cards on its page, one book in the search, every copy once across pages (story 04-10)", async () => {
    // Outside this file's speciality list, so the shop list's counts stay its own.
    const twice = await shop('Deux Fois', { specialities: [] });
    const work = await createWork(prisma, { slug: `${PREFIX}twice-${run}`, title: `${PREFIX}deux ${run}`, author: 'Plume Publique' });
    const listings = [];
    for (let i = 0; i < 26; i++)
      listings.push(
        await prisma.listing.create({
          data: { bookId: work.id, editionId: work.editionId, storeId: twice.id, priceXaf: 1000 + (i % 5) * 100, condition: i % 2 ? 'GOOD' : 'NEW', quantity: 1 },
        }),
      );
    const books = await http().get('/v1/search').query({ store: twice.slug }).expect(200);
    expect(books.body).toMatchObject({ total: 1, items: [{ slug: work.slug, shopsCount: 1, minPriceXaf: 1000 }] });

    for (const sort of ['relevance', 'price-asc', 'price-desc', 'newest']) {
      const seen: string[] = [];
      let res = await http().get('/v1/search/copies').query({ store: twice.slug, sort }).expect(200);
      expect(res.body.total).toBe(26);
      seen.push(...res.body.items.map((item: { listingId: string }) => item.listingId));
      expect(res.body.next).not.toBeNull();
      // The search's cursor is not this list's, nor the other way round.
      expect((await http().get('/v1/search').query({ store: twice.slug, sort, after: res.body.next }).expect(400)).body.error.code).toBe('INVALID_CURSOR');
      res = await http().get('/v1/search/copies').query({ store: twice.slug, sort, after: res.body.next }).expect(200);
      seen.push(...res.body.items.map((item: { listingId: string }) => item.listingId));
      expect(res.body).toMatchObject({ page: 2, next: null });
      expect([...seen].sort()).toEqual(listings.map((l) => l.id).sort());
      const byNumber = await http().get('/v1/search/copies').query({ store: twice.slug, sort, page: 2 }).expect(200);
      expect(byNumber.body.items.map((item: { listingId: string }) => item.listingId)).toEqual(seen.slice(24));
    }
    expect(books.body.next).toBeNull();
  });

  it("a book cursor sent to a shop's copies is refused (INVALID_CURSOR, review P3-5)", async () => {
    // 25 books in one shop: the search's first page has a `next`, a cursor of books.
    const many = await shop('Vingt Cinq', { specialities: [] });
    for (let i = 0; i < 25; i++) {
      const work = await createWork(prisma, { slug: `${PREFIX}many-${run}-${i}`, title: `${PREFIX}livre ${run} ${i}`, author: 'Plume Publique' });
      await prisma.listing.create({ data: { bookId: work.id, editionId: work.editionId, storeId: many.id, priceXaf: 1000 + i * 10, condition: 'GOOD', quantity: 1 } });
    }
    for (const sort of ['relevance', 'price-asc', 'price-desc', 'newest']) {
      const books = await http().get('/v1/search').query({ store: many.slug, sort }).expect(200);
      expect(books.body.total).toBe(25);
      expect(books.body.next).not.toBeNull();
      // Same shop, same sort: only the list differs, and the copies' list takes no book cursor.
      const refused = await http().get('/v1/search/copies').query({ store: many.slug, sort, after: books.body.next }).expect(400);
      expect(refused.body.error.code, sort).toBe('INVALID_CURSOR');
      // Its own list goes on with the same cursor.
      expect((await http().get('/v1/search').query({ store: many.slug, sort, after: books.body.next }).expect(200)).body.items).toHaveLength(1);
    }
  });
});
