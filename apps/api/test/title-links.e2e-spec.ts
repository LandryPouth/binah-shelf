import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { OpenLibraryTitleLinks } from '../src/catalog/title-links/open-library-title-links.js';
import type { OpenLibraryEdition, WikidataRow } from '../src/catalog/title-links/sure-links.js';
import { TITLE_LINK_SOURCES } from '../src/catalog/title-links/title-link-source.js';
import { createTitleLinkSources } from '../src/catalog/title-links/title-links.config.js';
import { TITLE_LINKS_JOB, TitleLinksJob } from '../src/catalog/title-links/title-links.job.js';
import { WikidataTitleLinks } from '../src/catalog/title-links/wikidata-title-links.js';
import type { Role as UserRole } from '../src/generated/prisma/enums.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { proveSecondFactor } from './fixtures/second-factor.js';
import { whileWorkKeyHeld } from './fixtures/forced-deadlock.js';
import { createWork } from './fixtures/works.js';
import { TERMS_VERSION } from '../src/identity/public/index.js';

/** Everything this file creates starts with this prefix and is deleted by it. */
const PREFIX = 'e2e-title-links-';
const PASS = 'lecture8';
const PROOF = process.env.EDGE_PROXY_SECRET!;
/** A word no other book holds, per run. */
const TOKEN = `zq${randomUUID().replace(/[^a-f]/g, '').slice(0, 6)}`;
const AUTHOR = `Ferdinand Oyono ${TOKEN}`;
const DAY = 24 * 3600 * 1000;
const IDENTITY = { contact: 'contact@example.org', version: '0.0.0-test' };

let ipCount = 0;
const nextIp = () => `10.59.${Math.floor(++ipCount / 250)}.${ipCount % 250}`;

function cookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown;
  const all = Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  return all.map((c) => c.split(';')[0]).join('; ');
}

/** A fresh valid ISBN-13: each test its own editions. */
const usedIsbns: string[] = [];
function newIsbn(): string {
  const first12 = `978${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(first12[i]) * (i % 2 === 0 ? 1 : 3);
  const isbn = `${first12}${(10 - (sum % 10)) % 10}`;
  usedIsbns.push(isbn);
  return isbn;
}

let keyCount = Math.floor(Math.random() * 1e6) * 100;
const olKey = () => `OL${++keyCount}M`;
const qid = () => `Q${++keyCount}`;
const entity = (id: string) => `http://www.wikidata.org/entity/${id}`;
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

/**
 * Open Library and Wikidata, played behind the real adapters: per ISBN-13, the edition and its
 * work's editions, Wikidata's rows, or down. Every request is recorded, with the ISBN it was for.
 */
class OpenData {
  calls: string[] = [];
  /** The book each ISBN is sold as (`onSale`): the edition found by ISBN carries its title, as a right ISBN would. */
  readonly titles = new Map<string, string>();
  private readonly openLibrary = new Map<string, { own: OpenLibraryEdition; editions: OpenLibraryEdition[] } | 'down'>();
  private readonly wikidata = new Map<string, WikidataRow[] | 'down'>();
  private readonly byKey = new Map<string, OpenLibraryEdition>();
  private readonly byWork = new Map<string, OpenLibraryEdition[]>();

  /** Open Library holds `isbn` as an edition in `language` (MARC) of a work whose other editions are `others`. */
  openLibraryHas(isbn: string, language: string, others: OpenLibraryEdition[], own: Partial<OpenLibraryEdition> = {}) {
    const work = `/works/OL${++keyCount}W`;
    const key = `/books/${olKey()}`;
    const edition: OpenLibraryEdition = { key, languages: [{ key: `/languages/${language}` }], isbn_13: [isbn], works: [{ key: work }], ...own };
    this.byKey.set(key, edition);
    this.byWork.set(work, [edition, ...others]);
    this.openLibrary.set(isbn, { own: edition, editions: others });
  }

  openLibraryDown(isbn: string) {
    this.openLibrary.set(isbn, 'down');
  }

  wikidataHas(isbn: string, rows: WikidataRow[] | 'down') {
    this.wikidata.set(isbn, rows);
  }

  /** How many requests were about `isbn` (its edition at Open Library or its query at Wikidata). */
  askedAbout(isbn: string): number {
    return this.calls.filter((url) => url.includes(isbn) || decodeURIComponent(url).replace(/-/g, '').includes(isbn)).length;
  }

  /** The edition found by ISBN, titled as the book it is sold as unless the test gave it a title. */
  private withTitle(edition: OpenLibraryEdition): OpenLibraryEdition {
    if ('title' in edition) return edition;
    const isbn = Array.isArray(edition.isbn_13) ? (edition.isbn_13[0] as string) : undefined;
    return { ...edition, title: (isbn && this.titles.get(isbn)) || 'own' };
  }

  readonly send = (async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    this.calls.push(url.toString());
    if (url.hostname === 'openlibrary.org') {
      const byIsbn = /^\/isbn\/(\d{13})\.json$/.exec(url.pathname);
      if (byIsbn) {
        const found = this.openLibrary.get(byIsbn[1]!);
        if (!found) return new Response(null, { status: 404 });
        if (found === 'down') return new Response('busy', { status: 503 });
        return new Response(null, { status: 302, headers: { location: `${found.own.key as string}.json` } });
      }
      const edition = /^(\/books\/OL\d+M)\.json$/.exec(url.pathname);
      if (edition && this.byKey.has(edition[1]!)) return json(this.withTitle(this.byKey.get(edition[1]!)!));
      const work = /^(\/works\/OL\d+W)\/editions\.json$/.exec(url.pathname);
      if (work && this.byWork.has(work[1]!)) return json({ entries: this.byWork.get(work[1]!) });
      return new Response(null, { status: 404 });
    }
    if (url.hostname === 'query.wikidata.org') {
      const isbn = /"(97[89][-\d]+)"/.exec(url.searchParams.get('query') ?? '')?.[1]?.replace(/-/g, '');
      const rows = isbn ? this.wikidata.get(isbn) : undefined;
      if (rows === 'down') return new Response('busy', { status: 429 });
      const title = isbn ? this.titles.get(isbn) : undefined;
      return json({ head: { vars: [] }, results: { bindings: (rows ?? []).map((row) => ('edTitle' in row || !title ? row : { ...row, edTitle: { value: title } })) } });
    }
    throw new Error(`No request to ${url.hostname} expected`);
  }) as typeof fetch;
}

