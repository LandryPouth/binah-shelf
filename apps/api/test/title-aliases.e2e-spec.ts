import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import type { Role as UserRole } from '../src/generated/prisma/enums.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createAlias } from '../src/catalog/title-aliases/title-aliases.js';
import { createWork } from './fixtures/works.js';
import { proveSecondFactor } from './fixtures/second-factor.js';
import { TERMS_VERSION } from '../src/identity/public/index.js';

/** Everything this file creates starts with this prefix and is deleted by it. */
const PREFIX = 'e2e-aliases-';
const PASS = 'lecture8';
const PROOF = process.env.EDGE_PROXY_SECRET!;

/** A word no other book holds, per run: the titles below never meet the seed's or another run's. */
const TOKEN = `zq${randomUUID().replace(/[^a-f]/g, '').slice(0, 6)}`;
const AUTHOR = `Ferdinand Oyono ${TOKEN}`;

let ipCount = 0;
const nextIp = () => `10.53.${Math.floor(++ipCount / 250)}.${ipCount % 250}`;

function cookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown;
  const all = Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  return all.map((c) => c.split(';')[0]).join('; ');
}

type Card = { slug: string; title: string; matchedAlias: { title: string; language: string } | null };

describe('a book found by its title in another language (story 15-03)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ip = nextIp();
  const http = () => {
    const agent = request(app.getHttpServer());
    const at = <T extends request.Test>(test: T) => test.set('x-binah-client-ip', ip).set('x-binah-edge', PROOF);
    return {
      get: (url: string) => at(agent.get(url)),
      post: (url: string) => at(agent.post(url)),
      patch: (url: string) => at(agent.patch(url)),
      delete: (url: string) => at(agent.delete(url)),
    };
  };

  const search = async (q: string, lang?: 'fr' | 'en') =>
    (await http().get('/v1/search').query(lang ? { q, lang } : { q }).expect(200)).body as { items: Card[]; total: number };
  const slugs = (items: Card[]) => items.map((i) => i.slug);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
  });

  beforeEach(() => {
    ip = nextIp();
  });

  afterAll(async () => {
    const stores = await prisma.store.findMany({ where: { slug: { startsWith: PREFIX } }, select: { id: true } });
    const storeIds = stores.map((s) => s.id);
    const books = await prisma.book.findMany({ where: { OR: [{ slug: { startsWith: PREFIX } }, { author: AUTHOR }] }, select: { id: true } });
    const bookIds = books.map((b) => b.id);
    await prisma.listing.deleteMany({ where: { OR: [{ storeId: { in: storeIds } }, { bookId: { in: bookIds } }] } });
    await prisma.photoUpload.deleteMany({ where: { storeId: { in: storeIds } } });
    await prisma.book.deleteMany({ where: { id: { in: bookIds } } });
    await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
    const users = await prisma.user.findMany({ where: { email: { startsWith: PREFIX, endsWith: '@example.com' } }, select: { id: true } });
    const userIds = users.map((u) => u.id);
    await prisma.auditEntry.deleteMany({ where: { actorId: { in: userIds } } });
    await prisma.phoneVerification.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  async function account(label: string, role: UserRole = 'READER') {
    const email = `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
    const res = await http().post('/v1/auth/register').send({ name: label, email, password: PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
    const user = await prisma.user.update({ where: { email }, data: { role, emailVerifiedAt: new Date() }, select: { id: true } });
    if (role === 'ADMIN') await proveSecondFactor(prisma, user.id);
    if (role === 'ADMIN') {
      // The desk wants a verified phone too (as shop-review.e2e-spec.ts signs its admins in).
      const at = new Date();
      const phone = `+2376${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
      await prisma.phoneVerification.create({ data: { userId: user.id, phoneE164: phone, codeHash: 'a'.repeat(64), createdAt: at, expiresAt: at, consumedAt: at, verifiedAt: at } });
    }
    return { id: user.id, cookie: cookieHeader(res) };
  }

  async function seller(label: string) {
    const who = await account(label, 'SELLER');
    const store = await prisma.store.create({
      data: { slug: `${PREFIX}${label}-${randomUUID().slice(0, 8)}`, name: `Boutique ${label}`, district: 'Bastos', ownerId: who.id, status: 'APPROVED', reviewedAt: new Date(), reviewedById: who.id },
    });
    return { ...who, store };
  }

  /** A book of `language` with one copy in stock in a shop of its own. */
  async function onSale(label: string, title: string, language: string, author = AUTHOR) {
    const book = await createWork(prisma, { slug: `${PREFIX}${label}-${randomUUID().slice(0, 8)}`, title, author, language });
    const shop = await prisma.store.create({ data: { slug: `${PREFIX}shop-${label}-${randomUUID().slice(0, 8)}`, name: `Shop ${label}`, district: 'Bastos' } });
    await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: shop.id, priceXaf: 3000, condition: 'GOOD', quantity: 1 } });
    return book;
  }

  async function photo(storeId: string) {
    const upload = await prisma.photoUpload.create({
      data: { storeId, publicId: `${process.env.CLOUDINARY_FOLDER}/listings/${randomUUID()}`, status: 'READY', bytes: 1000, format: 'jpg', width: 1500, height: 2000, version: 1796411361n, readyAt: new Date() },
    });
    return [upload.id];
  }

  /** A seller lists a copy of `book` (typed as it is), with the other title `otherTitle`. */
  async function list(me: Awaited<ReturnType<typeof seller>>, book: { title: string; author: string }, otherTitle: unknown, status: number) {
    const photoUploadIds = await photo(me.store.id);
    return http()
      .post('/v1/seller/listings')
      .set('Cookie', me.cookie)
      .send({ book: { title: book.title, author: book.author }, condition: 'GOOD', priceXaf: 2500, publish: true, photoUploadIds, otherTitle })
      .expect(status);
  }

  const aliasesOf = (bookId: string) =>
    prisma.bookTitleAlias.findMany({ where: { bookId }, select: { title: true, language: true, source: true, linkedBookId: true, removedAt: true } });
  const rulesOf = (res: request.Response) => ((res.body.error?.details ?? []) as { rules: string[] }[]).flatMap((d) => d.rules);

  it('1. a seller types the other title: published at once, found on /en; a phone or the own title refused', async () => {
    const me = await seller('field');
    const book = await onSale('petit', `Le Petit Prince ${TOKEN}`, 'fr');
    await list(me, book, { title: `The Little Prince ${TOKEN}`, language: 'en' }, 201);
    expect(await aliasesOf(book.id)).toEqual([{ title: `The Little Prince ${TOKEN}`, language: 'en', source: 'SELLER', linkedBookId: null, removedAt: null }]);

    const found = await search(`little prince ${TOKEN}`, 'en');
    expect(found.items.find((i) => i.slug === book.slug)).toMatchObject({ title: `Le Petit Prince ${TOKEN}`, matchedAlias: { title: `The Little Prince ${TOKEN}`, language: 'en' } });

    const phone = await list(me, book, { title: 'Appelez le 677 12 34 56', language: 'en' }, 400);
    expect(rulesOf(phone)).toContain('TEXT_CONTAINS_PHONE');
    const link = await list(me, book, { title: 'Voir https://exemple.cm', language: 'en' }, 400);
    expect(rulesOf(link)).toContain('TEXT_CONTAINS_LINK');
    const same = await list(me, book, { title: `le petit PRINCE ${TOKEN}`, language: 'en' }, 400);
    expect(same.body.error.code).toBe('ALIAS_SAME_AS_TITLE');
    // Nothing of a refused write is kept: no copy, no title.
    expect(await prisma.listing.count({ where: { storeId: me.store.id } })).toBe(1);
    expect(await aliasesOf(book.id)).toHaveLength(1);
  });

  it('2. the form offers the book\'s live titles and catalogue books by the same author', async () => {
    const me = await seller('suggest');
    const vie = await onSale('vie-s', `Une vie de boy ${TOKEN} s`, 'fr');
    await prisma.bookTitleAlias.create({ data: { bookId: vie.id, title: `Houseboy ${TOKEN} ol`, language: 'en', source: 'OPEN_LIBRARY', sourceRef: 'OL123W' } });
    await onSale('house-s', `Houseboy ${TOKEN} cat`, 'en');
    await onSale('other-author', `Houseboy ${TOKEN} autre`, 'en', `Quelqu’un d’autre ${TOKEN}`);

    // The form knows the edition a suggestion filled (or the copy's), not the book.
    const res = await http().get(`/v1/seller/editions/${vie.editionId}/title-suggestions`).query({ language: 'en' }).set('Cookie', me.cookie).expect(200);
    expect(res.body.items).toEqual([
      { title: `Houseboy ${TOKEN} ol`, language: 'en', kind: 'ALIAS' },
      { title: `Houseboy ${TOKEN} cat`, language: 'en', kind: 'CATALOGUE' },
    ]);
    const reader = await account('suggest-reader');
    await http().get(`/v1/seller/editions/${vie.editionId}/title-suggestions`).query({ language: 'en' }).set('Cookie', reader.cookie).expect(403);
    const unknown = await http().get(`/v1/seller/editions/${randomUUID()}/title-suggestions`).query({ language: 'en' }).set('Cookie', me.cookie).expect(200);
    expect(unknown.body.items).toEqual([]);
  });

  it('3. a title and an author that match link two books both ways, never a title alone', async () => {
    const me = await seller('match');
    const vie = await onSale('vie', `Une vie de boy ${TOKEN}`, 'fr');
    const house = await onSale('house', `Houseboy ${TOKEN}`, 'en');
    const stranger = await onSale('stranger', `Houseboy ${TOKEN}`, 'en', `Autre Auteur ${TOKEN}`);
    await list(me, vie, { title: `Houseboy ${TOKEN}`, language: 'en' }, 201);

    // The seller's title keeps its source; the link (to a book on sale) is what weighs (review P1-2).
    expect(await aliasesOf(vie.id)).toEqual([{ title: `Houseboy ${TOKEN}`, language: 'en', source: 'SELLER', linkedBookId: house.id, removedAt: null }]);
    expect(await aliasesOf(house.id)).toEqual([{ title: `Une vie de boy ${TOKEN}`, language: 'fr', source: 'CATALOGUE_MATCH', linkedBookId: vie.id, removedAt: null }]);
    expect(await aliasesOf(stranger.id)).toEqual([]);

    // 4. Both found; the book in the page's language first; on /en, Houseboy carries no line.
    const fr = await search(`houseboy ${TOKEN}`, 'fr');
    expect(slugs(fr.items)[0]).toBe(vie.slug);
    expect(slugs(fr.items)).toContain(house.slug);
    expect(fr.items[0]!.matchedAlias).toEqual({ title: `Houseboy ${TOKEN}`, language: 'en' });
    const en = await search(`houseboy ${TOKEN}`, 'en');
    const enSlugs = slugs(en.items);
    expect(enSlugs.indexOf(house.slug)).toBeGreaterThanOrEqual(0);
    expect(enSlugs.indexOf(house.slug)).toBeLessThan(enSlugs.indexOf(vie.slug));
    expect(en.items.find((i) => i.slug === house.slug)!.matchedAlias).toBeNull();

    // 9. The book page lists the title, with a link to the linked book on sale, and the JSON-LD's source.
    const page = await http().get(`/v1/books/${vie.slug}`).expect(200);
    expect(page.body.otherTitles).toEqual([{ id: expect.any(String), title: `Houseboy ${TOKEN}`, language: 'en', linkedSlug: house.slug, fullWeight: true, separates: false }]);
  });

  it('3b. a book created later links to a title already typed', async () => {
    const me = await seller('later');
    const vie = await onSale('vie-later', `Une vie de boy ${TOKEN} plus tard`, 'fr');
    await list(me, vie, { title: `Houseboy ${TOKEN} plus tard`, language: 'en' }, 201);
    const other = await seller('later-en');
    const res = await http()
      .post('/v1/seller/listings')
      .set('Cookie', other.cookie)
      .send({ book: { title: `Houseboy ${TOKEN} plus tard`, author: AUTHOR, language: 'en' }, condition: 'GOOD', priceXaf: 2500, publish: true, photoUploadIds: await photo(other.store.id) })
      .expect(201);
    const house = await prisma.book.findUniqueOrThrow({ where: { slug: res.body.book.slug }, select: { id: true } });
    expect(await aliasesOf(vie.id)).toEqual([expect.objectContaining({ linkedBookId: house.id, source: 'SELLER' })]);
    expect(await aliasesOf(house.id)).toEqual([expect.objectContaining({ title: `Une vie de boy ${TOKEN} plus tard`, linkedBookId: vie.id })]);
  });

  it('5. a typo finds a full-weight title only; a short word never outranks a better own title', async () => {
    const full = await onSale('typo-full', `Une vie typo ${TOKEN}`, 'fr');
    await prisma.bookTitleAlias.create({ data: { bookId: full.id, title: `Houseboy ${TOKEN}a`, language: 'en', source: 'WIKIDATA', sourceRef: 'Q1' } });
    const me = await seller('typo-weak');
    const weak = await onSale('typo-weak', `Une vie faible ${TOKEN}`, 'fr');
    await list(me, weak, { title: `Houseboy ${TOKEN}b`, language: 'en' }, 201);

    expect(slugs((await search(`housebuy ${TOKEN}a`)).items)).toContain(full.slug);
    expect(slugs((await search(`housebuy ${TOKEN}b`)).items)).not.toContain(weak.slug);
    // Exact, the weak one is found.
    expect(slugs((await search(`houseboy ${TOKEN}b`)).items)).toContain(weak.slug);

    const own = await onSale('boy-own', `Boy ${TOKEN}`, 'fr');
    const aliased = await onSale('boy-alias', `Autre titre ${TOKEN}`, 'fr');
    await prisma.bookTitleAlias.create({ data: { bookId: aliased.id, title: `Le boy ${TOKEN} du roi`, language: 'en', source: 'BNF', sourceRef: 'ark:/1' } });
    const order = slugs((await search(`boy ${TOKEN}`, 'en')).items);
    expect(order.indexOf(own.slug)).toBeLessThan(order.indexOf(aliased.slug));
    expect(order.indexOf(aliased.slug)).toBeGreaterThanOrEqual(0);

    // At an equal tier, a title one shop typed comes after a book's own title.
    const exactOwn = await onSale('tie-own', `Egal ${TOKEN}`, 'fr');
    const exactWeak = await onSale('tie-weak', `Autre egal ${TOKEN}`, 'fr');
    const tie = await seller('tie');
    await list(tie, exactWeak, { title: `Egal ${TOKEN}`, language: 'en' }, 201);
    expect(slugs((await search(`egal ${TOKEN}`, 'en')).items).slice(0, 2)).toEqual([exactOwn.slug, exactWeak.slug]);
  });

  it('6. a withdrawn copy takes its lone title with it; a second shop\'s claim keeps it', async () => {
    const one = await seller('withdraw-1');
    const two = await seller('withdraw-2');
    const book = await onSale('withdraw', `Le Retrait ${TOKEN}`, 'fr');
    const first = await list(one, book, { title: `The Withdrawal ${TOKEN}`, language: 'en' }, 201);
    await http().post(`/v1/seller/listings/${first.body.id}/withdraw`).set('Cookie', one.cookie).expect(200);
    expect(await aliasesOf(book.id)).toEqual([]);
    expect(slugs((await search(`withdrawal ${TOKEN}`)).items)).not.toContain(book.slug);

    const again = await list(one, book, { title: `The Withdrawal ${TOKEN}`, language: 'en' }, 201);
    await list(two, book, { title: `The Withdrawal ${TOKEN}`, language: 'en' }, 201);
    await http().post(`/v1/seller/listings/${again.body.id}/withdraw`).set('Cookie', one.cookie).expect(200);
    expect(await aliasesOf(book.id)).toEqual([expect.objectContaining({ title: `The Withdrawal ${TOKEN}`, removedAt: null })]);
    expect(slugs((await search(`withdrawal ${TOKEN}`)).items)).toContain(book.slug);

    // « Mes livres » shows the copy's other title, and an edit drops it.
    const mine = await http().get(`/v1/seller/listings`).set('Cookie', two.cookie).expect(200);
    expect(mine.body.items[0].otherTitle).toEqual({ title: `The Withdrawal ${TOKEN}`, language: 'en' });
    await http().patch(`/v1/seller/listings/${mine.body.items[0].id}`).set('Cookie', two.cookie).send({ otherTitle: null }).expect(200);
    expect(await aliasesOf(book.id)).toEqual([]);
  });

  it('7. the admin removes a title: no longer matched, journaled, never written again; only the admin', async () => {
    const me = await seller('remove');
    const vie = await onSale('rm-vie', `Une vie retiree ${TOKEN}`, 'fr');
    const house = await onSale('rm-house', `Houseboy retire ${TOKEN}`, 'en');
    await list(me, vie, { title: `Houseboy retire ${TOKEN}`, language: 'en' }, 201);
    const alias = await prisma.bookTitleAlias.findFirstOrThrow({ where: { bookId: vie.id } });

    // The guichet hides itself (story 10-07): 404 to the signed-out, a reader and a seller.
    await http().delete(`/v1/admin/title-aliases/${alias.id}`).expect(404);
    await http().delete(`/v1/admin/title-aliases/${alias.id}`).set('Cookie', (await account('rm-reader')).cookie).expect(404);
    await http().delete(`/v1/admin/title-aliases/${alias.id}`).set('Cookie', me.cookie).expect(404);
    expect(await prisma.bookTitleAlias.count({ where: { id: alias.id } })).toBe(1);
    const admin = await account('rm-admin', 'ADMIN');
    await http().delete(`/v1/admin/title-aliases/${alias.id}`).set('Cookie', admin.cookie).expect(204);
    await http().delete(`/v1/admin/title-aliases/${alias.id}`).set('Cookie', admin.cookie).expect(404);

    const vieTitles = await aliasesOf(vie.id);
    expect(vieTitles).toEqual([expect.objectContaining({ removedAt: expect.any(Date) })]);
    // The reverse title of the linked book goes with it.
    expect(await aliasesOf(house.id)).toEqual([expect.objectContaining({ removedAt: expect.any(Date) })]);
    const fr = await search(`houseboy retire ${TOKEN}`, 'fr');
    expect(fr.items.find((i) => i.slug === vie.slug)).toBeUndefined();
    const [line] = await prisma.auditEntry.findMany({ where: { action: 'TITLE_ALIAS_REMOVED', subjectId: alias.id } });
    expect(line).toMatchObject({ actorId: admin.id, subjectType: 'BookTitleAlias', before: expect.objectContaining({ title: `Houseboy retire ${TOKEN}`, removedAt: null }), after: expect.objectContaining({ removedBy: admin.id }) });

    // A seller typing it again: the copy saves, the title stays removed; a later match does not bring it back.
    const other = await seller('remove-again');
    await list(other, vie, { title: `Houseboy retire ${TOKEN}`, language: 'en' }, 201);
    expect(await prisma.bookTitleAlias.count({ where: { bookId: vie.id, removedAt: null } })).toBe(0);
    // From the other side: the linked book's seller types the French title; its removed reverse stays removed.
    const english = await seller('remove-en');
    await list(english, house, { title: `Une vie retiree ${TOKEN}`, language: 'fr' }, 201);
    expect(await prisma.bookTitleAlias.count({ where: { bookId: house.id, removedAt: null } })).toBe(0);
    expect(await prisma.bookTitleAlias.count({ where: { bookId: vie.id, removedAt: null } })).toBe(0);
    const page = await http().get(`/v1/books/${vie.slug}`).expect(200);
    expect(page.body.otherTitles).toEqual([]);
  });

  it('story 15-11 (criterion 15): one other title of two printings shows once; removed, it is gone for every printing', async () => {
    const author = AUTHOR;
    const title = `Deux Tirages ${TOKEN}`;
    const fr = await onSale('tirage-fr', title, 'fr', author);
    const en = await onSale('tirage-en', title, 'en', author);
    const other = `Zweiauflagen ${TOKEN}`;
    for (const bookId of [fr.id, en.id]) await prisma.bookTitleAlias.create({ data: { bookId, title: other, language: 'de', source: 'OPEN_LIBRARY', sourceRef: 'OL15W' } });
    // A link naming a printing of this very book is no other title of it.
    await prisma.bookTitleAlias.create({ data: { bookId: fr.id, title: `Lien Interne ${TOKEN}`, language: 'de', source: 'CATALOGUE_MATCH', linkedBookId: en.id } });

    for (const slug of [fr.slug, en.slug]) {
      const page = (await http().get(`/v1/books/${slug}`).expect(200)).body as { otherTitles: Array<{ id: string; title: string }> };
      expect(page.otherTitles.map((t) => t.title)).toEqual([other]);
    }
    expect((await search(`zweiauflagen ${TOKEN}`)).total).toBe(1);

    const [shown] = ((await http().get(`/v1/books/${en.slug}`).expect(200)).body as { otherTitles: Array<{ id: string }> }).otherTitles;
    const admin = await account('tirage-admin', 'ADMIN');
    await http().delete(`/v1/admin/title-aliases/${shown!.id}`).set('Cookie', admin.cookie).expect(204);
    for (const slug of [fr.slug, en.slug]) expect(((await http().get(`/v1/books/${slug}`).expect(200)).body as { otherTitles: unknown[] }).otherTitles).toEqual([]);
    expect((await search(`zweiauflagen ${TOKEN}`)).total).toBe(0);
    expect(await prisma.auditEntry.count({ where: { actorId: admin.id } })).toBe(1);

    // Typed again by a seller on either printing (each in its other language: a tombstone holds for every one), never written back.
    for (const [book, language] of [[fr, 'en'], [en, 'fr']] as const) {
      const res = await prisma.$transaction((tx) => createAlias(tx, book.id, { title: other, language, source: 'SELLER' }));
      expect(res).toEqual({ aliasId: null, outcome: 'tombstoned' });
    }
    expect((await search(`zweiauflagen ${TOKEN}`)).total).toBe(0);
  });

  it('story 15-11: a title removed from one printing is never written on another, by a source or a seller', async () => {
    const title = `Un Seul Tirage ${TOKEN}`;
    const fr = await onSale('seul-fr', title, 'fr');
    const en = await onSale('seul-en', title, 'en');
    const other = `Einmalig ${TOKEN}`;
    // Only the French printing ever carried it.
    const alias = await prisma.bookTitleAlias.create({ data: { bookId: fr.id, title: other, language: 'de', source: 'OPEN_LIBRARY', sourceRef: 'OL16W' } });
    const admin = await account('seul-admin', 'ADMIN');
    await http().delete(`/v1/admin/title-aliases/${alias.id}`).set('Cookie', admin.cookie).expect(204);
    for (const source of ['OPEN_LIBRARY', 'SELLER'] as const) {
      const res = await prisma.$transaction((tx) => createAlias(tx, en.id, { title: other, language: 'de', source, ...(source === 'OPEN_LIBRARY' && { sourceRef: 'OL16W' }) }));
      expect(res, source).toEqual({ aliasId: null, outcome: 'tombstoned' });
    }
    expect(await aliasesOf(en.id)).toEqual([]);
  });

  it('story 15-11: the form never suggests a title removed from another printing of the book', async () => {
    const me = await seller('retire');
    const author = `Auteur Retrait ${TOKEN}`;
    const fr = await onSale('retire-fr', `Retrait ${TOKEN}`, 'fr', author);
    const es = await onSale('retire-es', `Retrait ${TOKEN}`, 'es', author);
    await onSale('retire-cat', `Verboten ${TOKEN}`, 'en', author);
    await onSale('retire-ok', `Erlaubt ${TOKEN}`, 'en', author);
    const alias = await prisma.bookTitleAlias.create({ data: { bookId: fr.id, title: `Verboten ${TOKEN}`, language: 'en', source: 'OPEN_LIBRARY', sourceRef: 'OL17W' } });
    const admin = await account('retire-admin', 'ADMIN');
    await http().delete(`/v1/admin/title-aliases/${alias.id}`).set('Cookie', admin.cookie).expect(204);
    for (const book of [fr, es]) {
      const res = await http().get(`/v1/seller/editions/${book.editionId}/title-suggestions`).query({ language: 'en' }).set('Cookie', me.cookie).expect(200);
      expect((res.body.items as Array<{ title: string }>).map((i) => i.title), book.slug).toEqual([`Erlaubt ${TOKEN}`]);
    }
  });

  it('8. the live search shows the title it matched', async () => {
    const me = await seller('live');
    const book = await onSale('live', `Le Petit Prince live ${TOKEN}`, 'fr');
    await list(me, book, { title: `The Little Prince live ${TOKEN}`, language: 'en' }, 201);
    const res = await http().get('/v1/search/suggest').query({ q: `Little Prince live ${TOKEN}`, lang: 'fr' }).expect(200);
    expect(res.body.items.find((i: Card) => i.slug === book.slug)).toMatchObject({ matchedAlias: { title: `The Little Prince live ${TOKEN}`, language: 'en' } });
  });
  /** The book page's other titles, as a reader sees them. */
  const pageTitles = async (slug: string) => ((await http().get(`/v1/books/${slug}`).expect(200)).body.otherTitles as { title: string }[]).map((t) => t.title);

  it('review P1-1: a title in the book\'s own language is refused (it would match unseen, with no removal button)', async () => {
    const me = await seller('same-lang');
    const book = await onSale('same-lang', `Le Prince cache ${TOKEN}`, 'fr');
    const same = await list(me, book, { title: `Harry cache ${TOKEN}`, language: 'fr' }, 400);
    expect(same.body.error.code).toBe('ALIAS_SAME_LANGUAGE');
    expect(await aliasesOf(book.id)).toEqual([]);
    expect(slugs((await search(`harry cache ${TOKEN}`, 'fr')).items)).not.toContain(book.slug);
  });

  it('review P2-2: only the catalogue\'s languages; a removed title never comes back under another language', async () => {
    const me = await seller('lang');
    const book = await onSale('lang-de', `Der Zauberberg ${TOKEN}`, 'de');
    const unknown = await list(me, book, { title: `The Ghost ${TOKEN}`, language: 'zz' }, 400);
    expect(unknown.body.error.code).toBe('VALIDATION_FAILED');
    await list(me, book, { title: `The Ghost ${TOKEN}`, language: 'en' }, 201);
    const alias = await prisma.bookTitleAlias.findFirstOrThrow({ where: { bookId: book.id } });
    const admin = await account('lang-admin', 'ADMIN');
    await http().delete(`/v1/admin/title-aliases/${alias.id}`).set('Cookie', admin.cookie).expect(204);
    const other = await seller('lang-again');
    await list(other, book, { title: `The Ghost ${TOKEN}`, language: 'fr' }, 201);
    expect(await prisma.bookTitleAlias.count({ where: { bookId: book.id, removedAt: null } })).toBe(0);
    expect(slugs((await search(`the ghost ${TOKEN}`, 'fr')).items)).not.toContain(book.slug);
  });

  it('review P1-2: a shop\'s own sheet linked to a real book lends it no title once that sheet has no public copy', async () => {
    const real = await onSale('p12-real', `Une vie reelle ${TOKEN}`, 'fr');
    const shop = await seller('p12');
    const abuse = `Abus mot cle ${TOKEN}`;
    // A draft on a new sheet of its own, naming the real book as its other title.
    const draft = await http()
      .post('/v1/seller/listings')
      .set('Cookie', shop.cookie)
      .send({ book: { title: abuse, author: AUTHOR, language: 'en' }, condition: 'GOOD', priceXaf: 2500, publish: false, otherTitle: { title: real.title, language: 'fr' } })
      .expect(201);
    expect(await pageTitles(real.slug)).not.toContain(abuse);
    expect(slugs((await search(`abus mot cle ${TOKEN}`, 'fr')).items)).not.toContain(real.slug);
    // The shop deletes its draft: its sheet goes, and the real book keeps no title from it.
    await http().delete(`/v1/seller/listings/${draft.body.id}`).set('Cookie', shop.cookie).expect(204);
    expect(await pageTitles(real.slug)).not.toContain(abuse);
    expect(slugs((await search(`abus mot cle ${TOKEN}`, 'fr')).items)).not.toContain(real.slug);

    // Published (review round 2): one shop supplies both sides of the link (its own sheet, the real
    // author), so the link lends nothing: no title on the real book, and the sheet's own title stays
    // one shop's word (weak), ranked after the real book on its own title.
    const published = await http()
      .post('/v1/seller/listings')
      .set('Cookie', shop.cookie)
      .send({ book: { title: `${abuse} bis`, author: AUTHOR, language: 'en' }, condition: 'GOOD', priceXaf: 2500, publish: true, photoUploadIds: await photo(shop.store.id), otherTitle: { title: real.title, language: 'fr' } })
      .expect(201);
    expect(await pageTitles(real.slug)).not.toContain(`${abuse} bis`);
    expect(slugs((await search(`abus mot cle ${TOKEN} bis`, 'fr')).items)).not.toContain(real.slug);
    const sheetSlug = published.body.book.slug as string;
    const onEn = slugs((await search(`une vie reelle ${TOKEN}`, 'en')).items);
    expect(onEn.indexOf(real.slug)).toBeGreaterThanOrEqual(0);
    expect(onEn.indexOf(sheetSlug)).toBeGreaterThan(onEn.indexOf(real.slug));
    await http().post(`/v1/seller/listings/${published.body.id}/withdraw`).set('Cookie', shop.cookie).expect(200);
    expect(await pageTitles(real.slug)).not.toContain(`${abuse} bis`);
    expect(slugs((await search(`abus mot cle ${TOKEN} bis`, 'fr')).items)).not.toContain(real.slug);
  });

  it('review P2-1: a title typed on a draft or a withdrawn copy is not live', async () => {
    const me = await seller('p21');
    const book = await onSale('p21', `Le Brouillon ${TOKEN}`, 'fr');
    const draft = await http()
      .post('/v1/seller/listings')
      .set('Cookie', me.cookie)
      .send({ book: { title: book.title, author: book.author }, condition: 'GOOD', priceXaf: 2500, publish: false, photoUploadIds: await photo(me.store.id), otherTitle: { title: `The Draft ${TOKEN}`, language: 'en' } })
      .expect(201);
    expect(slugs((await search(`the draft ${TOKEN}`, 'en')).items)).not.toContain(book.slug);
    expect(await pageTitles(book.slug)).toEqual([]);

    await http().post(`/v1/seller/listings/${draft.body.id}/publish`).set('Cookie', me.cookie).expect(200);
    expect(slugs((await search(`the draft ${TOKEN}`, 'en')).items)).toContain(book.slug);

    await http().post(`/v1/seller/listings/${draft.body.id}/withdraw`).set('Cookie', me.cookie).expect(200);
    // An edit of the withdrawn copy types it again: still not live.
    await http().patch(`/v1/seller/listings/${draft.body.id}`).set('Cookie', me.cookie).send({ otherTitle: { title: `The Draft ${TOKEN}`, language: 'en' } }).expect(200);
    expect(slugs((await search(`the draft ${TOKEN}`, 'en')).items)).not.toContain(book.slug);
    expect(await pageTitles(book.slug)).toEqual([]);
  });

  it('review P3-1: two shops typing one new title at once both save', async () => {
    const a = await seller('race-a');
    const b = await seller('race-b');
    const book = await onSale('race', `La Course ${TOKEN}`, 'fr');
    const [ca, cb] = await Promise.all([list(a, book, null, 201), list(b, book, null, 201)]);
    const title = { title: `The Race ${TOKEN}`, language: 'en' };
    const [ra, rb] = await Promise.all([
      http().patch(`/v1/seller/listings/${ca.body.id}`).set('Cookie', a.cookie).send({ otherTitle: title }),
      http().patch(`/v1/seller/listings/${cb.body.id}`).set('Cookie', b.cookie).send({ otherTitle: title }),
    ]);
    expect([ra.status, rb.status]).toEqual([200, 200]);
    expect(await prisma.bookTitleAliasClaim.count({ where: { alias: { bookId: book.id } } })).toBe(2);
  });
  it('review round 2 P1-A: a title typed in another language goes dark when its book takes that language', async () => {
    const shop = await seller('r2-lang');
    const hidden = `Cache mot ${TOKEN}`;
    const res = await http()
      .post('/v1/seller/listings')
      .set('Cookie', shop.cookie)
      .send({ book: { title: `Own sheet ${TOKEN}`, author: AUTHOR, language: 'en' }, condition: 'GOOD', priceXaf: 2500, publish: true, photoUploadIds: await photo(shop.store.id), otherTitle: { title: hidden, language: 'fr' } })
      .expect(201);
    const slug = res.body.book.slug as string;
    expect(slugs((await search(`cache mot ${TOKEN}`, 'fr')).items)).toContain(slug);
    // The same book, now French: its French « other title » would match unseen.
    await http().patch(`/v1/seller/listings/${res.body.id}`).set('Cookie', shop.cookie).send({ book: { title: `Own sheet ${TOKEN}`, author: AUTHOR, language: 'fr' } }).expect(200);
    expect((await prisma.book.findUniqueOrThrow({ where: { slug }, select: { language: true } })).language).toBe('fr');
    expect(slugs((await search(`cache mot ${TOKEN}`, 'fr')).items)).not.toContain(slug);
    expect(await pageTitles(slug)).toEqual([]);

    // A book with no language yet takes one later: the same rule.
    const blank = await createWork(prisma, { slug: `${PREFIX}r2-blank-${randomUUID().slice(0, 8)}`, title: `Sans langue ${TOKEN}`, author: AUTHOR, language: null });
    const other = await seller('r2-blank');
    await list(other, blank, { title: `Blank hidden ${TOKEN}`, language: 'fr' }, 201);
    expect(slugs((await search(`blank hidden ${TOKEN}`, 'fr')).items)).toContain(blank.slug);
    await prisma.book.update({ where: { id: blank.id }, data: { language: 'fr' } });
    expect(slugs((await search(`blank hidden ${TOKEN}`, 'fr')).items)).not.toContain(blank.slug);
  });

  it('review round 2 P1-B: a sold-out linked book keeps lending its title; a deleted one does not', async () => {
    const french = await onSale('r2-petit', `Le Petit Prince vendu ${TOKEN}`, 'fr');
    const english = await onSale('r2-little', `The Little Prince sold ${TOKEN}`, 'en');
    const me = await seller('r2-sold');
    await list(me, french, { title: english.title, language: 'en' }, 201);
    expect(slugs((await search(`le petit prince vendu ${TOKEN}`, 'en')).items)).toContain(english.slug);
    // Every French copy sold out: still published, quantity 0.
    await prisma.listing.updateMany({ where: { bookId: french.id }, data: { quantity: 0 } });
    expect(slugs((await search(`le petit prince vendu ${TOKEN}`, 'en')).items)).toContain(english.slug);
    expect(await pageTitles(english.slug)).toContain(french.title);
    // The French book deleted: the link is gone (SET NULL), and so is the title it lent.
    await prisma.listing.deleteMany({ where: { bookId: french.id } });
    await prisma.book.delete({ where: { id: french.id } });
    expect(slugs((await search(`le petit prince vendu ${TOKEN}`, 'en')).items)).not.toContain(english.slug);
    expect(await pageTitles(english.slug)).toEqual([]);
  });

  it('review round 2: a shop no longer approved vouches for nothing', async () => {
    const me = await seller('r2-pending');
    const book = await onSale('r2-pending', `Le Suspendu ${TOKEN}`, 'fr');
    await list(me, book, { title: `The Suspended ${TOKEN}`, language: 'en' }, 201);
    expect(slugs((await search(`the suspended ${TOKEN}`, 'en')).items)).toContain(book.slug);
    await prisma.store.update({ where: { id: me.store.id }, data: { status: 'CHANGES_REQUESTED' } });
    expect(slugs((await search(`the suspended ${TOKEN}`, 'en')).items)).not.toContain(book.slug);
    expect(await pageTitles(book.slug)).toEqual([]);
  });

  it('review round 2: a linked title stays when its only shop withdraws', async () => {
    const vie = await onSale('r2-stay-vie', `Une vie qui reste ${TOKEN}`, 'fr');
    await onSale('r2-stay-house', `Houseboy stays ${TOKEN}`, 'en');
    const me = await seller('r2-stay');
    const copy = await list(me, vie, { title: `Houseboy stays ${TOKEN}`, language: 'en' }, 201);
    await http().post(`/v1/seller/listings/${copy.body.id}/withdraw`).set('Cookie', me.cookie).expect(200);
    expect(await pageTitles(vie.slug)).toEqual([`Houseboy stays ${TOKEN}`]);
    expect(slugs((await search(`houseboy stays ${TOKEN}`, 'fr')).items)).toContain(vie.slug);
  });

  it('review round 2: a removed title stays removed under a near spelling', async () => {
    const me = await seller('r2-near');
    const book = await onSale('r2-near', `Une vie proche ${TOKEN}`, 'fr');
    await list(me, book, { title: `Houseboy ${TOKEN} near`, language: 'en' }, 201);
    const alias = await prisma.bookTitleAlias.findFirstOrThrow({ where: { bookId: book.id } });
    const admin = await account('r2-near-admin', 'ADMIN');
    await http().delete(`/v1/admin/title-aliases/${alias.id}`).set('Cookie', admin.cookie).expect(204);
    const other = await seller('r2-near-again');
    await list(other, book, { title: `House boy ${TOKEN} near`, language: 'en' }, 201);
    await list(other, book, { title: `Houseb0y ${TOKEN} near`, language: 'en' }, 201);
    expect(await prisma.bookTitleAlias.count({ where: { bookId: book.id, removedAt: null } })).toBe(0);
  });

  /** A shop's own published sheet in English, naming `real` as its French title (a link). */
  async function ownSheetNaming(shop: Awaited<ReturnType<typeof seller>>, title: string, real: { title: string }) {
    return http()
      .post('/v1/seller/listings')
      .set('Cookie', shop.cookie)
      .send({ book: { title, author: AUTHOR, language: 'en' }, condition: 'GOOD', priceXaf: 2500, publish: true, photoUploadIds: await photo(shop.store.id), otherTitle: { title: real.title, language: 'fr' } })
      .expect(201);
  }

  it('review round 3 P1: a shop that took part in a link never makes it hold, after dropping its title', async () => {
    const real = await onSale('r3-drop-real', `Une vie gardee ${TOKEN}`, 'fr');
    const shop = await seller('r3-drop');
    const stuffed = `Mot cle gratuit ${TOKEN}`;
    const sheet = await ownSheetNaming(shop, stuffed, real);
    // The reviewer's scenario: the copy stays published, its other title dropped.
    await http().patch(`/v1/seller/listings/${sheet.body.id}`).set('Cookie', shop.cookie).send({ otherTitle: null }).expect(200);
    expect(await pageTitles(real.slug)).not.toContain(stuffed);
    expect(slugs((await search(`mot cle gratuit ${TOKEN}`, 'fr')).items)).not.toContain(real.slug);
  });

  it('review round 3 P1: nor after a withdrawal and a republish', async () => {
    const real = await onSale('r3-again-real', `Une vie revenue ${TOKEN}`, 'fr');
    const shop = await seller('r3-again');
    const stuffed = `Promo cle revenue ${TOKEN}`;
    const sheet = await ownSheetNaming(shop, stuffed, real);
    await http().post(`/v1/seller/listings/${sheet.body.id}/withdraw`).set('Cookie', shop.cookie).expect(200);
    await http().post(`/v1/seller/listings/${sheet.body.id}/publish`).set('Cookie', shop.cookie).expect(200);
    expect(await pageTitles(real.slug)).not.toContain(stuffed);
    expect(slugs((await search(`promo cle revenue ${TOKEN}`, 'fr')).items)).not.toContain(real.slug);
    // A second shop of the same owner cannot exist (Store.ownerId is unique), so no variant for it.
  });

  it('review round 3 P1: a shop that vouched on another shop\'s sheet stays apart from it for good', async () => {
    const real = await onSale('r3-other-real', `Une vie partagee ${TOKEN}`, 'fr');
    const maker = await seller('r3-maker');
    const sheetTitle = `Sheet of another ${TOKEN}`;
    const made = await http()
      .post('/v1/seller/listings')
      .set('Cookie', maker.cookie)
      .send({ book: { title: sheetTitle, author: AUTHOR, language: 'en' }, condition: 'GOOD', priceXaf: 2500, publish: true, photoUploadIds: await photo(maker.store.id) })
      .expect(201);
    const sheetBook = { title: sheetTitle, author: AUTHOR };
    const voucher = await seller('r3-voucher');
    const copy = await list(voucher, sheetBook, { title: real.title, language: 'fr' }, 201);
    expect(copy.body.book.slug).toBe(made.body.book.slug);
    await http().patch(`/v1/seller/listings/${copy.body.id}`).set('Cookie', voucher.cookie).send({ otherTitle: null }).expect(200);
    expect(await pageTitles(real.slug)).not.toContain(sheetTitle);
    expect(slugs((await search(`sheet of another ${TOKEN}`, 'fr')).items)).not.toContain(real.slug);
  });

  it('review round 3 P2: a removed decorated title does not block the real one; look-alike spellings stay removed', async () => {
    const me = await seller('r3-tomb');
    const book = await onSale('r3-tomb', `Le Petit Roi ${TOKEN}`, 'fr');
    await list(me, book, { title: `The Little King ${TOKEN} best price`, language: 'en' }, 201);
    const alias = await prisma.bookTitleAlias.findFirstOrThrow({ where: { bookId: book.id } });
    const admin = await account('r3-tomb-admin', 'ADMIN');
    await http().delete(`/v1/admin/title-aliases/${alias.id}`).set('Cookie', admin.cookie).expect(204);
    const other = await seller('r3-tomb-again');
    await list(other, book, { title: `The Litt1e-King ${TOKEN} b3st pric3`, language: 'en' }, 201);
    expect(await prisma.bookTitleAlias.count({ where: { bookId: book.id, removedAt: null } })).toBe(0);
    await list(other, book, { title: `The Little King ${TOKEN}`, language: 'en' }, 201);
    expect((await prisma.bookTitleAlias.findMany({ where: { bookId: book.id, removedAt: null }, select: { title: true } })).map((a) => a.title)).toEqual([`The Little King ${TOKEN}`]);
  });

  it('review round 3 P3: an author\'s name typed as another title ranks after that author\'s real books', async () => {
    const name = `Mongo Beti ${TOKEN}`;
    const real = await onSale('r3-rank-real', `Ville cruelle ${TOKEN}`, 'fr', name);
    const stuffedBook = await onSale('r3-rank-stuffed', `Un autre livre ${TOKEN}`, 'fr', `Autre auteur ${TOKEN}`);
    const me = await seller('r3-rank');
    await list(me, stuffedBook, { title: name, language: 'en' }, 201);
    const found = slugs((await search(name.toLowerCase(), 'en')).items);
    expect(found).toContain(stuffedBook.slug);
    expect(found.indexOf(real.slug)).toBeGreaterThanOrEqual(0);
    expect(found.indexOf(stuffedBook.slug)).toBeGreaterThan(found.indexOf(real.slug));
  });

  it('review round 4 P2-1: a title naming the shop\'s own sheet gives the real book no page link and no translation', async () => {
    const real = await onSale('r4-link-real', `Une vie liee ${TOKEN}`, 'fr');
    const shop = await seller('r4-link');
    const sheetTitle = `Linked own sheet ${TOKEN}`;
    // The shop's own sheet in English, on sale, then a copy of the real book naming that sheet.
    const made = await http()
      .post('/v1/seller/listings')
      .set('Cookie', shop.cookie)
      .send({ book: { title: sheetTitle, author: AUTHOR, language: 'en' }, condition: 'GOOD', priceXaf: 2500, publish: true, photoUploadIds: await photo(shop.store.id) })
      .expect(201);
    await list(shop, real, { title: sheetTitle, language: 'en' }, 201);
    const alias = (await aliasesOf(real.id)).find((a) => a.title === sheetTitle);
    expect(alias?.linkedBookId).toBeTruthy();
    const page = (await http().get(`/v1/books/${real.slug}`).expect(200)).body.otherTitles as { title: string; linkedSlug: string | null; fullWeight: boolean }[];
    const shown = page.find((t) => t.title === sheetTitle);
    // The title is the shop's word on its own copy (live, weak), never a link to its own sheet.
    expect(shown).toMatchObject({ linkedSlug: null, fullWeight: false });
    expect(page.some((t) => t.linkedSlug === made.body.book.slug)).toBe(false);
  });

  it('review round 4 P3: the admin removing a linked title also removes the reverse title kept from an older link', async () => {
    const fr = await onSale('r4-rev-fr', `Le vieux titre ${TOKEN}`, 'fr');
    const en = await onSale('r4-rev-en', `The old title ${TOKEN}`, 'en');
    const third = await onSale('r4-rev-third', `Le vieux titre ${TOKEN}`, 'fr');
    const admin = await account('r4-rev-admin', 'ADMIN');
    // `en` already carries « Le vieux titre » in French, linked to a third book (an older match).
    const older = await prisma.bookTitleAlias.create({
      data: { bookId: en.id, title: fr.title, language: 'fr', kind: 'TRANSLATION', source: 'CATALOGUE_MATCH', linkedBookId: third.id },
    });
    const ours = await prisma.bookTitleAlias.create({
      data: { bookId: fr.id, title: en.title, language: 'en', kind: 'TRANSLATION', source: 'CATALOGUE_MATCH', linkedBookId: en.id },
    });
    await http().delete(`/v1/admin/title-aliases/${ours.id}`).set('Cookie', admin.cookie).expect(204);
    const after = await prisma.bookTitleAlias.findUnique({ where: { id: older.id }, select: { removedAt: true } });
    expect(after?.removedAt).not.toBeNull();
  });

  it('review round 2: a copy moved to another edition of the same book keeps its other title', async () => {
    const me = await seller('r2-move');
    const book = await onSale('r2-move', `Le Deplace ${TOKEN}`, 'fr');
    const isbn = isbn13(`978${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`);
    await prisma.bookEdition.create({ data: { bookId: book.id, isbn } });
    const copy = await list(me, book, { title: `The Moved ${TOKEN}`, language: 'en' }, 201);
    const before = await prisma.listing.findUniqueOrThrow({ where: { id: copy.body.id }, select: { editionId: true } });
    await http().patch(`/v1/seller/listings/${copy.body.id}`).set('Cookie', me.cookie).send({ book: { title: book.title, author: book.author, isbn } }).expect(200);
    const after = await prisma.listing.findUniqueOrThrow({ where: { id: copy.body.id }, select: { editionId: true, bookId: true } });
    expect(after.editionId).not.toBe(before.editionId);
    expect(after.bookId).toBe(book.id);
    expect(await prisma.bookTitleAliasClaim.count({ where: { listingId: copy.body.id } })).toBe(1);
    expect(slugs((await search(`the moved ${TOKEN}`, 'en')).items)).toContain(book.slug);
  });

  it('review round 2 P3-1: the second of two concurrent writes of one new title waits, then keeps it', async () => {
    const a = await seller('gate-a');
    const b = await seller('gate-b');
    const book = await onSale('gate', `La Barriere ${TOKEN}`, 'fr');
    const la = await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: a.store.id, priceXaf: 2000, condition: 'GOOD', quantity: 1 } });
    const lb = await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: b.store.id, priceXaf: 2000, condition: 'GOOD', quantity: 1 } });
    const input = { title: `The Gate ${TOKEN}`, language: 'en', source: 'SELLER' as const };
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let inserted!: () => void;
    const firstInserted = new Promise<void>((resolve) => (inserted = resolve));
    // The first write inserts the title and holds its transaction open; the second's insert waits on
    // the unique index, then (ON CONFLICT DO NOTHING) re-reads the row the first committed.
    const first = prisma.$transaction(async (tx) => {
      await createAlias(tx, book.id, input, { listingId: la.id, storeId: a.store.id });
      inserted();
      await gate;
    }, { timeout: 20_000 });
    await firstInserted;
    const second = prisma.$transaction((tx) => createAlias(tx, book.id, input, { listingId: lb.id, storeId: b.store.id }), { timeout: 20_000 });
    await new Promise((resolve) => setTimeout(resolve, 300));
    release();
    await first;
    await expect(second).resolves.toMatchObject({ outcome: 'kept' });
    expect(await prisma.bookTitleAliasClaim.count({ where: { alias: { bookId: book.id } } })).toBe(2);
  });
});

/** `prefix12` (12 digits) with its ISBN-13 check digit. */
function isbn13(prefix12: string): string {
  const sum = [...prefix12].reduce((total, digit, i) => total + Number(digit) * (i % 2 === 0 ? 1 : 3), 0);
  return `${prefix12}${(10 - (sum % 10)) % 10}`;
}
