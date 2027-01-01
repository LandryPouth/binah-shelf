import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { MailSender } from '../src/common/mail/mail-sender.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import type { BookCondition, City, Rayon, Role } from '../src/generated/prisma/enums.js';
import { createAlias, releaseClaims, setCopyOtherTitle } from '../src/catalog/title-aliases/title-aliases.js';
import { StockHolds, type ReserveRequest } from '../src/inventory/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { TERMS_VERSION } from '../src/identity/public/index.js';
import { changedWhileKeyHeld, deadlockedOnRow, namedThenUnnamed, whileWorkKeyHeld } from './fixtures/forced-deadlock.js';
import { proveSecondFactor } from './fixtures/second-factor.js';
import { prismaRun, recomputedWorks, storedWorks, type WorkState } from './fixtures/stock-summary.js';
import { createWork } from './fixtures/works.js';
import { FakeMailSender } from './identity/account-email-helpers.js';

/**
 * Story 15-11: the printings of one work (same compared title and author) are grouped by the
 * database, and the summaries per work equal their recomputation after every write, alone and
 * when writes cross (criteria 6, 11 and 13).
 */
const PREFIX = 'e2e-works-';
const PASS = 'lecture8';
const PROOF = process.env.EDGE_PROXY_SECRET!;

/** A word no other book holds, per run: the titles below never meet the seed's or another file's. */
const TOKEN = `zw${randomUUID().replace(/[^a-f]/g, '').slice(0, 6)}`;

let ipCount = 0;
const nextIp = () => `10.61.${Math.floor(++ipCount / 250)}.${ipCount % 250}`;

function cookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown;
  const all = Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  return all.map((c) => c.split(';')[0]).join('; ');
}