/** An Open Library edition of the same work: `title` in `language` (MARC), its own key and ISBN. */
const olEdition = (title: string, language: string, extra: Partial<OpenLibraryEdition> = {}): OpenLibraryEdition => ({
  key: `/books/${olKey()}`,
  title,
  languages: [{ key: `/languages/${language}` }],
  isbn_13: [newIsbn()],
  ...extra,
});

describe('titles from open data (story 15-05)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let job: TitleLinksJob;
  const data = new OpenData();
  let budgetLeft = true;
  const budget = { take: () => budgetLeft };
  const sources = [new OpenLibraryTitleLinks(IDENTITY, budget, data.send), new WikidataTitleLinks(IDENTITY, data.send, 0)];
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

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(TITLE_LINK_SOURCES).useValue(sources).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    job = app.get(TitleLinksJob);
    // The every-2-minutes run is the job's; the tests call `runOnce` themselves.
    void app.get(SchedulerRegistry).getCronJob(TITLE_LINKS_JOB).stop();
  });

  beforeEach(() => {
    ip = nextIp();
    budgetLeft = true;
  });

  afterAll(async () => {
    const stores = await prisma.store.findMany({ where: { slug: { startsWith: PREFIX } }, select: { id: true } });
    const storeIds = stores.map((s) => s.id);
    const books = await prisma.book.findMany({ where: { OR: [{ slug: { startsWith: PREFIX } }, { author: { startsWith: AUTHOR } }, { author: { contains: TOKEN } }] }, select: { id: true } });
    const bookIds = books.map((b) => b.id);
    const listings = await prisma.listing.findMany({ where: { OR: [{ storeId: { in: storeIds } }, { bookId: { in: bookIds } }] }, select: { id: true } });
    await prisma.stockMovement.deleteMany({ where: { listingId: { in: listings.map((l) => l.id) } } });
    await prisma.listing.deleteMany({ where: { id: { in: listings.map((l) => l.id) } } });
    await prisma.photoUpload.deleteMany({ where: { storeId: { in: storeIds } } });
    const editions = await prisma.bookEdition.findMany({ where: { OR: [{ bookId: { in: bookIds } }, { isbn: { in: usedIsbns } }, { proposedByStoreId: { in: storeIds } }] }, select: { id: true, bookId: true } });
    await prisma.auditEntry.deleteMany({ where: { subjectId: { in: [...editions.map((e) => e.id), ...bookIds] } } });
    await prisma.book.deleteMany({ where: { id: { in: [...bookIds, ...editions.map((e) => e.bookId)] } } });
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
    if (role === 'ADMIN') {
      const at = new Date();
      const phone = `+2376${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
      await prisma.phoneVerification.create({ data: { userId: user.id, phoneE164: phone, codeHash: 'a'.repeat(64), createdAt: at, expiresAt: at, consumedAt: at, verifiedAt: at } });
      // The admin routes want the second factor (story 10-07).
      await proveSecondFactor(prisma, user.id);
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

  async function photo(storeId: string) {
    const upload = await prisma.photoUpload.create({
      data: { storeId, publicId: `${process.env.CLOUDINARY_FOLDER}/listings/${randomUUID()}`, status: 'READY', bytes: 1000, format: 'jpg', width: 1500, height: 2000, version: 1796411361n, readyAt: new Date() },
    });
    return [upload.id];
  }

  /** A book in `language` on sale in a shop of its own, whose edition has `isbn`, queued as a seller's copy would queue it. */
  async function onSale(label: string, title: string, language: string, isbn: string | null, author = AUTHOR, proposedByStoreId?: string) {
    if (isbn) data.titles.set(isbn, title);
    const book = await createWork(prisma, { slug: `${PREFIX}${label}-${randomUUID().slice(0, 8)}`, title, author, language }, { isbn, ...(isbn && { titleLinksStatus: 'UNKNOWN' }), ...(proposedByStoreId && { proposedByStoreId }) });
    const shop = await prisma.store.create({ data: { slug: `${PREFIX}shop-${label}-${randomUUID().slice(0, 8)}`, name: `Shop ${label}`, district: 'Bastos' } });
    await prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId: shop.id, priceXaf: 3000, condition: 'GOOD', quantity: 1 } });
    return book;
  }

  /** One run over every edition due (the database may hold others': all are taken). */
  const run = (now = new Date()) => job.runOnce(now, 10_000);
  // Titles written in one transaction share their date: the title then decides, Z to A (the order the lists below are written in).
  const aliasesOf = (bookId: string) =>
    prisma.bookTitleAlias.findMany({ where: { bookId }, orderBy: [{ createdAt: 'asc' }, { title: 'desc' }], select: { title: true, language: true, kind: true, source: true, sourceRef: true, linkedBookId: true, removedAt: true } });
  const stateOf = (editionId: string) => prisma.bookEdition.findUniqueOrThrow({ where: { id: editionId }, select: { titleLinksStatus: true, titleLinksCheckedAt: true } });

  it('1. a sure Open Library link: « Houseboy » published at once, found on /fr with the line, the edition FOUND and never asked again', async () => {
    const isbn = newIsbn();
    const book = await onSale('boy', `Une vie de boy ${TOKEN}`, 'fr', isbn);
    const houseboy = olEdition(`Houseboy ${TOKEN}`, 'eng', { translation_of: `Une vie de boy ${TOKEN}` });
    data.openLibraryHas(isbn, 'fre', [houseboy]);

    await run();
    expect(await aliasesOf(book.id)).toEqual([
      { title: `Houseboy ${TOKEN}`, language: 'en', kind: 'TRANSLATION', source: 'OPEN_LIBRARY', sourceRef: (houseboy.key as string).slice('/books/'.length), linkedBookId: null, removedAt: null },
    ]);
    expect(await stateOf(book.editionId)).toMatchObject({ titleLinksStatus: 'FOUND', titleLinksCheckedAt: expect.any(Date) });

    const fr = (await http().get('/v1/search').query({ q: `houseboy ${TOKEN}`, lang: 'fr' }).expect(200)).body as { items: Array<{ slug: string; matchedAlias: unknown }> };
    expect(fr.items.find((i) => i.slug === book.slug)?.matchedAlias).toEqual({ title: `Houseboy ${TOKEN}`, language: 'en' });
    const page = await http().get(`/v1/books/${book.slug}`).expect(200);
    expect(page.body.otherTitles).toEqual([{ id: expect.any(String), title: `Houseboy ${TOKEN}`, language: 'en', linkedSlug: null, fullWeight: true, separates: false }]);

    // FOUND: never looked up again, even years later.
    const asked = data.askedAbout(isbn);
    await run(new Date(Date.now() + 400 * DAY));
    expect(data.askedAbout(isbn)).toBe(asked);
  });

  it('2. a Wikidata edition item with P407 and P1476: the alias with source WIKIDATA and the item\'s QID', async () => {
    const isbn = newIsbn();
    const book = await onSale('prince', `Le Petit Prince ${TOKEN}`, 'fr', isbn);
    const [own, other] = [qid(), qid()];
    data.wikidataHas(isbn, [{ ed: { value: entity(own) }, edLang: { value: 'fr' }, other: { value: entity(other) }, lang: { value: 'en' }, title: { value: `The Little Prince ${TOKEN}` } }]);

    await run();
    expect(await aliasesOf(book.id)).toEqual([
      { title: `The Little Prince ${TOKEN}`, language: 'en', kind: 'TRANSLATION', source: 'WIKIDATA', sourceRef: other, linkedBookId: null, removedAt: null },
    ]);
    expect((await stateOf(book.editionId)).titleLinksStatus).toBe('FOUND');
  });

  it('3. a work label alone, an edition with no language or no title, or one in the book\'s own language: nothing written, NONE', async () => {
    const cases: Array<(isbn: string) => void> = [
      (isbn) => data.openLibraryHas(isbn, 'fre', [], { translation_of: `Houseboy ${TOKEN}`, translated_from: [{ key: '/languages/eng' }] }),
      (isbn) => data.openLibraryHas(isbn, 'fre', [olEdition(`Houseboy ${TOKEN}`, 'eng', { languages: undefined })]),
      (isbn) => data.openLibraryHas(isbn, 'fre', [olEdition('', 'eng')]),
      (isbn) => data.openLibraryHas(isbn, 'fre', [olEdition(`Une vie de boy ${TOKEN} poche`, 'fre')]),
      (isbn) => data.wikidataHas(isbn, [{ ed: { value: entity(qid()) }, other: { value: entity(qid()) }, title: { value: `Houseboy ${TOKEN}` } }]),
      (isbn) => data.wikidataHas(isbn, [{ ed: { value: entity(qid()) }, other: { value: entity(qid()) }, lang: { value: 'en' } }]),
      (isbn) => data.wikidataHas(isbn, [{ ed: { value: entity(qid()) }, other: { value: entity(qid()) }, lang: { value: 'fr' }, title: { value: `Une vie de boy ${TOKEN} poche` } }]),
    ];
    const books = [];
    for (const [i, given] of cases.entries()) {
      const isbn = newIsbn();
      given(isbn);
      books.push(await onSale(`unsure-${i}`, `Une vie de boy ${TOKEN} ${'abcdefg'[i]}`, 'fr', isbn));
    }
    await run();
    for (const book of books) {
      expect(await aliasesOf(book.id)).toEqual([]);
      expect((await stateOf(book.editionId)).titleLinksStatus).toBe('NONE');
    }
  });

  it('4. no contact: no request leaves; budget spent: UNKNOWN, looked up at the next run; NONE 29 days ago not again, 31 days ago again', async () => {
    // Without OPEN_LIBRARY_CONTACT, neither source is configured: the job does nothing.
    const quiet = new OpenData();
    const unset = new TitleLinksJob(prisma, [new OpenLibraryTitleLinks({ contact: null, version: '1' }, budget, quiet.send), new WikidataTitleLinks({ contact: null, version: '1' }, quiet.send, 0)]);
    const waiting = await onSale('no-contact', `Mongo Beti ${TOKEN}`, 'fr', newIsbn());
    expect(unset.configured).toBe(false);
    expect(await unset.runOnce(new Date(), 10_000)).toEqual({ looked: 0, found: 0, none: 0, unknown: 0 });
    expect(quiet.calls).toEqual([]);
    expect((await stateOf(waiting.editionId)).titleLinksStatus).toBe('UNKNOWN');
    expect(createTitleLinkSources({ NODE_ENV: 'test' }).every((source) => !source.configured)).toBe(true);

    // The shared Open Library budget spent: UNKNOWN, then the next run finds it.
    const isbn = newIsbn();
    const book = await onSale('budget', `Le vieux nègre et la médaille ${TOKEN}`, 'fr', isbn);
    data.openLibraryHas(isbn, 'fre', [olEdition(`The Old Man and the Medal ${TOKEN}`, 'eng')]);
    budgetLeft = false;
    await run();
    expect(await stateOf(book.editionId)).toMatchObject({ titleLinksStatus: 'UNKNOWN', titleLinksCheckedAt: expect.any(Date) });
    expect(await aliasesOf(book.id)).toEqual([]);
    budgetLeft = true;
    await run();
    expect((await stateOf(book.editionId)).titleLinksStatus).toBe('FOUND');

    // Open Library down (503) is UNKNOWN too, never NONE.
    const busy = newIsbn();
    const down = await onSale('down', `Chemin d'Europe ${TOKEN}`, 'fr', busy);
    data.openLibraryDown(busy);
    await run();
    expect((await stateOf(down.editionId)).titleLinksStatus).toBe('UNKNOWN');

    // NONE 29 days ago: not looked up; 31 days ago: looked up again.
    const late = newIsbn();
    const none = await onSale('none', `Le Pauvre Christ de Bomba ${TOKEN}`, 'fr', late);
    await prisma.bookEdition.update({ where: { id: none.editionId }, data: { titleLinksStatus: 'NONE', titleLinksCheckedAt: new Date(Date.now() - 29 * DAY) } });
    await run();
    expect(data.askedAbout(late)).toBe(0);
    await prisma.bookEdition.update({ where: { id: none.editionId }, data: { titleLinksCheckedAt: new Date(Date.now() - 31 * DAY) } });
    data.openLibraryHas(late, 'fre', [olEdition(`The Poor Christ of Bomba ${TOKEN}`, 'eng')]);
    await run();
    expect(data.askedAbout(late)).toBeGreaterThan(0);
    expect((await stateOf(none.editionId)).titleLinksStatus).toBe('FOUND');
  });

  it('5. a title the admin removed (15-03) is not written again from another edition of the book', async () => {
    const admin = await account('admin', 'ADMIN');
    const first = newIsbn();
    const book = await onSale('removed', `Une vie de boy ${TOKEN} retirée`, 'fr', first);
    data.openLibraryHas(first, 'fre', [olEdition(`Houseboy ${TOKEN} retiré`, 'eng')]);
    await run();
    const [alias] = await prisma.bookTitleAlias.findMany({ where: { bookId: book.id }, select: { id: true } });
    await http().delete(`/v1/admin/title-aliases/${alias!.id}`).set('Cookie', admin.cookie).expect(204);

    const second = newIsbn();
    const other = await prisma.bookEdition.create({ data: { bookId: book.id, isbn: second, titleLinksStatus: 'UNKNOWN' }, select: { id: true } });
    data.titles.set(second, book.title);
    data.openLibraryHas(second, 'fre', [olEdition(`Houseboy ${TOKEN} retiré`, 'eng')]);
    await run();
    expect(data.askedAbout(second)).toBeGreaterThan(0);
    const aliases = await aliasesOf(book.id);
    expect(aliases).toHaveLength(1);
    expect(aliases[0]!.removedAt).toEqual(expect.any(Date));
    expect((await stateOf(other.id)).titleLinksStatus).toBe('NONE');
  });

  it('6. the alias links a catalogue book of the same author both ways, never one by another author', async () => {
    const isbn = newIsbn();
    const author = `${AUTHOR} lien`;
    const boy = await onSale('linked', `Une vie de boy ${TOKEN} liée`, 'fr', isbn, author);
    const house = await onSale('house', `Houseboy ${TOKEN} lié`, 'en', null, author);
    const stranger = await onSale('stranger', `Houseboy ${TOKEN} lié`, 'en', null, `Autre auteur ${TOKEN}`);
    data.openLibraryHas(isbn, 'fre', [olEdition(`Houseboy ${TOKEN} lié`, 'eng')]);
    await run();
    expect((await aliasesOf(boy.id)).map((a) => [a.title, a.linkedBookId])).toEqual([[`Houseboy ${TOKEN} lié`, house.id]]);
    expect((await aliasesOf(house.id)).map((a) => [a.title, a.source, a.linkedBookId])).toEqual([[`Une vie de boy ${TOKEN} liée`, 'CATALOGUE_MATCH', boy.id]]);
    expect(await aliasesOf(stranger.id)).toEqual([]);
  });

  it('7. a seller\'s copy with an ISBN-13: no outbound call in the request, the edition queued; one with no ISBN is never queued', async () => {
    const me = await seller('queue');
    const isbn = newIsbn();
    const before = data.calls.length;
    const res = await http()
      .post('/v1/seller/listings')
      .set('Cookie', me.cookie)
      .send({ book: { title: `L'aventure ambiguë ${TOKEN}`, author: `Cheikh Hamidou Kane ${TOKEN}`, isbn }, condition: 'GOOD', priceXaf: 2500, publish: true, photoUploadIds: await photo(me.store.id) })
      .expect(201);
    expect(data.calls.length).toBe(before);
    const listing = await prisma.listing.findUniqueOrThrow({ where: { id: res.body.id }, select: { editionId: true, bookId: true } });
    expect(await stateOf(listing.editionId)).toEqual({ titleLinksStatus: 'UNKNOWN', titleLinksCheckedAt: null });

    const bare = await http()
      .post('/v1/seller/listings')
      .set('Cookie', me.cookie)
      .send({ book: { title: `Ville cruelle ${TOKEN}`, author: `Eza Boto ${TOKEN}` }, condition: 'GOOD', priceXaf: 2500, publish: true, photoUploadIds: await photo(me.store.id) })
      .expect(201);
    const plain = await prisma.listing.findUniqueOrThrow({ where: { id: bare.body.id }, select: { editionId: true } });
    expect(await stateOf(plain.editionId)).toEqual({ titleLinksStatus: null, titleLinksCheckedAt: null });
    await run();
    expect((await stateOf(plain.editionId)).titleLinksStatus).toBeNull();
    expect((await stateOf(listing.editionId)).titleLinksStatus).toBe('NONE');

    // An edit to another ISBN: the copy's new edition is queued on its own.
    const next = newIsbn();
    await http()
      .patch(`/v1/seller/listings/${res.body.id}`)
      .set('Cookie', me.cookie)
      .send({ book: { title: `L'aventure ambiguë ${TOKEN}`, author: `Cheikh Hamidou Kane ${TOKEN}`, isbn: next } })
      .expect(200);
    const moved = await prisma.listing.findUniqueOrThrow({ where: { id: res.body.id }, select: { edition: { select: { isbn: true, titleLinksStatus: true } } } });
    expect(moved.edition).toEqual({ isbn: next, titleLinksStatus: 'UNKNOWN' });
  });

  it('8. a title carrying a phone number or a link is not written (14-02 guard), the edition NONE', async () => {
    for (const [label, title] of [
      ['phone', `Houseboy ${TOKEN} appelez le 699 12 34 56`],
      ['link', `Houseboy ${TOKEN} www.example.com`],
    ] as const) {
      const isbn = newIsbn();
      const book = await onSale(`guard-${label}`, `Une vie de boy ${TOKEN} ${label}`, 'fr', isbn);
      data.openLibraryHas(isbn, 'fre', [olEdition(title, 'eng')]);
      await run();
      expect(await aliasesOf(book.id)).toEqual([]);
      expect((await stateOf(book.editionId)).titleLinksStatus).toBe('NONE');
    }
  });

  it('a second title in a language already held is a variant; the same title from both sources is written once', async () => {
    const isbn = newIsbn();
    const book = await onSale('variant', `L'Étranger ${TOKEN}`, 'fr', isbn);
    data.openLibraryHas(isbn, 'fre', [olEdition(`The Stranger ${TOKEN}`, 'eng')]);
    data.wikidataHas(isbn, [
      { ed: { value: entity(qid()) }, other: { value: entity(qid()) }, lang: { value: 'en' }, title: { value: `The Outsider ${TOKEN}` } },
      { ed: { value: entity(qid()) }, other: { value: entity(qid()) }, lang: { value: 'en' }, title: { value: `the stranger ${TOKEN}` } },
    ]);
    await run();
    expect((await aliasesOf(book.id)).map((a) => [a.title, a.kind, a.source])).toEqual([
      [`The Stranger ${TOKEN}`, 'TRANSLATION', 'OPEN_LIBRARY'],
      [`The Outsider ${TOKEN}`, 'VARIANT', 'WIKIDATA'],
    ]);
  });

  describe('review round 1', () => {
    /** Every edition due now is taken once (and twice, past a first failure), so a test starts from an empty queue. */
    const settle = async () => {
      await run();
      await run();
    };

    it('P2-3: an edition whose own title is another book\'s (a wrong or borrowed ISBN) lends it nothing', async () => {
      const isbn = newIsbn();
      const book = await onSale('borrowed', `Mon roman ${TOKEN}`, 'fr', isbn);
      data.openLibraryHas(isbn, 'fre', [olEdition(`The Stranger ${TOKEN} emprunté`, 'eng')], { title: `L'Étranger ${TOKEN}` });
      data.wikidataHas(isbn, [{ ed: { value: entity(qid()) }, edTitle: { value: `L'Étranger ${TOKEN}` }, other: { value: entity(qid()) }, lang: { value: 'en' }, title: { value: `The Outsider ${TOKEN} emprunté` } }]);
      await run();
      expect(await aliasesOf(book.id)).toEqual([]);
      expect((await stateOf(book.editionId)).titleLinksStatus).toBe('NONE');
    });

    it('P2-2: one shop\'s flood never starves another shop\'s edition: turn by turn across the shops', async () => {
      await settle();
      const flooder = await prisma.store.create({ data: { slug: `${PREFIX}flood-${randomUUID().slice(0, 8)}`, name: 'Flood', district: 'Bastos' } });
      const honest = await prisma.store.create({ data: { slug: `${PREFIX}honest-${randomUUID().slice(0, 8)}`, name: 'Honest', district: 'Bastos' } });
      for (let i = 0; i < 20; i++) await onSale(`flood-${i}`, `Flood ${TOKEN} ${i}`, 'fr', newIsbn(), AUTHOR, flooder.id);
      const mine = await onSale('honest', `Ville cruelle ${TOKEN}`, 'fr', newIsbn(), AUTHOR, honest.id);
      await job.runOnce(new Date(), 3);
      expect((await stateOf(mine.editionId)).titleLinksStatus).toBe('NONE');
      await settle();
    });

    it('P2-2: a retry that is due gets a slot of the run, even behind a queue of new editions', async () => {
      await settle();
      const flooder = await prisma.store.create({ data: { slug: `${PREFIX}flood2-${randomUUID().slice(0, 8)}`, name: 'Flood 2', district: 'Bastos' } });
      for (let i = 0; i < 5; i++) await onSale(`flood2-${i}`, `Flood two ${TOKEN} ${i}`, 'fr', newIsbn(), AUTHOR, flooder.id);
      const old = await onSale('retry', `Le Roi miraculé ${TOKEN}`, 'fr', newIsbn());
      await prisma.bookEdition.update({ where: { id: old.editionId }, data: { titleLinksStatus: 'NONE', titleLinksCheckedAt: new Date(Date.now() - 40 * DAY) } });
      await job.runOnce(new Date(), 1);
      expect((await stateOf(old.editionId)).titleLinksCheckedAt!.getTime()).toBeGreaterThan(Date.now() - DAY);
      await settle();
    });

    it('P3-2 and P3-3: an edition that cannot be written is set aside and the run goes on; a fault is UNKNOWN, never NONE', async () => {
      await settle();
      const badIsbn = newIsbn();
      const faultIsbn = newIsbn();
      const goodIsbn = newIsbn();
      const bad = await onSale('bad', `Bad ${TOKEN}`, 'fr', badIsbn);
      const fault = await onSale('fault', `Fault ${TOKEN}`, 'fr', faultIsbn);
      const good = await onSale('good', `Good ${TOKEN}`, 'fr', goodIsbn);
      const odd = {
        name: 'OPEN_LIBRARY' as const,
        configured: true,
        linksFor: async (isbn: string) => {
          // A language the alias table refuses (its CHECK): the write throws.
          if (isbn === badIsbn) return [{ title: `Bad ${TOKEN} in English`, language: 'EN1', source: 'OPEN_LIBRARY' as const, sourceRef: 'OL1M' }];
          if (isbn === faultIsbn) throw new TypeError("Cannot read properties of null (reading 'key')");
          if (isbn === goodIsbn) return [{ title: `Good ${TOKEN} in English`, language: 'en', source: 'OPEN_LIBRARY' as const, sourceRef: 'OL2M' }];
          return [];
        },
      };
      const oddJob = new TitleLinksJob(prisma, [odd]);
      const result = await oddJob.runOnce(new Date(), 10_000);
      expect(result.found).toBeGreaterThanOrEqual(1);
      expect(await stateOf(bad.editionId)).toMatchObject({ titleLinksStatus: 'UNKNOWN', titleLinksCheckedAt: expect.any(Date) });
      expect(await stateOf(fault.editionId)).toMatchObject({ titleLinksStatus: 'UNKNOWN', titleLinksCheckedAt: expect.any(Date) });
      expect((await stateOf(good.editionId)).titleLinksStatus).toBe('FOUND');
      expect(await aliasesOf(bad.id)).toEqual([]);
    });

    it('P3-4: past a second failure, an edition that could not be looked up waits 2^(attempts - 1) minutes, at most a day', async () => {
      await settle();
      const isbn = newIsbn();
      const book = await onSale('backoff', `Trois prétendants ${TOKEN}`, 'fr', isbn);
      const at = (minutesAgo: number, attempts: number) =>
        prisma.bookEdition.update({ where: { id: book.editionId }, data: { titleLinksStatus: 'UNKNOWN', titleLinksCheckedAt: new Date(Date.now() - minutesAgo * 60_000), titleLinksAttempts: attempts } });
      const asked = () => data.askedAbout(isbn);
      // One failure: tried again at the next run (criterion 4).
      await at(0.1, 1);
      let before = asked();
      await run();
      expect(asked()).toBeGreaterThan(before);
      // Three failures: 4 minutes.
      await at(3, 3);
      before = asked();
      await run();
      expect(asked()).toBe(before);
      await at(5, 3);
      await run();
      expect(asked()).toBeGreaterThan(before);
      // Twenty failures: a day at most.
      await at(23 * 60, 20);
      before = asked();
      await run();
      expect(asked()).toBe(before);
      await at(25 * 60, 20);
      await run();
      expect(asked()).toBeGreaterThan(before);
      // Looked up (Open Library has nothing): NONE, the count back to 0.
      expect(await prisma.bookEdition.findUniqueOrThrow({ where: { id: book.editionId }, select: { titleLinksStatus: true, titleLinksAttempts: true } })).toEqual({ titleLinksStatus: 'NONE', titleLinksAttempts: 0 });
    });

    it('P3-7: at most 2 titles of one language for an edition, the most frequent first', async () => {
      const isbn = newIsbn();
      const book = await onSale('cap', `Le monde s'effondre ${TOKEN}`, 'fr', isbn);
      data.openLibraryHas(isbn, 'fre', [
        olEdition(`Things Fall Apart ${TOKEN}`, 'eng'),
        olEdition(`Things Fall Apart (AWS) ${TOKEN}`, 'eng'),
        olEdition(`THINGS FALL APART ${TOKEN}`, 'eng'),
        olEdition(`Things Fall Apart, a novel ${TOKEN}`, 'eng'),
      ]);
      await run();
      expect((await aliasesOf(book.id)).map((a) => a.title)).toEqual([`Things Fall Apart ${TOKEN}`, `Things Fall Apart (AWS) ${TOKEN}`]);
    });
  });

  it('story 15-16: a source that answers after the owner’s link neither moves the pair nor takes the title over', async () => {
    const author = `Ferdinand Oyono owner ${TOKEN}`;
    const [isbnFr, isbnEn] = [newIsbn(), newIsbn()];
    const vie = await onSale('owner-vie', `Une vie de boy owner ${TOKEN}`, 'fr', isbnFr, author);
    const house = await onSale('owner-house', `Houseboy owner ${TOKEN}`, 'en', isbnEn, author);
    const boy = await onSale('owner-boy', `Boy owner ${TOKEN}`, 'en', null, author);
    const admin = await account('owner-link', 'ADMIN');
    await http().post('/v1/admin/title-links').set('Cookie', admin.cookie).send({ slug: vie.slug, otherSlug: house.slug }).expect(204);

    // Open Library links the French edition to « Boy », and the English one to the title the owner gave.
    data.openLibraryHas(isbnFr, 'fre', [olEdition(boy.title, 'eng')]);
    data.openLibraryHas(isbnEn, 'eng', [olEdition(vie.title, 'fre')]);
    await run();

    expect((await aliasesOf(vie.id)).map((a) => [a.title, a.source]).sort()).toEqual([[boy.title, 'OPEN_LIBRARY'], [house.title, 'OWNER']]);
    // The source found the owner's own title: the row stays the owner's.
    expect((await aliasesOf(house.id)).map((a) => [a.title, a.source])).toEqual([[vie.title, 'OWNER']]);
    const works = await prisma.$queryRaw<Array<{ id: string; workId: string }>>`SELECT "id", "workId" FROM "Book" WHERE "id" IN (${vie.id}::uuid, ${house.id}::uuid, ${boy.id}::uuid)`;
    const work = (id: string) => works.find((row) => row.id === id)!.workId;
    expect(work(house.id)).toBe(work(vie.id));
    expect(work(boy.id)).not.toBe(work(vie.id));
  });

  it('story 15-12: the job takes the work’s key before it writes a title or holds the book’s row (the one lock order)', async () => {
    const isbn = newIsbn();
    const author = `${AUTHOR} job`;
    const book = await onSale('lock', `Une vie de boy lock ${TOKEN}`, 'fr', isbn, author);
    const english = await createWork(prisma, { slug: `${PREFIX}lock-en-${randomUUID().slice(0, 8)}`, title: `Houseboy lock ${TOKEN}`, author, language: 'en' });
    data.openLibraryHas(isbn, 'fre', [olEdition(`Houseboy lock ${TOKEN}`, 'eng', { translation_of: `Une vie de boy lock ${TOKEN}` })]);

    const { bookRowFree } = await whileWorkKeyHeld(book.id, () => run());
    expect(bookRowFree).toBe(true);
    const works = await prisma.$queryRaw<Array<{ workId: string }>>`SELECT "workId" FROM "Book" WHERE "id" IN (${book.id}::uuid, ${english.id}::uuid)`;
    expect(new Set(works.map((w) => w.workId)).size).toBe(1);
  });
});
