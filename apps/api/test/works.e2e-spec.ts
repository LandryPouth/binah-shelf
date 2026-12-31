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
import { StockHolds, type ReserveRequest } from '../src/inventory/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { TERMS_VERSION } from '../src/identity/public/index.js';
import { changedWhileKeyHeld, namedThenUnnamed, whileWorkKeyHeld } from './fixtures/forced-deadlock.js';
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
});
