import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { MailSender } from '../src/common/mail/mail-sender.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { TERMS_VERSION } from '../src/identity/public/index.js';
import { StockHolds, type ReserveRequest } from '../src/inventory/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { prismaRun, recomputedWorks, storedWorks } from './fixtures/stock-summary.js';
import { FakeMailSender } from './identity/account-email-helpers.js';

/**
 * Story 15-12, criterion 13, the writes: timings, so this file runs alone (the `test` script runs it
 * after the others, as search.e2e-spec.ts and its p95). Beside a second group of files its 200 ms
 * went over with no change of the code.
 */
const PREFIX = 'e2e-works-speed-';
const PASS = 'lecture8';
const PROOF = process.env.EDGE_PROXY_SECRET!;
/** A word no other book holds, per run. */
const TOKEN = `zs${randomUUID().replace(/[^a-f]/g, '').slice(0, 6)}`;

let ipCount = 0;
const nextIp = () => `10.62.${Math.floor(++ipCount / 250)}.${ipCount % 250}`;

function cookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown;
  const all = Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  return all.map((c) => c.split(';')[0]).join('; ');
}

describe('the writes of one author’s 500 printings (story 15-12, criterion 13)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ip = nextIp();
  const owners: string[] = [];
  const clients: PrismaClient[] = [];
  const http = () => {
    const agent = request(app.getHttpServer());
    const at = <T extends request.Test>(test: T) => test.set('x-binah-client-ip', ip).set('x-binah-edge', PROOF);
    return { post: (url: string) => at(agent.post(url)) };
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

  afterAll(async () => {
    await Promise.all(clients.map((made) => made.$disconnect()));
    const storeIds = (await prisma.store.findMany({ where: { slug: { startsWith: PREFIX } }, select: { id: true } })).map((s) => s.id);
    const bookIds = (await prisma.book.findMany({ where: { OR: [{ slug: { startsWith: PREFIX } }, { title: { contains: TOKEN } }] }, select: { id: true } })).map((b) => b.id);
    await prisma.listing.deleteMany({ where: { OR: [{ storeId: { in: storeIds } }, { bookId: { in: bookIds } }] } });
    await prisma.photoUpload.deleteMany({ where: { storeId: { in: storeIds } } });
    await prisma.bookEdition.deleteMany({ where: { bookId: { in: bookIds } } });
    await prisma.book.deleteMany({ where: { id: { in: bookIds } } });
    await prisma.auditEntry.deleteMany({ where: { OR: [{ actorId: { in: owners } }, { subjectId: { in: storeIds } }] } });
    await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
    await prisma.session.deleteMany({ where: { userId: { in: owners } } });
    await prisma.user.deleteMany({ where: { id: { in: owners } } });
    await app.close();
  });

  async function shop(label: string) {
    const email = `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
    ip = nextIp();
    const res = await http().post('/v1/auth/register').send({ name: label, email, password: PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
    const user = await prisma.user.update({ where: { email }, data: { role: 'SELLER', emailVerifiedAt: new Date() }, select: { id: true } });
    owners.push(user.id);
    const store = await prisma.store.create({
      data: { slug: `${PREFIX}${label}-${randomUUID().slice(0, 8)}`, name: `Boutique ${label}`, district: 'Bastos', city: 'YAOUNDE', ownerId: user.id, status: 'APPROVED', reviewedAt: new Date(), reviewedById: user.id },
    });
    return { cookie: cookieHeader(res), store };
  }

  const copy = (book: { id: string; editionId: string }, storeId: string, data: { quantity: number }) =>
    prisma.listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId, condition: 'GOOD', priceXaf: 2500, ...data } });
  const upload = (storeId: string) =>
    prisma.photoUpload.create({
      data: { storeId, publicId: `${process.env.CLOUDINARY_FOLDER}/listings/${randomUUID()}`, status: 'READY', bytes: 1000, format: 'jpg', width: 1500, height: 2000, version: 1796411361n, readyAt: new Date() },
    });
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
  const letters = () => randomUUID().slice(0, 8).replace(/[0-9]/g, (d) => 'ghijklmnop'[Number(d)]!);
  const run = () => prismaRun(prisma as unknown as Parameters<typeof prismaRun>[0]);
  /** The groups and the per-work summaries of the books `ids` equal their recomputation. */
  const right = async (ids: string[]) => expect(await storedWorks(run(), ids)).toEqual(await recomputedWorks(run(), ids));
  /** `workId` of each of `ids`, in order. */
  async function worksOf(...ids: string[]): Promise<string[]> {
    const rows = await prisma.$queryRawUnsafe<Array<{ id: string; workId: string }>>(`SELECT "id", "workId" FROM "Book" WHERE "id" = ANY($1::uuid[])`, ids);
    const byId = new Map(rows.map((r) => [r.id, r.workId]));
    return ids.map((id) => byId.get(id)!);
  }

  it('criterion 13: under one author’s 500 printings a new title is published in under 200 ms (median of twenty), and ten holds at once succeed within 1 s', { timeout: 180_000 }, async () => {
    const seller = await shop('collection');
    const author = `Collection ${TOKEN} ${letters()}`;
    const books = Array.from({ length: 500 }, (_, i) => ({
      id: randomUUID(),
      slug: `${PREFIX}${randomUUID()}`,
      // Digit-free, so that the twenty linked ones pair.
      title: `Manuel ${TOKEN} ${letters()} ${i}`.replace(/[0-9]/g, (d) => 'ghijklmnop'[Number(d)]!),
      author,
      language: i % 2 ? 'en' : 'fr',
      rayon: 'ROMANS' as const,
    }));
    await prisma.book.createMany({ data: books });
    await prisma.bookEdition.createMany({ data: books.map((book) => ({ bookId: book.id })) });
    await prisma.bookTitleAlias.createMany({
      data: Array.from({ length: 20 }, (_, i) => ({ bookId: books[2 * i]!.id, title: books[2 * i + 1]!.title, language: 'en', source: 'OPEN_LIBRARY' as const, sourceRef: '/books/OL1M' })),
    });
    const [first, second] = await worksOf(books[0]!.id, books[1]!.id);
    expect(second).toBe(first);
    const editions = await prisma.bookEdition.findMany({ where: { bookId: { in: books.slice(100, 110).map((b) => b.id) } }, select: { id: true, bookId: true } });
    const copies: Array<Awaited<ReturnType<typeof copy>>> = [];
    for (const edition of editions) copies.push(await copy({ id: edition.bookId, editionId: edition.id }, seller.store.id, { quantity: 5 }));
    await prisma.$executeRawUnsafe('ANALYZE "Book"');

    const times: number[] = [];
    for (let i = 0; i < 20; i++) {
      const photo = await upload(seller.store.id);
      ip = nextIp();
      const started = performance.now();
      const res = await http()
        .post('/v1/seller/listings')
        .set('Cookie', seller.cookie)
        .send({ book: { title: `Nouveau ${TOKEN} ${letters()}`, author, language: 'fr' }, condition: 'GOOD', priceXaf: 2500, quantity: 1, publish: true, photoUploadIds: [photo.id] });
      times.push(performance.now() - started);
      expect(res.status).toBe(201);
    }
    const holders = copies.map(() => new StockHolds(client()));
    const started = performance.now();
    const held = await Promise.all(holders.map((holds, i) => holds.reserve(ask([[copies[i]!.id, 1]]))));
    const holding = performance.now() - started;
    const median = [...times].sort((x, y) => x - y)[10]!;
    process.stdout.write(`criterion 13: publish median ${median.toFixed(0)} ms (max ${Math.max(...times).toFixed(0)}), ten holds ${holding.toFixed(0)} ms\n`);
    expect(held.map((h) => h.ok)).toEqual(Array(10).fill(true));
    expect(median).toBeLessThan(200);
    expect(holding).toBeLessThan(1000);
    await right([books[0]!.id, books[100]!.id]);
  });
});