/** A valid ISBN-13 of its own, per call. */
function newIsbn(): string {
  const body = `978${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
  const sum = [...body].reduce((total, digit, i) => total + Number(digit) * (i % 2 === 0 ? 1 : 3), 0);
  return `${body}${(10 - (sum % 10)) % 10}`;
}

describe('the printings of one work (story 15-11)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ip = nextIp();
  const owners: string[] = [];
  const clients: PrismaClient[] = [];
  const sessions: pg.Client[] = [];
  const http = () => {
    const agent = request(app.getHttpServer());
    const at = <T extends request.Test>(test: T) => test.set('x-binah-client-ip', ip).set('x-binah-edge', PROOF);
    return {
      post: (url: string) => at(agent.post(url)),
      patch: (url: string) => at(agent.patch(url)),
      put: (url: string) => at(agent.put(url)),
      delete: (url: string) => at(agent.delete(url)),
    };
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailSender)
      .useValue(new FakeMailSender())
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
  });

  beforeEach(() => {
    ip = nextIp();
  });

  afterAll(async () => {
    await Promise.all(sessions.map((session) => session.end()));
    await Promise.all(clients.map((made) => made.$disconnect()));
    const stores = await prisma.store.findMany({ where: { slug: { startsWith: PREFIX } }, select: { id: true } });
    const storeIds = stores.map((s) => s.id);
    const books = await prisma.book.findMany({ where: { OR: [{ slug: { startsWith: PREFIX } }, { title: { contains: TOKEN } }] }, select: { id: true } });
    const bookIds = books.map((b) => b.id);
    await prisma.listing.deleteMany({ where: { OR: [{ storeId: { in: storeIds } }, { bookId: { in: bookIds } }] } });
    await prisma.listingDraft.deleteMany({ where: { storeId: { in: storeIds } } });
    await prisma.photoUpload.deleteMany({ where: { storeId: { in: storeIds } } });
    await prisma.bookEdition.deleteMany({ where: { bookId: { in: bookIds } } });
    await prisma.book.deleteMany({ where: { id: { in: bookIds } } });
    const userIds = owners;
    await prisma.isbnFactsReport.deleteMany({ where: { storeId: { in: storeIds } } });
    await prisma.auditEntry.deleteMany({ where: { OR: [{ actorId: { in: userIds } }, { subjectId: { in: storeIds } }] } });
    await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
    await prisma.phoneVerification.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  async function account(label: string, role: Role = 'SELLER') {
    const email = `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
    ip = nextIp();
    const res = await http().post('/v1/auth/register').send({ name: label, email, password: PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
    const user = await prisma.user.update({ where: { email }, data: { role, emailVerifiedAt: new Date() }, select: { id: true } });
    if (role === 'ADMIN') {
      await proveSecondFactor(prisma, user.id);
      const at = new Date();
      const phone = `+2376${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
      await prisma.phoneVerification.create({ data: { userId: user.id, phoneE164: phone, codeHash: 'a'.repeat(64), createdAt: at, expiresAt: at, consumedAt: at, verifiedAt: at } });
    }
    owners.push(user.id);
    return { id: user.id, cookie: cookieHeader(res) };
  }

  async function shop(label: string, city: City = 'YAOUNDE') {
    const owner = await account(label);
    const store = await prisma.store.create({
      data: { slug: `${PREFIX}${label}-${randomUUID().slice(0, 8)}`, name: `Boutique ${label}`, district: 'Bastos', city, ownerId: owner.id, status: 'APPROVED', reviewedAt: new Date(), reviewedById: owner.id },
    });
    return { ...owner, store };
  }

  const title = (label: string) => `${label} ${TOKEN} ${randomUUID().slice(0, 6)}`;

  type Printing = { title: string; author?: string; language?: string | null; rayon?: Rayon | null; createdAt?: Date };
  const printing = ({ title, author = 'Cal Newport', ...data }: Printing) =>
    createWork(prisma, { slug: `${PREFIX}${randomUUID()}`, title, author, ...data });

  const copy = (
    book: { id: string; editionId: string },
    storeId: string,
    data: { quantity?: number; priceXaf?: number; condition?: BookCondition; id?: string } = {},
  ) => prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId, condition: 'GOOD', priceXaf: 2500, quantity: 1, ...data } });

  const run = () => prismaRun(prisma as unknown as Parameters<typeof prismaRun>[0]);
  /** The groups and the per-work summaries of the books `ids` equal their recomputation; answers them. */
  async function right(ids: string[], label = ''): Promise<WorkState> {
    const state = await storedWorks(run(), ids);
    expect(state, `works ${label}`).toEqual(await recomputedWorks(run(), ids));
    return state;
  }

  /** `workId` of each of `ids`, in order. */
  async function worksOf(...ids: string[]): Promise<string[]> {
    const rows = await prisma.$queryRawUnsafe<Array<{ id: string; workId: string }>>(`SELECT "id", "workId" FROM "Book" WHERE "id" = ANY($1::uuid[])`, ids);
    const byId = new Map(rows.map((r) => [r.id, r.workId]));
    return ids.map((id) => byId.get(id)!);
  }
  async function scopesOf(workId: string): Promise<Array<{ scope: string; shopsCount: number; minPriceXaf: number; rayon: string | null }>> {
    return prisma.$queryRawUnsafe(`SELECT "scope", "shopsCount", "minPriceXaf", "rayon"::text AS "rayon" FROM "WorkStockSummary" WHERE "workId" = $1::uuid ORDER BY "scope"`, workId);
  }

  async function keyOf(t: string, a: string): Promise<string | null> {
    const [row] = await prisma.$queryRaw<Array<{ key: string | null }>>`SELECT public.binah_work_key(${t}, ${a}) AS "key"`;
    return row!.key;
  }

  describe('the key: the same compared title and author, or none', () => {
    it.each<[string, [string, string], [string, string]]>([
      ['accents, case and spaces', ['  Les  Impatientes ', 'Djaïli Amadou Amal'], ['les impatientes', 'djaili  amadou amal']],
      ['typographic apostrophe', ['L’Aventure ambiguë', 'Cheikh Hamidou Kane'], ["l'aventure ambigue", 'Kane, Cheikh Hamidou']],
      ['« Newport, Cal » is « Cal Newport »', ['Deep Work', 'Newport, Cal'], ['Deep Work', 'Cal Newport']],
      ['« et » is « & »', ['Nudge', 'Thaler et Sunstein'], ['Nudge', 'Thaler & Sunstein']],
      ['« and » too', ['Nudge', 'Thaler and Sunstein'], ['Nudge', 'Sunstein; Thaler']],
      ['dots and hyphens', ['Candide', 'F.-M. Arouet'], ['Candide', 'F M Arouet']],
      ['a Cyrillic author', ['Война и мир', 'Лев Толстой'], ['война и мир', 'Толстой Лев']],
    ])('%s: one work', async (_, a, b) => {
      const [left, right] = [await keyOf(...a), await keyOf(...b)];
      expect(left).not.toBeNull();
      expect(left).toBe(right);
    });

    it.each<[string, [string, string], [string, string]]>([
      ['the same title, another author', ['Traction', 'Gabriel Weinberg'], ['Traction', 'Gino Wickman']],
      ['an initial more', ['Nudge', 'Richard Thaler'], ['Nudge', 'Richard H. Thaler']],
      ['a co-author more', ['Nudge', 'Richard Thaler'], ['Nudge', 'Richard Thaler & Cass Sunstein']],
      ['a subtitle is part of the title', ['Deep Work', 'Cal Newport'], ['Deep Work: focus', 'Cal Newport']],
    ])('%s: two works', async (_, a, b) => {
      expect(await keyOf(...a)).not.toBe(await keyOf(...b));
    });

    it('an author that names nobody, or an empty one, gives no key; nor does an empty title', async () => {
      const nobody = [
        'collectif', 'ouvrage collectif', 'collectif d’auteurs', "Collectif d'Auteurs", 'collective', 'anonyme', 'anonymous', 'divers', 'auteurs divers',
        'plusieurs auteurs', 'various', 'various authors', 'inconnu', 'auteur inconnu', 'unknown', 'author unknown', 'n/a', 'na',
      ];
      for (const author of nobody) {
        expect(await keyOf('Mathématiques', author.toUpperCase()), author).toBeNull();
        expect(await keyOf('Mathématiques', author), author).toBeNull();
      }
      for (const author of ['', '  ', 'et', ' & , . ']) expect(await keyOf('Mathématiques', author), `« ${author} »`).toBeNull();
      expect(await keyOf('   ', 'Cal Newport')).toBeNull();
      // Only the whole author: « Collectif des Femmes » names somebody.
      expect(await keyOf('Mathématiques', 'Collectif des Femmes')).not.toBeNull();
    });
  });

  describe('the group follows every write', () => {
    it('two printings in two languages, and a third of unknown language, are one work headed by the oldest; « Collectif » stays alone', async () => {
      const t = title('Deep Work');
      const en = await printing({ title: t, language: 'en', rayon: 'BUSINESS' });
      const fr = await printing({ title: t, language: 'fr', author: 'Newport, Cal' });
      const unknown = await printing({ title: t.toUpperCase(), language: null });
      expect(await worksOf(en.id, fr.id, unknown.id)).toEqual([en.id, en.id, en.id]);
      const a = await printing({ title: title('Maths'), author: 'Collectif', language: 'fr' });
      const b = await printing({ title: a.title, author: 'collectif', language: 'en' });
      expect(await worksOf(a.id, b.id)).toEqual([a.id, b.id]);
      await right([en.id, a.id, b.id]);
    });

    it('a title corrected in, then out; an author corrected to one that names nobody; the oldest deleted', async () => {
      const t = title('Antifragile');
      const first = await printing({ title: t, createdAt: new Date(Date.UTC(2026, 0, 1)) });
      const second = await printing({ title: title('Autre'), createdAt: new Date(Date.UTC(2026, 1, 1)) });
      const third = await printing({ title: t, createdAt: new Date(Date.UTC(2026, 2, 1)) });
      const s1 = await shop('corrected');
      const s2 = await shop('corrected-2');
      await copy(first, s1.store.id, { priceXaf: 3000 });
      await copy(second, s2.store.id, { priceXaf: 1000 });
      await copy(third, s1.store.id, { priceXaf: 4000 });
      expect(await worksOf(first.id, second.id, third.id)).toEqual([first.id, second.id, first.id]);
      // Corrected in.
      await prisma.book.update({ where: { id: second.id }, data: { title: t } });
      expect(await worksOf(first.id, second.id, third.id)).toEqual([first.id, first.id, first.id]);
      await right([first.id]);
      expect(await scopesOf(first.id)).toMatchObject([{ scope: '*', shopsCount: 2, minPriceXaf: 1000 }, { scope: 'fr', shopsCount: 2 }]);
      // Corrected out.
      await prisma.book.update({ where: { id: second.id }, data: { title: title('Encore autre') } });
      expect(await worksOf(first.id, second.id, third.id)).toEqual([first.id, second.id, first.id]);
      await right([first.id, second.id]);
      // An author that names nobody: alone.
      await prisma.book.update({ where: { id: third.id }, data: { author: 'Anonyme' } });
      expect(await worksOf(first.id, third.id)).toEqual([first.id, third.id]);
      await right([first.id, third.id]);
      await prisma.book.update({ where: { id: third.id }, data: { author: 'Cal Newport' } });
      expect(await worksOf(third.id)).toEqual([first.id]);
      // The head deleted: the others stay together under the next oldest.
      await prisma.book.update({ where: { id: second.id }, data: { title: t } });
      await prisma.listing.deleteMany({ where: { bookId: first.id } });
      await prisma.book.delete({ where: { id: first.id } });
      expect(await worksOf(second.id, third.id)).toEqual([second.id, second.id]);
      await right([second.id, third.id]);
      expect(await scopesOf(second.id)).toMatchObject([{ scope: '*', minPriceXaf: 1000 }, { scope: 'fr' }]);
    });

    it('rayon: the oldest printing that has one, filled later too', async () => {
      const t = title('Marketing');
      const old = await printing({ title: t, rayon: null, createdAt: new Date(Date.UTC(2026, 0, 1)) });
      const young = await printing({ title: t, rayon: 'BUSINESS', createdAt: new Date(Date.UTC(2026, 1, 1)) });
      const seller = await shop('rayon');
      await copy(old, seller.store.id);
      const rayons = () => prisma.$queryRawUnsafe(`SELECT "workRayon"::text AS "workRayon" FROM "Book" WHERE "workId" = $1::uuid`, old.id);
      expect(await rayons()).toEqual([{ workRayon: 'BUSINESS' }, { workRayon: 'BUSINESS' }]);
      expect(await scopesOf(old.id)).toMatchObject([{ rayon: 'BUSINESS' }, { rayon: 'BUSINESS' }]);
      await prisma.book.update({ where: { id: old.id }, data: { rayon: 'ESSAIS' } });
      expect(await rayons()).toEqual([{ workRayon: 'ESSAIS' }, { workRayon: 'ESSAIS' }]);
      await right([old.id, young.id]);
    });

    it('both printings written in one statement are one work; a printing created with an older date becomes the head', async () => {
      const t = title('Steve Jobs');
      const slugs = [`${PREFIX}${randomUUID()}`, `${PREFIX}${randomUUID()}`];
      await prisma.book.createMany({ data: slugs.map((slug, i) => ({ slug, title: t, author: 'Walter Isaacson', language: i ? 'en' : 'fr' })) });
      const made = await prisma.book.findMany({ where: { slug: { in: slugs } }, select: { id: true }, orderBy: { id: 'asc' } });
      expect(new Set(await worksOf(...made.map((b) => b.id)))).toEqual(new Set([made[0]!.id]));
      const older = await printing({ title: t, author: 'Isaacson, Walter', createdAt: new Date(Date.UTC(2020, 0, 1)) });
      expect(await worksOf(older.id, ...made.map((b) => b.id))).toEqual([older.id, older.id, older.id]);
      await right([older.id]);
    });
  });

  describe('the summaries per work and scope', () => {
    it('one shop with both languages counts once; unknown language only in all copies; a sold-out language loses its row; a shop suspended then approved; a language corrected', async () => {
      const t = title('Atomic Habits');
      const fr = await printing({ title: t, language: 'fr', createdAt: new Date(Date.UTC(2026, 0, 1)) });
      const en = await printing({ title: t, language: 'en' });
      const none = await printing({ title: t, language: null });
      const both = await shop('both', 'DOUALA');
      const other = await shop('other', 'KRIBI');
      const last = await copy(fr, both.store.id, { priceXaf: 6000, condition: 'GOOD' });
      await copy(en, both.store.id, { priceXaf: 3000, condition: 'NEW' });
      await copy(none, other.store.id, { priceXaf: 1000 });
      await right([fr.id]);
      expect(await scopesOf(fr.id)).toMatchObject([
        { scope: '*', shopsCount: 2, minPriceXaf: 1000 },
        { scope: 'en', shopsCount: 1, minPriceXaf: 3000 },
        { scope: 'fr', shopsCount: 1, minPriceXaf: 6000 },
      ]);
      await prisma.listing.update({ where: { id: last.id }, data: { quantity: 0 } });
      expect((await scopesOf(fr.id)).map((s) => s.scope)).toEqual(['*', 'en']);
      await right([fr.id]);
      await prisma.store.update({ where: { id: both.store.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } });
      expect((await scopesOf(fr.id)).map((s) => s.scope)).toEqual(['*']);
      await right([fr.id]);
      await prisma.store.update({ where: { id: both.store.id }, data: { status: 'APPROVED', suspendedAt: null } });
      await right([fr.id]);
      await prisma.book.update({ where: { id: none.id }, data: { language: 'es' } });
      expect((await scopesOf(fr.id)).map((s) => s.scope)).toEqual(['*', 'en', 'es']);
      await right([fr.id]);
      await prisma.book.update({ where: { id: en.id }, data: { language: 'fr' } });
      expect((await scopesOf(fr.id)).map((s) => s.scope)).toEqual(['*', 'es', 'fr']);
      await right([fr.id]);
    });
  });

  describe('one book, two titles (story 15-12): a French and an English title are one work when the link is sure', () => {
    const AUTHOR = `Ferdinand Oyono ${TOKEN}`;
    /** A copy of `of` put in the studio by `by` with the title `other`: a draft, or published at once. */
    async function listed(by: { cookie: string; store: { id: string } }, of: { title: string; language: string }, other: { title: string; language: string } | null, publish: boolean) {
      const photo = await upload(by.store.id);
      ip = nextIp();
      const res = await http()
        .post('/v1/seller/listings')
        .set('Cookie', by.cookie)
        .send({ book: { title: of.title, author: AUTHOR, language: of.language }, condition: 'GOOD', priceXaf: 900, publish, photoUploadIds: [photo.id], ...(other && { otherTitle: other }) })
        .expect(201);
      return res.body.id as string;
    }
    type Made = Awaited<ReturnType<typeof printing>>;
    /** Letters only: a title's digits are compared (the volumes' rule). */
    const letters = (length: number) => randomUUID().slice(0, length).replace(/[0-9]/g, (d) => 'ghijklmnop'[Number(d)]!);
    const name = (label: string) => `${label} ${TOKEN} ${letters(8)}`;
    const fr = (t: string, author = AUTHOR, data: Partial<Printing> = {}) => printing({ title: t, author, language: 'fr', ...data });
    const en = (t: string, author = AUTHOR, data: Partial<Printing> = {}) => printing({ title: t, author, language: 'en', ...data });

    /** An open source gives `from` the other title `other`, as the title job writes it. */
    const source = (from: Made, other: Pick<Made, 'title'>, language = 'en', by: 'OPEN_LIBRARY' | 'WIKIDATA' = 'OPEN_LIBRARY', kind: 'TRANSLATION' | 'VARIANT' = 'TRANSLATION') =>
      prisma.$transaction((tx) => createAlias(tx, from.id, { title: other.title, language, source: by, sourceRef: `/books/${randomUUID().slice(0, 8)}`, kind }));

    /** The shop `shop` types `other` on a copy of `from`; answers the copy, the one that carries the title. */
    async function typed(shopOf: { store: { id: string } }, from: Made, other: Pick<Made, 'title'>, language = 'en') {
      const listing = await copy(from, shopOf.store.id);
      await prisma.$transaction((tx) => setCopyOtherTitle(tx, from.id, { listingId: listing.id, storeId: shopOf.store.id }, { title: other.title, language }));
      return listing;
    }

    async function together(a: Made, b: Made, expected: boolean, label = '') {
      const [x, y] = await worksOf(a.id, b.id);
      expect(x === y, `one work ${label}: « ${a.title} » and « ${b.title} »`).toBe(expected);
      await right([a.id, b.id], label);
    }

    it('criterion 4: one shop alone never, on one book or on both; a second shop on either book joins them, and they stay joined when both leave', async () => {
      const [one, two, third] = await Promise.all([shop('pair-one'), shop('pair-two'), shop('pair-third')]);
      for (const side of ['fr', 'en'] as const) {
        const f = await fr(name('Une vie de boy'));
        const e = await en(name('Houseboy'));
        await copy(f, third.store.id);
        await copy(e, third.store.id);
        const first = await typed(one, f, e);
        await together(f, e, false, 'one shop, one book');
        // Again, on another copy and on the other book: still one shop.
        const again = await typed(one, f, e);
        const reverse = await typed(one, e, f, 'fr');
        await together(f, e, false, 'one shop, both books');
        const second = side === 'fr' ? await typed(two, f, e) : await typed(two, e, f, 'fr');
        await together(f, e, true, `two shops, the second on ${side}`);
        // Every copy withdrawn or its field cleared: the link stays.
        await prisma.$transaction(async (tx) => {
          for (const listing of [first, again, reverse]) await releaseClaims(tx, listing.id);
          await setCopyOtherTitle(tx, side === 'fr' ? f.id : e.id, { listingId: second.id, storeId: two.store.id }, null);
        });
        await prisma.listing.deleteMany({ where: { id: { in: [first.id, again.id, reverse.id, second.id] } } });
        await together(f, e, true, 'both left');
        expect((await scopesOf((await worksOf(f.id))[0]!)).map((w) => [w.scope, w.shopsCount])).toEqual([['*', 1], ['en', 1], ['fr', 1]]);
      }
    });

    it('two shop-made printings of a pair: the emptied one stays while the other has a copy, and both go with the last one', async () => {
      const [one, two] = [await shop('orphan-one'), await shop('orphan-two')];
      const [frTitle, enTitle, author] = [name('Une vie de boy'), name('Houseboy'), `Oyono ${TOKEN} ${letters(8)}`];
      // Drafts: deleted below (a published copy is never). A draft vouches for nothing, so an open source pairs the two.
      const draft = async (by: typeof one, title: string, language: string) => {
        ip = nextIp();
        const res = await http()
          .post('/v1/seller/listings')
          .set('Cookie', by.cookie)
          .send({ book: { title, author, language }, condition: 'GOOD', priceXaf: 900, publish: false })
          .expect(201);
        return res.body.id as string;
      };
      const french = await draft(one, frTitle, 'fr');
      const english = await draft(two, enTitle, 'en');
      const [frBook, enBook] = [await bookOfListing(french), await bookOfListing(english)];
      await source({ id: frBook } as Made, { title: enTitle });
      expect(new Set(await worksOf(frBook, enBook)).size).toBe(1);

      ip = nextIp();
      await http().delete(`/v1/seller/listings/${english}`).set('Cookie', two.cookie).expect(204);
      expect(await prisma.book.count({ where: { id: { in: [frBook, enBook] } } })).toBe(2);
      expect(new Set(await worksOf(frBook, enBook)).size).toBe(1);

      ip = nextIp();
      await http().delete(`/v1/seller/listings/${french}`).set('Cookie', one.cookie).expect(204);
      expect(await prisma.book.count({ where: { id: { in: [frBook, enBook] } } })).toBe(0);
    });

    it.each(['« Publier »', 'a studio draft’s « Publier »', 'a title typed on a published copy'] as const)('review P2-4: a draft vouches for nothing; the vote is written at %s', async (path) => {
      const [one, two] = await Promise.all([shop(`draft-one`), shop(`draft-two`)]);
      const f = await fr(name('Brouillon'));
      const e = await en(name('Draft'));
      const french = { title: f.title, language: 'fr' };
      const english = { title: e.title, language: 'en' };
      await listed(one, french, english, true);
      const draft = await listed(two, english, french, false);
      await together(f, e, false, 'the second shop has a draft only');
      ip = nextIp();
      if (path === '« Publier »') await http().post(`/v1/seller/listings/${draft}/publish`).set('Cookie', two.cookie).expect(200);
      else if (path === 'a studio draft’s « Publier »') {
        const change = await http().post(`/v1/seller/listings/${draft}/draft`).set('Cookie', two.cookie).expect(200);
        await http().post(`/v1/seller/drafts/${change.body.id}/publish`).set('Cookie', two.cookie).expect(200);
      } else {
        // A published copy of the second shop, then the title typed on it.
        const published = await listed(two, english, null, true);
        await together(f, e, false, 'no title yet');
        ip = nextIp();
        await http().patch(`/v1/seller/listings/${published}`).set('Cookie', two.cookie).send({ otherTitle: french }).expect(200);
      }
      await together(f, e, true, `voted by ${path}`);
    });

    it('a sure link in one direction only joins, from either side; an open source alone is enough', async () => {
      const f = await fr(name('Le Vieux Nègre'));
      const e = await en(name('The Old Man'));
      await source(e, f, 'fr');
      await together(f, e, true, 'from the English printing');
      const f2 = await fr(name('Chemin d’Europe'));
      const e2 = await en(name('Road to Europe'));
      await source(f2, e2, 'en', 'WIKIDATA');
      await together(f2, e2, true, 'from the French printing');
    });

    it.each<[string, { author?: string; language?: string | null; title?: string }, { author?: string; language?: string | null; title?: string }, boolean]>([
      ['another author', {}, { author: `Mongo Beti ${TOKEN}` }, false],
      ['an initial', {}, { author: `F. Oyono ${TOKEN}` }, false],
      ['« Collectif »', { author: 'Collectif' }, { author: 'Collectif' }, false],
      ['a language unknown', {}, { language: null }, false],
      ['two titles in one language', {}, { language: 'fr' }, false],
      ['« Tome 1 » and « Volume 2 »', { title: 'Tome 1' }, { title: 'Volume 2' }, false],
      ['a volume in one title only', { title: 'Les Misérables, tome 2' }, { title: 'Les Misérables' }, false],
      ['other numbers', { title: 'Sept 7' }, { title: 'Nine 9' }, false],
      ['« Oyono, Ferdinand »', {}, { author: `Oyono, Ferdinand ${TOKEN}` }, true],
      ['« 1984 » and « Nineteen Eighty-Four »', { title: '1984' }, { title: 'Nineteen Eighty-Four' }, true],
      ['« Tome II » and « Volume 2 »', { title: 'Tome II' }, { title: 'Volume 2' }, true],
      ['« t. 3 » and « Book III »', { title: 't. 3' }, { title: 'Book III' }, true],
      ['« Livre civil » has no volume', { title: 'Livre civil' }, { title: 'Civil law' }, true],
      ['« Vol 714 » is a flight, « vol » as the first word', { title: 'Vol 714 pour Sydney' }, { title: 'Flight 714 to Sydney' }, true],
      ['« vol. 2 » after a title is a volume', { title: 'Histoire, vol. 2' }, { title: 'History' }, false],
      ['a thousands space', { title: '20 000 lieues' }, { title: '20000 Leagues' }, true],
      ['a narrow space and a comma', { title: '20\u202f000 lieues' }, { title: '20,000 Leagues' }, true],
      ['« Partie I » and « Part II »', { title: 'Dune, partie I' }, { title: 'Dune, part II' }, false],
      ['« Partie II » and « Part 2 »', { title: 'Dune, partie II' }, { title: 'Dune, part 2' }, true],
      ['every volume number', { title: 'Tome I, volume II' }, { title: 'Volume I, book III' }, false],
    ])('criterion 5, %s', async (_, left, right_, joined) => {
      const tag = letters(6);
      const named = (t: string | undefined, fallback: string) => `${t ?? fallback} ${TOKEN}${tag}`;
      const f = await printing({ title: named(left.title, 'Une vie'), author: left.author ?? AUTHOR, language: left.language === undefined ? 'fr' : left.language });
      const e = await printing({ title: named(right_.title, 'A life'), author: right_.author ?? AUTHOR, language: right_.language === undefined ? 'en' : right_.language });
      await source(f, e, e.language ?? 'en');
      await together(f, e, joined);
    });

    it('criterion 5: an open source takes the place of two shops’ pair; a source’s pair is never replaced', async () => {
      const [one, two] = await Promise.all([shop('boy-one'), shop('boy-two')]);
      const f = await fr(name('Une vie de boy'));
      const boy = await en(name('Boy!'));
      const houseboy = await en(name('Houseboy'));
      await typed(one, f, boy);
      await typed(two, f, boy);
      await together(f, boy, true, 'two shops');
      await source(f, houseboy);
      await together(f, houseboy, true, 'the source takes the place');
      await together(f, boy, false, 'Boy! apart');

      const f2 = await fr(name('Une vie de boy'));
      const first = await en(name('Houseboy'));
      const later = await en(name('Boy!'));
      await source(f2, first);
      await source(f2, later, 'en', 'WIKIDATA', 'VARIANT');
      await together(f2, first, true, 'the first source kept');
      await together(f2, later, false, 'a later source changes nothing');
      await typed(one, f2, later);
      await typed(two, f2, later);
      await together(f2, first, true, 'two shops change nothing');
      await together(f2, later, false);
    });

    it('the links of one kind: the one sure first; two titles given at once, the translation before the variant; an old one-shop title lifted by a source is dated that day', async () => {
      const one = await shop('order-one');
      const f = await fr(name('Ordre'));
      const x = await en(name('First'));
      const y = await en(name('Second'));
      await source(f, x, 'en', 'OPEN_LIBRARY', 'VARIANT');
      await source(f, y, 'en', 'OPEN_LIBRARY', 'TRANSLATION');
      await together(f, x, true, 'the first source, though a variant');
      const f2 = await fr(name('Ensemble'));
      const variant = await en(name('Variant'));
      const main = await en(name('Main'));
      await prisma.$transaction(async (tx) => {
        for (const [other, kind] of [[variant, 'VARIANT'], [main, 'TRANSLATION']] as const)
          await createAlias(tx, f2.id, { title: other.title, language: 'en', source: 'OPEN_LIBRARY', sourceRef: '/books/OL1M', kind });
      });
      await together(f2, main, true, 'at once, the translation');
      // A title one shop typed long ago, lifted by a source after another source's: it is not the older link.
      const f3 = await fr(name('Ancien'));
      const old = await en(name('Old'));
      const kept = await en(name('Kept'));
      await typed(one, f3, old);
      await prisma.bookTitleAlias.updateMany({ where: { bookId: f3.id }, data: { createdAt: new Date(Date.UTC(2025, 0, 1)) } });
      await source(f3, kept);
      await source(f3, old, 'en', 'WIKIDATA');
      await together(f3, kept, true, 'the source in place keeps its title');
      await together(f3, old, false);
    });

    it('a book listed after its link never takes a title’s partner, however old the link', async () => {
      const f = await fr(name('Liste'));
      const absent = { title: name('Absent') };
      const present = await en(name('Present'));
      await source(f, absent);
      await prisma.bookTitleAlias.updateMany({ where: { bookId: f.id }, data: { createdAt: new Date(Date.UTC(2025, 0, 1)) } });
      await source(f, present, 'en', 'WIKIDATA');
      await together(f, present, true);
      const listed = await en(absent.title);
      await together(f, present, true, 'the partner is kept');
      await together(f, listed, false);
    });

    it('story 15-16: only the owner’s link joins titles of another volume or with other numbers', async () => {
      const [one, two] = await Promise.all([shop('vol-one'), shop('vol-two')]);
      const owner = (from: Made, other: Made, language: string) =>
        prisma.$transaction((tx) => createAlias(tx, from.id, { title: other.title, language, source: 'OWNER' }));
      for (const [french, english] of [['La Saga, tome 1', 'The Saga, volume 2'], ['La Saga, tome 2', 'The Saga'], ['Fahrenheit 451', 'Fahrenheit 452']]) {
        const tag = letters(6);
        const f = await fr(`${french} ${TOKEN}${tag}`);
        const e = await en(`${english} ${TOKEN}${tag}`);
        await source(f, e);
        await typed(one, e, f, 'fr');
        await typed(two, e, f, 'fr');
        await together(f, e, false, 'a source and two shops');
        // The owner's word on the other side: the row of the English book.
        await prisma.bookTitleAlias.deleteMany({ where: { bookId: { in: [e.id] } } });
        await owner(e, f, 'fr');
        await together(f, e, true, 'the owner');
      }
    });

    it('an OWNER title written by hand takes the place of a source’s (15-16 relies on it)', async () => {
      const f = await fr(name('Patron'));
      const sourced = await en(name('Sourced'));
      const chosen = await en(name('Chosen'));
      await source(f, sourced);
      await together(f, sourced, true);
      await prisma.$executeRaw`INSERT INTO "BookTitleAlias" ("id", "bookId", "title", "language", "source")
        VALUES (gen_random_uuid(), ${f.id}::uuid, ${chosen.title}, 'en', 'OWNER')`;
      await together(f, chosen, true, 'the owner’s');
      await together(f, sourced, false);
    });

    it('a removed title refuses the pair in its own language only, on either book', async () => {
      const admin = await account('refusal-admin', 'ADMIN');
      const remove = (bookId: string, t: string, language: string) =>
        prisma.$executeRaw`INSERT INTO "BookTitleAlias" ("id", "bookId", "title", "language", "source", "removedAt", "removedBy")
          VALUES (gen_random_uuid(), ${bookId}::uuid, ${t}, ${language}, 'SELLER', now(), ${admin.id}::uuid)
          ON CONFLICT ("bookId", "language", "searchTitle") DO UPDATE SET "removedAt" = now(), "removedBy" = EXCLUDED."removedBy"`;
      const f = await fr(name('Refus'));
      const e = await en(name('Refusal'));
      await source(f, e);
      await remove(f.id, e.title, 'de');
      await together(f, e, true, 'removed in German');
      await remove(e.id, f.title, 'fr');
      await together(f, e, false, 'removed on the other book');
    });

    it('review P1-2: a removed row on a German printing of the title refuses nothing: the pair stays, a later link joins', async () => {
      const admin = await account('german-admin', 'ADMIN');
      const removedOn = (bookId: string, t: string) =>
        prisma.$executeRaw`INSERT INTO "BookTitleAlias" ("id", "bookId", "title", "language", "source", "removedAt", "removedBy")
          VALUES (gen_random_uuid(), ${bookId}::uuid, ${t}, 'fr', 'CATALOGUE_MATCH', now(), ${admin.id}::uuid)`;
      const german = (t: string) => printing({ title: t, author: AUTHOR, language: 'de' });
      const f = await fr(name('Deutsch'));
      const e = await en(name('German'));
      const d = await german(e.title);
      await source(f, e);
      await removedOn(d.id, f.title);
      await together(f, e, true, 'the pair stays');
      const f2 = await fr(name('Deutsch'));
      const e2 = await en(name('German'));
      await removedOn((await german(e2.title)).id, f2.title);
      await source(f2, e2);
      await together(f2, e2, true, 'a later link joins');
    });

    it.each(['en', 'fr'] as const)('review P1-1: one shop typed the title first, then an open source answers for the %s edition: it counts', async (side) => {
      const one = await shop(`lifted-${side}`);
      const f = await fr(name('Une vie de boy'));
      const e = await en(name('Houseboy'));
      await typed(one, f, e);
      await together(f, e, false, 'one shop');
      const [from, other, language] = side === 'en' ? ([e, f, 'fr'] as const) : ([f, e, 'en'] as const);
      await source(from, other, language);
      expect(await prisma.bookTitleAlias.findMany({ where: { bookId: from.id }, select: { source: true, sourceRef: true } })).toEqual([{ source: 'OPEN_LIBRARY', sourceRef: expect.any(String) }]);
      await together(f, e, true, `the source on the ${side} edition`);
    });

    /** The author as the other side spells it: compared the same, never linked by 15-03's catalogue match. */
    const REVERSED = `Oyono, Ferdinand ${TOKEN}`;
    const released = (...ids: string[]) =>
      prisma.$transaction(async (tx) => {
        for (const id of ids) await releaseClaims(tx, id);
      });
    const titlesOn = async (bookId: string) => (await prisma.bookTitleAlias.findMany({ where: { bookId }, select: { title: true } })).map((a) => a.title).sort();

    it('review P2-5: a released title is kept while it names the other title of its own work', async () => {
      const one = await shop('keep-same-work');
      const f = await fr(name('Garde'));
      const e = await en(name('Keep'), REVERSED);
      await source(f, e);
      await together(f, e, true);
      const listing = await typed(one, e, f, 'fr');
      await released(listing.id);
      expect(await titlesOn(e.id)).toEqual([f.title]);
    });

    it('review 2 P3-6: a draft’s vote keeps no released title: one shop published it and another had it on a draft only', async () => {
      const [one, two] = await Promise.all([shop('draft-vote-one'), shop('draft-vote-two')]);
      const f = await fr(name('Brouillon gardé'));
      const e = await en(name('Kept Draft'), REVERSED);
      const published = await typed(one, f, e);
      const draft = await copy(f, two.store.id);
      await prisma.listing.update({ where: { id: draft.id }, data: { status: 'DRAFT', publishedAt: null } });
      await prisma.$transaction((tx) => setCopyOtherTitle(tx, f.id, { listingId: draft.id, storeId: two.store.id }, { title: e.title, language: 'en' }));
      await together(f, e, false, 'one vote only');
      await released(published.id);
      expect(await titlesOn(f.id), 'the draft still claims it').toEqual([e.title]);
      await released(draft.id);
      expect(await titlesOn(f.id)).toEqual([]);
    });

    it('review P2-5: a released title two shops typed is kept, even replaced by a source’s pair', async () => {
      const [one, two] = await Promise.all([shop('keep-one'), shop('keep-two')]);
      const f = await fr(name('Deux'));
      const boy = await en(name('Boy!'), REVERSED);
      const houseboy = await en(name('Houseboy'), REVERSED);
      const first = await typed(one, f, boy);
      const second = await typed(two, f, boy);
      await together(f, boy, true, 'two shops');
      await source(f, houseboy);
      await together(f, boy, false, 'replaced');
      await released(first.id, second.id);
      expect(await titlesOn(f.id)).toEqual([boy.title, houseboy.title].sort());
    });

    it('the pair ends with a printing deleted, a language or a title corrected, and comes back with them', async () => {
      const f = await fr(name('Fin'));
      const e = await en(name('End'));
      const bystander = await en(name('Bystander'));
      await source(f, e);
      await together(f, e, true);
      await prisma.book.update({ where: { id: e.id }, data: { language: 'de' } });
      await together(f, e, false, 'another language');
      await prisma.book.update({ where: { id: e.id }, data: { language: 'en' } });
      await together(f, e, true);
      await prisma.book.update({ where: { id: e.id }, data: { title: bystander.title } });
      await together(f, e, false, 'another title');
      await prisma.book.update({ where: { id: e.id }, data: { title: e.title.toUpperCase() } });
      await together(f, e, true, 'the same title, other case');
      await prisma.book.update({ where: { id: e.id }, data: { author: `Mongo Beti ${TOKEN}` } });
      await together(f, e, false, 'another author');
      await prisma.book.update({ where: { id: e.id }, data: { author: AUTHOR } });
      await together(f, e, true);
      await prisma.book.delete({ where: { id: e.id } });
      expect(await worksOf(f.id)).toEqual([f.id]);
      await right([f.id]);
    });

    it('« Deep Work » in both languages and a French title linked to it: one book, three printings', async () => {
      const t = name('Deep Work');
      const a = await fr(t);
      const b = await en(t);
      const c = await fr(name('Travail en profondeur'));
      await source(c, a);
      expect(new Set(await worksOf(a.id, b.id, c.id)).size).toBe(1);
      await right([a.id]);
    });
  });

  /** A ready upload of the shop, as the photo routes leave it. */
  const upload = (storeId: string) =>
    prisma.photoUpload.create({
      data: { storeId, publicId: `${process.env.CLOUDINARY_FOLDER}/listings/${randomUUID()}`, status: 'READY', bytes: 1000, format: 'jpg', width: 1500, height: 2000, version: 1796411361n, readyAt: new Date() },
    });

  async function publish(seller: { cookie: string; store: { id: string } }, book: { title: string; author: string; isbn?: string; language?: string }) {
    const photo = await upload(seller.store.id);
    ip = nextIp();
    return http()
      .post('/v1/seller/listings')
      .set('Cookie', seller.cookie)
      .send({ book, condition: 'GOOD', priceXaf: 2500, quantity: 1, publish: true, photoUploadIds: [photo.id] });
  }

  const client = () => {
    const made = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL!, max: 1 }) });
    clients.push(made);
    return made;
  };
  const ask = (lines: Array<[string, number]>): ReserveRequest => ({
    holderRef: `checkout-${randomUUID()}`,
    idempotencyKey: randomUUID(),
    lines: lines.map(([listingId, quantity]) => ({ listingId, quantity })),
  });
  const bookOfListing = async (id: string) => (await prisma.listing.findUniqueOrThrow({ where: { id }, select: { bookId: true } })).bookId;

  describe('writes that cross', () => {
    it('a copy of a known book takes its work’s key before it locks the book (the one lock order)', async () => {
      const seller = await shop('ordered-publish');
      const t = title('Ordered');
      const known = await printing({ title: t });
      const { answer, bookRowFree } = await whileWorkKeyHeld(known.id, () => publish(seller, { title: t, author: known.author! }).then((res) => res));
      expect(bookRowFree, 'the book was not locked while the publish waited for its key').toBe(true);
      expect(answer.status).toBe(201);
      expect(await bookOfListing(answer.body.id)).toBe(known.id);
    });

    it('story 15-13: a suggestion whose printing changes language while the publish waits for its key is not joined', async () => {
      const seller = await shop('retongued');
      const t = title('Retongued');
      const en = await printing({ title: t, language: 'en' });
      const photo = await upload(seller.store.id);
      ip = nextIp();
      const answer = await changedWhileKeyHeld(en.id, { sql: `UPDATE "Book" SET "language" = 'fr' WHERE "id" = $1`, params: [en.id] }, () =>
        http()
          .post('/v1/seller/listings')
          .set('Cookie', seller.cookie)
          .send({ book: { title: t, author: 'Cal Newport', language: 'en' }, fromEditionId: en.editionId, condition: 'GOOD', priceXaf: 2000, quantity: 1, publish: true, photoUploadIds: [photo.id] })
          .then((res) => res),
      );
      expect(answer.status).toBe(201);
      const listing = await prisma.listing.findUniqueOrThrow({ where: { id: answer.body.id }, include: { book: true } });
      expect(listing.bookId).not.toBe(en.id);
      expect(listing.book.language).toBe('en');
    });

    it('story 15-13 (review P3-1): a printing with no key retitled while a publish of its old title waits for it: the copy does not land on it', async () => {
      const seller = await shop('retitled');
      const t = title('Retitled');
      const held = await printing({ title: t, author: 'Collectif', language: 'fr' });
      // As « Corriger » does: its id's key held, its title rewritten.
      const answer = await changedWhileKeyHeld(held.id, { sql: `UPDATE "Book" SET "title" = $2 WHERE "id" = $1`, params: [held.id, `${t} autre`] }, () =>
        publish(seller, { title: t, author: 'Collectif', language: 'fr' }).then((res) => res),
      );
      expect(answer.status).toBe(201);
      const listing = await prisma.listing.findUniqueOrThrow({ where: { id: answer.body.id }, include: { book: true } });
      expect(listing.bookId).not.toBe(held.id);
      expect(listing.book.title).toBe(t);
    });

    it('story 15-13 (review P3-1): a printing with no key named only once the publish holds its title is locked too, and read again', async () => {
      const seller = await shop('renamed-twice');
      const t = title('Twice');
      const other = await printing({ title: `${t} autre`, author: 'Collectif', language: 'fr' });
      const answer = await namedThenUnnamed(other.id, { title: t, was: other.title, author: 'Collectif' }, () =>
        publish(seller, { title: t, author: 'Collectif', language: 'fr' }).then((res) => res),
      );
      expect(answer.status).toBe(201);
      const listing = await prisma.listing.findUniqueOrThrow({ where: { id: answer.body.id }, include: { book: true } });
      expect(listing.bookId).not.toBe(other.id);
      expect(listing.book.title).toBe(t);
    });

    it('two shops creating the two printings at the same instant: one work, its summaries right (criterion 11)', async () => {
      const [a, b] = await Promise.all([shop('instant-a'), shop('instant-b')]);
      for (let round = 0; round < 10; round++) {
        const t = title('Instant');
        // Two languages (story 15-13: a copy of the same, or of none, would join the first printing).
        const [x, y] = await Promise.all([publish(a, { title: t, author: 'Cal Newport', language: 'fr' }), publish(b, { title: t, author: 'Newport, Cal', language: 'en' })]);
        expect([x.status, y.status], `round ${round}`).toEqual([201, 201]);
        const ids = [await bookOfListing(x.body.id), await bookOfListing(y.body.id)];
        expect(ids[0]).not.toBe(ids[1]);
        const [w1, w2] = await worksOf(...ids);
        expect(w1).toBe(w2);
        await right(ids, `round ${round}`);
      }
    });

    // Twenty rounds, each checked against a full recomputation: 10 to 15 s alone, past the 20 s default in the whole suite.
    it('opposite carts over the two printings of one work, then a hold on the last copy while its work regroups', { timeout: 60_000 }, async () => {
      const [s1, s2] = await Promise.all([shop('cart-a'), shop('cart-b')]);
      const [a, b] = [client(), client()];
      for (let round = 0; round < 10; round++) {
        const t = title('Cart');
        const x = await printing({ title: t, language: 'fr' });
        const y = await printing({ title: t, language: 'en' });
        const [ax, ay, by, bx] = Array.from({ length: 4 }, () => randomUUID()).sort() as [string, string, string, string];
        await Promise.all([copy(x, s1.store.id, { id: ax }), copy(y, s1.store.id, { id: ay }), copy(y, s2.store.id, { id: by }), copy(x, s2.store.id, { id: bx })]);
        const answers = await Promise.allSettled([new StockHolds(a).reserve(ask([[ax, 1], [ay, 1]])), new StockHolds(b).reserve(ask([[by, 1], [bx, 1]]))]);
        expect(answers.map((r) => (r.status === 'fulfilled' ? r.value.ok : String(r.reason))), `round ${round}`).toEqual([true, true]);
        await right([x.id, y.id], `carts ${round}`);
      }
      for (let round = 0; round < 10; round++) {
        const x = await printing({ title: title('Hold') });
        const y = await printing({ title: title('Target') });
        await copy(y, s2.store.id);
        const last = await copy(x, s1.store.id, { quantity: 1 });
        // A title corrected (the app's way: the works' locks first) while the last copy is held.
        const regroup = prisma.$transaction(async (tx) => {
          await tx.$executeRaw`SELECT public.binah_lock_works(ARRAY[${x.id}::uuid], ${y.title}::text, ${y.author}::text)`;
          await tx.book.update({ where: { id: x.id }, data: { title: y.title } });
        });
        const [held] = await Promise.all([new StockHolds(a).reserve(ask([[last.id, 1]])), regroup]);
        expect(held.ok, `round ${round}`).toBe(true);
        expect((await worksOf(x.id, y.id))[0]).toBe((await worksOf(x.id, y.id))[1]);
        await right([x.id, y.id], `hold ${round}`);
      }
    });

    it('story 15-13 (criterion 6): two shops listing the first French copy at the same instant, twenty rounds: one French printing', { timeout: 180_000 }, async () => {
      const [a, b] = await Promise.all([shop('french-a'), shop('french-b')]);
      for (let round = 0; round < 20; round++) {
        const t = title('French');
        const en = await printing({ title: t, language: 'en' });
        const [x, y] = await Promise.all([publish(a, { title: t, author: 'Cal Newport', language: 'fr' }), publish(b, { title: t, author: 'Newport, Cal', language: 'fr' })]);
        expect([x.status, y.status], `round ${round}`).toEqual([201, 201]);
        const ids = [await bookOfListing(x.body.id), await bookOfListing(y.body.id)];
        expect(ids[0], `round ${round}`).toBe(ids[1]);
        expect(await prisma.book.count({ where: { title: t, language: 'fr' } }), `round ${round}`).toBe(1);
        await right([en.id, ids[0]!], `round ${round}`);
      }
    });

    it('story 15-13 (criterion 6): a copy’s language corrected while another shop’s copy joins the printing it leaves: no 500, no copy lost', { timeout: 180_000 }, async () => {
      const [a, b] = await Promise.all([shop('leave-a'), shop('leave-b')]);
      for (let round = 0; round < 20; round++) {
        const t = title('Leave');
        // One round in two, a French printing waits: the copy moves to it and empties the English one; else its printing may change language.
        const fr = round % 2 ? await printing({ title: t, language: 'fr' }) : null;
        const first = await publish(a, { title: t, author: 'Cal Newport', language: 'en' });
        expect(first.status, `round ${round}`).toBe(201);
        const left = await prisma.listing.findUniqueOrThrow({ where: { id: first.body.id } });
        const photo = await upload(b.store.id);
        ip = nextIp();
        const [corrected, joined] = await Promise.all([
          http().patch(`/v1/seller/listings/${left.id}`).set('Cookie', a.cookie).send({ book: { title: t, author: 'Cal Newport', language: 'fr' } }),
          http()
            .post('/v1/seller/listings')
            .set('Cookie', b.cookie)
            // The suggestion tapped on the printing left, its language kept.
            .send({ book: { title: t, author: 'Cal Newport', language: 'en' }, fromEditionId: left.editionId, condition: 'GOOD', priceXaf: 2000, quantity: 1, publish: true, photoUploadIds: [photo.id] }),
        ]);
        expect([corrected.status, joined.status], `round ${round}`).toEqual([200, 201]);
        const books = await prisma.listing.findMany({ where: { id: { in: [left.id, joined.body.id] } }, include: { book: true } });
        const languageOf = new Map(books.map((l) => [l.id, l.book.language]));
        expect([languageOf.get(left.id), languageOf.get(joined.body.id)], `round ${round}`).toEqual(['fr', 'en']);
        const all = await prisma.book.findMany({ where: { title: t }, select: { id: true } });
        await right([...all.map((book) => book.id), ...(fr ? [fr.id] : [])], `round ${round}`);
      }
    });

    it('a copy moved to a new book, a copy of that title created, a title corrected, a draft deleted and stock held, at once, twenty rounds: no 500, the summaries right (criterion 13)', { timeout: 180_000 }, async () => {
      const [a, b, c] = await Promise.all([shop('five-a'), shop('five-b'), shop('five-c')]);
      const admin = await account('five-admin', 'ADMIN');
      const holder = client();
      const statuses = new Set<number>();
      for (let round = 0; round < 20; round++) {
        const old = title('Old');
        const fresh = title('Fresh');
        const corrected = title('Corrected');
        // The copy moved (shop a), on a book shop b sells too; a draft of the same old title (shop c); an edition with an ISBN to correct.
        const moved = await (await publish(a, { title: old, author: 'Cal Newport' })).body;
        const stays = await (await publish(b, { title: old, author: 'Newport, Cal' })).body;
        const draft = await (
          await http().post('/v1/seller/listings').set('Cookie', c.cookie).send({ book: { title: old, author: 'Cal Newport' }, condition: 'GOOD', priceXaf: 900, publish: false }).expect(201)
        ).body;
        const isbn = newIsbn();
        const fixed = await (await publish(b, { title: corrected, author: 'Cal Newport', isbn })).body;
        // The report that opens the correction, written directly: the route allows a shop ten a day.
        await prisma.isbnFactsReport.create({ data: { isbn, storeId: b.store.id, reportedById: b.id, fields: ['title'] } });
        const movedPhoto = await upload(b.store.id);
        // Story 15-13: a copy on the old title's printing whose language is corrected at the same instant.
        const relanguaged = await (await publish(c, { title: old, author: 'Cal Newport', language: 'en' })).body;
        // Held on both books: the old title's and the corrected one's (a held copy could not be moved).
        const heldIds = [stays.id, fixed.id].sort();
        const before = [await bookOfListing(moved.id), await bookOfListing(stays.id), await bookOfListing(draft.id), await bookOfListing(fixed.id)];
        const results = await Promise.all([
          http().patch(`/v1/seller/listings/${moved.id}`).set('Cookie', a.cookie).send({ book: { title: fresh, author: 'Cal Newport' } }).then((r) => r.status),
          http()
            .post('/v1/seller/listings')
            .set('Cookie', b.cookie)
            .send({ book: { title: fresh, author: 'Newport, Cal' }, condition: 'GOOD', priceXaf: 2000, quantity: 1, publish: true, photoUploadIds: [movedPhoto.id] })
            .then((r) => r.status),
          // « Corriger »: the corrected title joins the old one's work, in a language none of its printings has.
          http().put(`/v1/admin/isbn-facts/${isbn}`).set('Cookie', admin.cookie).send({ title: old, author: 'Newport Cal', publisher: null, publishedYear: null, pages: null, language: 'de', reason: 'Lu sur la couverture' }).then((r) => r.status),
          http().delete(`/v1/seller/listings/${draft.id}`).set('Cookie', c.cookie).then((r) => r.status),
          new StockHolds(holder).reserve(ask([[heldIds[0]!, 1], [heldIds[1]!, 1]])).then((r) => (r.ok ? 201 : 409)),
          http().patch(`/v1/seller/listings/${relanguaged.id}`).set('Cookie', c.cookie).send({ book: { title: old, author: 'Cal Newport', language: 'fr' } }).then((r) => r.status),
        ]);
        for (const status of results) statuses.add(status);
        expect(results.filter((s) => s >= 500), `round ${round}: ${results.join(' ')}`).toEqual([]);
        expect((await prisma.listing.findUniqueOrThrow({ where: { id: relanguaged.id }, include: { book: true } })).book.language, `round ${round}`).toBe('fr');
        const after = await prisma.listing.findMany({ where: { id: { in: [moved.id, stays.id, fixed.id, relanguaged.id] } }, select: { bookId: true } });
        const left = await prisma.book.findMany({ where: { OR: [{ title: { in: [old, fresh, corrected] } }, { id: { in: before } }] }, select: { id: true } });
        await right([...new Set([...after.map((l) => l.bookId), ...left.map((bk) => bk.id)])], `round ${round}`);
      }
      // Every write went through (moved 200, created and held 201, corrected and deleted 204).
      expect([...statuses].sort()).toEqual([200, 201, 204]);
    });
  });

  describe('writes that cross, two titles of one book (story 15-12)', () => {
    const aliasFree = (bookId: string) => ({ sql: 'SELECT 1 FROM "BookTitleAlias" WHERE "bookId" = $1 FOR UPDATE NOWAIT', params: [bookId] });
    const source = (bookId: string, other: string, language = 'en') =>
      prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT public.binah_lock_works(ARRAY[${bookId}::uuid], NULL, NULL)`;
        return createAlias(tx, bookId, { title: other, language, source: 'OPEN_LIBRARY', sourceRef: '/books/OL1M' });
      });
    const letters = () => randomUUID().slice(0, 8).replace(/[0-9]/g, (d) => 'ghijklmnop'[Number(d)]!);
    /** A French and an English printing of one author of their own, a copy of each in two shops, paired by a source. */
    async function paired(a: { store: { id: string } }, b: { store: { id: string } }) {
      const author = `Oyono ${TOKEN} ${letters()}`;
      const fr = await printing({ title: `Vie ${TOKEN} ${letters()}`, author, language: 'fr' });
      const en = await printing({ title: `Boy ${TOKEN} ${letters()}`, author, language: 'en' });
      const [onFr, onEn] = [await copy(fr, a.store.id, { quantity: 5 }), await copy(en, b.store.id, { quantity: 5 })];
      await source(fr.id, en.title);
      return { author, fr, en, onFr, onEn };
    }
    const aliasOn = (bookId: string) => prisma.bookTitleAlias.findFirstOrThrow({ where: { bookId, removedAt: null }, select: { id: true } });

    it('the admin’s removal and a seller’s other title take the work’s key before any title or book row (the one lock order)', async () => {
      const [a, b, admin] = [await shop('order-fr'), await shop('order-en'), await account('order-admin', 'ADMIN')];
      for (const probe of ['book', 'alias'] as const) {
        const pair = await paired(a, b);
        const alias = await aliasOn(pair.fr.id);
        ip = nextIp();
        const removal = await whileWorkKeyHeld(pair.fr.id, () => http().delete(`/v1/admin/title-aliases/${alias.id}`).set('Cookie', admin.cookie).then((res) => res), probe === 'alias' ? aliasFree(pair.fr.id) : undefined);
        expect([removal.bookRowFree, removal.answer.status], `removal, ${probe}`).toEqual([true, 204]);
        await right([pair.fr.id, pair.en.id]);

        const typed = await paired(a, b);
        const photo = await upload(a.store.id);
        ip = nextIp();
        const edit = await whileWorkKeyHeld(typed.fr.id, () => http().patch(`/v1/seller/listings/${typed.onFr.id}`).set('Cookie', a.cookie).send({ otherTitle: { title: typed.en.title, language: 'en' }, photoUploadIds: [photo.id] }).then((res) => res), probe === 'alias' ? aliasFree(typed.fr.id) : undefined);
        expect([edit.bookRowFree, edit.answer.status], `edit, ${probe}`).toEqual([true, 200]);
      }
    });

    it('review P2-1: a sold-out copy withdrawn takes the work’s key before it holds its title, a link arriving meanwhile', async () => {
      const seller = await shop('sold-out');
      const title_ = `Épuisé ${TOKEN} ${letters()}`;
      const fr = await printing({ title: title_, author: `Oyono ${TOKEN} ${letters()}`, language: 'fr' });
      const listing = await copy(fr, seller.store.id);
      const other = `Sold Out ${TOKEN} ${letters()}`;
      await prisma.$transaction((tx) => setCopyOtherTitle(tx, fr.id, { listingId: listing.id, storeId: seller.store.id }, { title: other, language: 'en' }));
      await prisma.listing.update({ where: { id: listing.id }, data: { quantity: 0 } });
      ip = nextIp();
      const withdrawn = await whileWorkKeyHeld(fr.id, () => http().post(`/v1/seller/listings/${listing.id}/withdraw`).set('Cookie', seller.cookie).then((res) => res), aliasFree(fr.id));
      expect([withdrawn.bookRowFree, withdrawn.answer.status]).toEqual([true, 200]);
      expect(await prisma.bookTitleAlias.count({ where: { bookId: fr.id } })).toBe(0);
    });

    it('review 2 P2-3: publishing a sold-out draft takes the work’s key before it holds its shop’s vote', async () => {
      const seller = await shop('vote-key');
      const author = `Oyono ${TOKEN} ${letters()}`;
      const fr = await printing({ title: `Brouillon ${TOKEN} ${letters()}`, author, language: 'fr' });
      const draft = await copy(fr, seller.store.id, { quantity: 0 });
      const photo = await upload(seller.store.id);
      await prisma.listing.update({ where: { id: draft.id }, data: { status: 'DRAFT', publishedAt: null } });
      ip = nextIp();
      await http().patch(`/v1/seller/listings/${draft.id}`).set('Cookie', seller.cookie).send({ photoUploadIds: [photo.id], otherTitle: { title: `Draft ${TOKEN} ${letters()}`, language: 'en' } }).expect(200);
      const vote = { sql: 'SELECT 1 FROM "BookTitleAliasVoucher" WHERE "storeId" = $1 FOR UPDATE NOWAIT', params: [seller.store.id] };
      ip = nextIp();
      const published = await whileWorkKeyHeld(fr.id, () => http().post(`/v1/seller/listings/${draft.id}/publish`).set('Cookie', seller.cookie).then((res) => res), vote);
      expect([published.bookRowFree, published.answer.status]).toEqual([true, 200]);
      expect(await prisma.bookTitleAliasVoucher.count({ where: { storeId: seller.store.id, publishedAt: { not: null } } })).toBe(1);
    });

    it('criterion 8, twenty rounds: a link, two printings created by two shops, a title and an author corrected, a title removed and stock held on both, at once', { timeout: 300_000 }, async () => {
      const [a, b, admin] = [await shop('cross-fr'), await shop('cross-en'), await account('cross-admin', 'ADMIN')];
      const [one, two] = [client(), client()];
      for (let round = 0; round < 20; round++) {
        const pair = await paired(a, b);
        const { author } = pair;
        const arriving = { fr: `Route ${TOKEN} ${letters()}`, en: `Road ${TOKEN} ${letters()}` };
        const older = await printing({ title: `Ancien ${TOKEN} ${letters()}`, author, language: 'fr' });
        const retitled = await printing({ title: `Autre ${TOKEN} ${letters()}`, author, language: 'en' });
        const moved = await printing({ title: pair.en.title, author: `Beti ${TOKEN} ${letters()}`, language: 'en' });
        const alias = await aliasOn(pair.fr.id);
        /** A correction as the app writes it: the works' keys first. */
        const correct = (id: string, data: { title?: string; author?: string }, t: string, w: string) =>
          prisma.$transaction(async (tx) => {
            await tx.$executeRaw`SELECT public.binah_lock_works(ARRAY[${id}::uuid], ${t}::text, ${w}::text)`;
            await tx.book.update({ where: { id }, data });
          });
        ip = nextIp();
        const [linked, first, second, , , removed, held, other] = await Promise.all([
          source(older.id, arriving.en),
          publish(a, { title: arriving.fr, author, language: 'fr' }),
          publish(b, { title: arriving.en, author, language: 'en' }),
          correct(retitled.id, { title: arriving.en }, arriving.en, author),
          correct(moved.id, { author }, moved.title, author),
          http().delete(`/v1/admin/title-aliases/${alias.id}`).set('Cookie', admin.cookie),
          new StockHolds(one).reserve(ask([[pair.onFr.id, 1], [pair.onEn.id, 1]])),
          new StockHolds(two).reserve(ask([[pair.onEn.id, 1], [pair.onFr.id, 1]])),
        ]);
        const label = `round ${round}`;
        expect([linked.outcome, first.status, second.status, removed.status, held.ok, other.ok], label).toEqual(['created', 201, 201, 204, true, true]);
        const ids = [pair.fr.id, pair.en.id, older.id, retitled.id, moved.id, await bookOfListing(first.body.id), await bookOfListing(second.body.id)];
        const [x, y] = await worksOf(pair.fr.id, pair.en.id);
        expect(x, label).not.toBe(y);
        await right(ids, label);
      }
    });

    const slugOf = async (id: string) => (await prisma.book.findUniqueOrThrow({ where: { id }, select: { slug: true } })).slug;
    /** « Réunir avec un autre titre », as the admin's page posts it. */
    const join = (admin: { cookie: string }, slug: string, otherSlug: string) => {
      ip = nextIp();
      return http().post('/v1/admin/title-links').set('Cookie', admin.cookie).send({ slug, otherSlug }).then((res) => res);
    };
    const remove = (admin: { cookie: string }, aliasId: string) => {
      ip = nextIp();
      return http().delete(`/v1/admin/title-aliases/${aliasId}`).set('Cookie', admin.cookie).then((res) => res);
    };

    it('story 15-16: the owner’s join takes the author’s key before any title or book row (the one lock order)', async () => {
      const [a, b, admin] = [await shop('join-order-fr'), await shop('join-order-en'), await account('join-order-admin', 'ADMIN')];
      for (const probe of ['book', 'alias'] as const) {
        const pair = await paired(a, b);
        // A removed title between the two: the join reads and lifts it.
        expect((await remove(admin, (await aliasOn(pair.fr.id)).id)).status).toBe(204);
        const [slug, otherSlug] = [await slugOf(pair.fr.id), await slugOf(pair.en.id)];
        const joined = await whileWorkKeyHeld(pair.fr.id, () => join(admin, slug, otherSlug), probe === 'alias' ? aliasFree(pair.fr.id) : undefined);
        expect([joined.bookRowFree, joined.answer.status], probe).toEqual([true, 204]);
        const [x, y] = await worksOf(pair.fr.id, pair.en.id);
        expect(x, probe).toBe(y);
        await right([pair.fr.id, pair.en.id], probe);
      }
    });

    it('story 15-16: the join takes the key of a third book’s corrected author before it takes the owner’s earlier link away', async () => {
      const [a, b, admin] = [await shop('join-third-fr'), await shop('join-third-en'), await account('join-third-admin', 'ADMIN')];
      const pair = await paired(a, b);
      const third = await printing({ title: `Third ${TOKEN} ${letters()}`, author: pair.author, language: 'en' });
      // The owner joins the French title to a third one, whose author is then corrected: that pair ends.
      expect((await remove(admin, (await aliasOn(pair.fr.id)).id)).status).toBe(204);
      expect((await join(admin, await slugOf(pair.fr.id), await slugOf(third.id))).status).toBe(204);
      await prisma.book.update({ where: { id: third.id }, data: { author: `Beti ${TOKEN} ${letters()}` } });
      const [slug, otherSlug] = [await slugOf(pair.fr.id), await slugOf(pair.en.id)];

      // Waiting for that author's key, the join has written no title yet.
      const joined = await whileWorkKeyHeld(third.id, () => join(admin, slug, otherSlug), aliasFree(third.id));

      expect([joined.bookRowFree, joined.answer.status]).toEqual([true, 204]);
      expect(await prisma.bookTitleAlias.count({ where: { bookId: third.id, source: 'OWNER' } })).toBe(0);
      await right([pair.fr.id, pair.en.id, third.id]);
    });

    it('story 15-16: a join that loses a deadlock runs again: 204, one journal line', async () => {
      const [a, b, admin] = [await shop('join-lost-fr'), await shop('join-lost-en'), await account('join-lost-admin', 'ADMIN')];
      const pair = await paired(a, b);
      const alias = await aliasOn(pair.fr.id);
      const [slug, otherSlug] = [await slugOf(pair.fr.id), await slugOf(pair.en.id)];
      const answer = await deadlockedOnRow(pair.fr.id, { sql: 'SELECT 1 FROM "BookTitleAlias" WHERE "id" = $1 FOR UPDATE', params: [alias.id] }, () => join(admin, slug, otherSlug));
      expect(answer.status).toBe(204);
      expect(await prisma.auditEntry.count({ where: { actorId: admin.id, action: 'TITLE_ALIAS_ADDED' } })).toBe(1);
      await right([pair.fr.id, pair.en.id]);
    });

    it('story 15-16 (criterion 6), twenty rounds: two titles joined by the owner and the title removed, a printing created by a shop, an author corrected and stock held on both, at once', { timeout: 300_000 }, async () => {
      const [a, b, admin] = [await shop('join-cross-fr'), await shop('join-cross-en'), await account('join-cross-admin', 'ADMIN')];
      const [one, two] = [client(), client()];
      for (let round = 0; round < 20; round++) {
        const pair = await paired(a, b);
        const { author } = pair;
        const moved = await printing({ title: pair.en.title, author: `Beti ${TOKEN} ${letters()}`, language: 'en' });
        const alias = await aliasOn(pair.fr.id);
        const slugs = [await slugOf(pair.fr.id), await slugOf(pair.en.id)];
        // From either page, in turn.
        if (round % 2) slugs.reverse();
        const [joined, removed, created, , held, other] = await Promise.all([
          join(admin, slugs[0]!, slugs[1]!),
          remove(admin, alias.id),
          publish(b, { title: `Road ${TOKEN} ${letters()}`, author, language: 'en' }),
          prisma.$transaction(async (tx) => {
            await tx.$executeRaw`SELECT public.binah_lock_works(ARRAY[${moved.id}::uuid], ${moved.title}::text, ${author}::text)`;
            await tx.book.update({ where: { id: moved.id }, data: { author } });
          }),
          new StockHolds(one).reserve(ask([[pair.onFr.id, 1], [pair.onEn.id, 1]])),
          new StockHolds(two).reserve(ask([[pair.onEn.id, 1], [pair.onFr.id, 1]])),
        ]);
        const label = `round ${round}`;
        expect([joined.status, removed.status, created.status, held.ok, other.ok], label).toEqual([204, 204, 201, true, true]);
        await right([pair.fr.id, pair.en.id, moved.id, await bookOfListing(created.body.id)], label);
      }
    });
  });
});
