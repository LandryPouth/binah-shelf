import { createHash, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { AssetStore, ImageHostUnavailable, type AssetReport } from '../src/common/images/cloudinary-client.js';
import { signParams } from '../src/common/images/cloudinary-signer.js';
import { IMAGES_CONFIG } from '../src/common/images/image-host.js';
import type { Role as UserRole, StoreStatus } from '../src/generated/prisma/enums.js';
import { PHOTO_CLEANUP_JOB, PhotoCleanup } from '../src/listings/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { RequestModeration, RequestSweeps } from '../src/requests/public/index.js';
import { createWork } from './fixtures/works.js';
import { TERMS_VERSION } from '../src/identity/public/index.js';

/** Everything this file creates starts with this prefix and is deleted by it. */
const PREFIX = 'e2e-photos-';
const READER_PASS = 'lecture8';
const PROOF = process.env.EDGE_PROXY_SECRET!;
/** The test-only values of vitest.config.e2e.ts (never a real account's). */
const SECRET = process.env.CLOUDINARY_API_SECRET!;
const CLOUD = process.env.CLOUDINARY_CLOUD_NAME!;
const FOLDER = `${process.env.CLOUDINARY_FOLDER!}/listings`;
const MB = 1024 * 1024;

let ipCount = 0;
const nextIp = () => `10.43.${Math.floor(++ipCount / 250)}.${ipCount % 250}`;

function cookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown;
  const all = Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  return all.map((c) => c.split(';')[0]).join('; ');
}

/**
 * Cloudinary, played in memory (criterion 9: no request leaves for it): what a browser's upload
 * stored (`put`), what the Admin API reports, what was destroyed. `failing` plays it down.
 */
class FakeCloudinary extends AssetStore {
  assets = new Map<string, AssetReport>();
  destroyed: string[] = [];
  reads: string[] = [];
  failing = false;
  /** Assets whose destroy always fails (a permanently failing row for the cleanup). */
  failFor = new Set<string>();
  /** Runs inside `read`, before it answers: plays what happens meanwhile (another request). */
  onRead: (() => Promise<void>) | null = null;

  /** The browser's upload: the asset stored, and Cloudinary's signed answer. */
  put(publicId: string, report: Partial<AssetReport> = {}) {
    const version = report.version ?? 1796411361;
    this.assets.set(publicId, { publicId, version, format: 'jpg', bytes: 812_000, width: 1500, height: 2000, assetFolder: FOLDER, ...report });
    return { version, signature: createHash('sha1').update(`public_id=${publicId}&version=${version}${SECRET}`).digest('hex') };
  }

  async read(publicId: string): Promise<AssetReport | null> {
    this.reads.push(publicId);
    if (this.failing) throw new ImageHostUnavailable(500);
    const report = this.assets.get(publicId) ?? null;
    if (this.onRead) await this.onRead();
    return report;
  }

  destroy(publicId: string): Promise<void> {
    if (this.failing || this.failFor.has(publicId)) return Promise.reject(new ImageHostUnavailable(500));
    this.destroyed.push(publicId);
    this.assets.delete(publicId);
    return Promise.resolve();
  }
}

/** The delivery URL the API builds for an upload (cloudinary-signer.ts). */
const urlOf = (publicId: string, version = 1796411361) =>
  `https://res.cloudinary.com/${CLOUD}/image/upload/c_limit,h_1600,w_1600/e_improve/f_auto,q_auto/v${version}/${publicId}`;

describe('a copy’s photos: /v1/seller/photo-uploads (story 04-03)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const cloudinary = new FakeCloudinary();
  let ip = nextIp();
  const http = (target: INestApplication = app) => {
    const agent = request(target.getHttpServer());
    const at = <T extends request.Test>(test: T) => test.set('x-binah-client-ip', ip).set('x-binah-edge', PROOF);
    return {
      get: (url: string) => at(agent.get(url)),
      post: (url: string) => at(agent.post(url)),
      patch: (url: string) => at(agent.patch(url)),
      delete: (url: string) => at(agent.delete(url)),
    };
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(AssetStore).useValue(cloudinary).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
  });

  beforeEach(() => {
    ip = nextIp();
    cloudinary.failing = false;
    cloudinary.failFor.clear();
    cloudinary.onRead = null;
  });

  afterAll(async () => {
    const stores = await prisma.store.findMany({ where: { slug: { startsWith: PREFIX } }, select: { id: true } });
    const storeIds = stores.map((s) => s.id);
    const books = await prisma.book.findMany({ where: { slug: { startsWith: PREFIX } }, select: { id: true } });
    const bookIds = books.map((b) => b.id);
    await prisma.listing.deleteMany({ where: { OR: [{ storeId: { in: storeIds } }, { bookId: { in: bookIds } }] } });
    await prisma.photoUpload.deleteMany({ where: { storeId: { in: storeIds } } });
    await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
    await prisma.book.deleteMany({ where: { id: { in: bookIds } } });
    const users = await prisma.user.findMany({ where: { email: { startsWith: PREFIX, endsWith: '@example.com' } }, select: { id: true } });
    const userIds = users.map((u) => u.id);
    // A reader's request covers (story 11-04): their requests first (they hold the uploads), then the uploads.
    await prisma.bookRequest.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.photoUpload.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  async function account(label: string, role: UserRole = 'READER') {
    const email = `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
    const res = await http().post('/v1/auth/register').send({ name: label, email, password: READER_PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
    const user = await prisma.user.update({ where: { email }, data: { role }, select: { id: true } });
    return { id: user.id, cookie: cookieHeader(res) };
  }

  async function seller(label: string, status: StoreStatus = 'APPROVED') {
    const who = await account(label, 'SELLER');
    const slug = `${PREFIX}${label}-${randomUUID().slice(0, 8)}`;
    const store = await prisma.store.create({
      data: {
        slug,
        name: `Boutique ${label}`,
        district: 'Bastos',
        ownerId: who.id,
        status,
        ...(status === 'APPROVED' && { reviewedAt: new Date(), reviewedById: who.id }),
        ...(status === 'PENDING' && { submittedAt: new Date() }),
      },
    });
    return { ...who, store };
  }

  async function work(label: string, title: string) {
    return createWork(prisma, { slug: `${PREFIX}${label}-${randomUUID().slice(0, 8)}`, title, author: 'Auteur Témoin' });
  }

  type Seller = Awaited<ReturnType<typeof seller>>;

  /** A ticket, the file « sent » to Cloudinary with `report`, and Cloudinary's signed answer. */
  async function sent(me: Seller, report: Partial<AssetReport> = {}) {
    const ticket = (await http().post('/v1/seller/photo-uploads').set('Cookie', me.cookie).expect(201)).body;
    const publicId = `${ticket.assetFolder}/${ticket.publicId}`;
    return { ticket, publicId, answer: cloudinary.put(publicId, report) };
  }

  /** A ready photo of `me`'s shop. */
  async function ready(me: Seller, report: Partial<AssetReport> = {}) {
    const { ticket, publicId, answer } = await sent(me, report);
    const res = await http().post(`/v1/seller/photo-uploads/${ticket.id}/confirm`).set('Cookie', me.cookie).send(answer).expect(200);
    return { id: ticket.id as string, publicId, url: res.body.url as string };
  }

  /** `count` uploads of `me`'s shop already on listings (six a listing), created at `createdAt`. */
  async function attachedUploads(me: Seller, count: number, createdAt = new Date()) {
    const book = await work('attachees', 'Zephyrine Attachees');
    for (let start = 0; start < count; start += 6) {
      const listing = await prisma.listing.create({
        data: { bookId: book.id, editionId: book.editionId, storeId: me.store.id, priceXaf: 2500, condition: 'GOOD', quantity: 1 },
      });
      for (let position = 0; position < Math.min(6, count - start); position += 1) {
        const publicId = `${FOLDER}/${randomUUID()}`;
        const upload = await prisma.photoUpload.create({ data: { storeId: me.store.id, publicId, createdAt } });
        await prisma.listingPhoto.create({ data: { listingId: listing.id, uploadId: upload.id, position, url: urlOf(publicId) } });
      }
    }
  }

  /** A copy of `book`'s edition as « Le livre » sends it once tapped (story 04-07). */
  const copy = (book: { title: string; author: string; editionId: string }, extra: Record<string, unknown> = {}) => ({
    book: { title: book.title, author: book.author },
    fromEditionId: book.editionId,
    condition: 'GOOD',
    priceXaf: 2500,
    publish: true,
    ...extra,
  });

  it('upload parameters are signed and carry no secret', async () => {
    const me = await seller('ticket');
    const res = await http().post('/v1/seller/photo-uploads').set('Cookie', me.cookie).expect(201);
    const t = res.body;
    expect(t).toEqual({
      id: expect.any(String),
      uploadUrl: `https://api.cloudinary.com/v1_1/${CLOUD}/image/upload`,
      cloudName: CLOUD,
      apiKey: process.env.CLOUDINARY_API_KEY,
      timestamp: expect.any(Number),
      uploadPreset: process.env.CLOUDINARY_LISTING_PRESET,
      assetFolder: FOLDER,
      publicId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      signature: signParams({ asset_folder: FOLDER, public_id: t.publicId, timestamp: t.timestamp, upload_preset: process.env.CLOUDINARY_LISTING_PRESET! }, SECRET),
    });
    expect(Math.abs(t.timestamp - Date.now() / 1000)).toBeLessThan(60);
    expect(JSON.stringify(res.body)).not.toContain(SECRET);
    // A pending row of the caller's shop, under the folder the API chose.
    const row = await prisma.photoUpload.findUniqueOrThrow({ where: { id: t.id } });
    expect(row).toMatchObject({ storeId: me.store.id, publicId: `${FOLDER}/${t.publicId}`, status: 'PENDING', bytes: null });
    // The browser chooses nothing: no body is read, an unknown field is refused.
    await http().post('/v1/seller/photo-uploads').set('Cookie', me.cookie).send({ publicId: 'mine' }).expect(201);
    expect(await prisma.photoUpload.count({ where: { storeId: me.store.id, publicId: { contains: 'mine' } } })).toBe(0);

    // Only a seller of an approved shop.
    for (const who of [await seller('ticket-attente', 'PENDING'), await account('ticket-sans', 'SELLER')])
      expect((await http().post('/v1/seller/photo-uploads').set('Cookie', who.cookie).expect(403)).body.error.code).toBe('SHOP_NOT_APPROVED');
    expect((await http().post('/v1/seller/photo-uploads').set('Cookie', (await account('ticket-lecteur')).cookie).expect(403)).body.error.code).toBe('FORBIDDEN');
    await http().post('/v1/seller/photo-uploads').expect(401);
    expect((await http().get('/v1/seller/photo-uploads/availability').set('Cookie', me.cookie).expect(200)).body).toEqual({
      available: true,
      maxBytes: 10 * MB,
      formats: ['jpg', 'jpeg', 'png', 'webp', 'heic'],
    });
  });

  it('at most 60 uploads an hour per shop, removed ones included', async () => {
    const me = await seller('limite');
    await attachedUploads(me, 58);
    // A removed upload still counts: its ticket can still be used for an hour.
    const removed = await sent(me);
    await http().delete(`/v1/seller/photo-uploads/${removed.ticket.id}`).set('Cookie', me.cookie).expect(204);
    await http().post('/v1/seller/photo-uploads').set('Cookie', me.cookie).expect(201);
    expect((await http().post('/v1/seller/photo-uploads').set('Cookie', me.cookie).expect(429)).body.error.code).toBe('TOO_MANY_UPLOADS');
    // An hour later, room again.
    await prisma.photoUpload.updateMany({ where: { storeId: me.store.id }, data: { createdAt: new Date(Date.now() - 61 * 60_000) } });
    await http().post('/v1/seller/photo-uploads').set('Cookie', me.cookie).expect(201);
  });

  it('at most 150 uploads a day per shop', async () => {
    const me = await seller('jour');
    await attachedUploads(me, 149, new Date(Date.now() - 2 * 3600_000));
    await http().post('/v1/seller/photo-uploads').set('Cookie', me.cookie).expect(201);
    const res = await http().post('/v1/seller/photo-uploads').set('Cookie', me.cookie).expect(429);
    expect(res.body.error).toMatchObject({ code: 'TOO_MANY_UPLOADS', message: expect.stringContaining('aujourd’hui') });
    // A day later, room again.
    await prisma.photoUpload.updateMany({ where: { storeId: me.store.id }, data: { createdAt: new Date(Date.now() - 25 * 3600_000) } });
    await http().post('/v1/seller/photo-uploads').set('Cookie', me.cookie).expect(201);
  });

  it('at most 30 uploads on no listing per shop, until the cleanup', async () => {
    const me = await seller('en-attente');
    const twoHours = new Date(Date.now() - 2 * 3600_000);
    const statuses = ['PENDING', 'DISCARDED', 'READY'] as const;
    await prisma.photoUpload.createMany({
      data: Array.from({ length: 29 }, (_, i) => {
        const status = statuses[i % 3]!;
        return {
          storeId: me.store.id,
          publicId: `${FOLDER}/${randomUUID()}`,
          createdAt: twoHours,
          status,
          ...(status === 'DISCARDED' && { discardedAt: twoHours }),
          ...(status === 'READY' && { bytes: 1, format: 'jpg', width: 1, height: 1, version: 1n, readyAt: twoHours }),
        };
      }),
    });
    // Attached ones do not count.
    await attachedUploads(me, 6);
    await http().post('/v1/seller/photo-uploads').set('Cookie', me.cookie).expect(201);
    const res = await http().post('/v1/seller/photo-uploads').set('Cookie', me.cookie).expect(429);
    expect(res.body.error).toMatchObject({ code: 'TOO_MANY_UPLOADS', message: expect.stringContaining('sans être publiées') });
    // Once the daily cleanup took them, room again.
    await prisma.photoUpload.updateMany({ where: { storeId: me.store.id, listingPhoto: null }, data: { createdAt: new Date(Date.now() - 25 * 3600_000) } });
    await app.get(PhotoCleanup).purge();
    await http().post('/v1/seller/photo-uploads').set('Cookie', me.cookie).expect(201);
  });

  it('confirm refuses an unverified upload', async () => {
    const me = await seller('forge');
    const { ticket, publicId, answer } = await sent(me);
    const reads = cloudinary.reads.length;
    for (const forged of [
      { ...answer, signature: createHash('sha1').update(`public_id=${publicId}&version=${answer.version}wrong-secret`).digest('hex') },
      { ...answer, version: answer.version + 1 },
      { ...answer, signature: createHash('sha1').update(`public_id=${FOLDER}/other&version=${answer.version}${SECRET}`).digest('hex') },
    ]) {
      const res = await http().post(`/v1/seller/photo-uploads/${ticket.id}/confirm`).set('Cookie', me.cookie).send(forged).expect(400);
      expect(res.body.error.code).toBe('UPLOAD_NOT_VERIFIED');
    }
    // Nothing trusted before the signature: Cloudinary not even asked, the row still pending.
    expect(cloudinary.reads.length).toBe(reads);
    expect((await prisma.photoUpload.findUniqueOrThrow({ where: { id: ticket.id } })).status).toBe('PENDING');
    // Malformed answers are refused by the validation.
    for (const bad of [{ version: answer.version }, { ...answer, signature: 'x' }, { ...answer, version: -1 }, { ...answer, bytes: 10 }])
      expect((await http().post(`/v1/seller/photo-uploads/${ticket.id}/confirm`).set('Cookie', me.cookie).send(bad).expect(400)).body.error.code).toBe(
        'VALIDATION_FAILED',
      );
    // Another seller's upload, or an unknown one: « introuvable ».
    const other = await seller('forge-autre');
    expect((await http().post(`/v1/seller/photo-uploads/${ticket.id}/confirm`).set('Cookie', other.cookie).send(answer).expect(404)).body.error.code).toBe(
      'UPLOAD_NOT_FOUND',
    );
    await http().post(`/v1/seller/photo-uploads/${randomUUID()}/confirm`).set('Cookie', me.cookie).send(answer).expect(404);
    await http().post('/v1/seller/photo-uploads/not-a-uuid/confirm').set('Cookie', me.cookie).send(answer).expect(404);
    // The genuine answer: ready, with Cloudinary's report (not the client's).
    const ok = await http().post(`/v1/seller/photo-uploads/${ticket.id}/confirm`).set('Cookie', me.cookie).send(answer).expect(200);
    expect(ok.body).toEqual({ id: ticket.id, url: urlOf(publicId), width: 1500, height: 2000 });
    expect(await prisma.photoUpload.findUniqueOrThrow({ where: { id: ticket.id } })).toMatchObject({
      status: 'READY',
      bytes: 812_000,
      format: 'jpg',
      version: BigInt(answer.version),
      readyAt: expect.any(Date),
    });
    // Confirmed again: the same answer, nothing changed.
    expect((await http().post(`/v1/seller/photo-uploads/${ticket.id}/confirm`).set('Cookie', me.cookie).send(answer).expect(200)).body).toEqual(ok.body);
    // Cloudinary down: 503, still pending, nothing destroyed.
    const down = await sent(me);
    cloudinary.failing = true;
    expect((await http().post(`/v1/seller/photo-uploads/${down.ticket.id}/confirm`).set('Cookie', me.cookie).send(down.answer).expect(503)).body.error.code).toBe(
      'IMAGES_UNAVAILABLE',
    );
    expect((await prisma.photoUpload.findUniqueOrThrow({ where: { id: down.ticket.id } })).status).toBe('PENDING');
  });

  it('oversize, wrong format or folder is destroyed', async () => {
    const me = await seller('refus');
    const cases: Array<[string, Partial<AssetReport>, string]> = [
      ['10.5 MB', { bytes: Math.round(10.5 * MB) }, 'PHOTO_TOO_LARGE'],
      ['a GIF', { format: 'gif' }, 'PHOTO_FORMAT_REFUSED'],
      ['a PDF', { format: 'pdf' }, 'PHOTO_FORMAT_REFUSED'],
      ['outside the folder', { assetFolder: 'elsewhere' }, 'UPLOAD_NOT_VERIFIED'],
      // The preset limits each side to 2000 px: bigger did not go through it.
      ['2400 px wide', { width: 2400 }, 'UPLOAD_NOT_VERIFIED'],
      ['2001 px high', { height: 2001 }, 'UPLOAD_NOT_VERIFIED'],
    ];
    for (const [label, report, code] of cases) {
      const { ticket, publicId, answer } = await sent(me, report);
      const res = await http().post(`/v1/seller/photo-uploads/${ticket.id}/confirm`).set('Cookie', me.cookie).send(answer);
      expect(res.status, label).toBe(400);
      expect(res.body.error.code, label).toBe(code);
      expect(cloudinary.destroyed, label).toContain(publicId);
      // The row stays, removed, until the cleanup (the ticket may still be used for an hour).
      expect(await prisma.photoUpload.findUniqueOrThrow({ where: { id: ticket.id } }), label).toMatchObject({
        status: 'DISCARDED',
        discardedAt: expect.any(Date),
      });
      // Confirmed again: « introuvable », nothing read.
      const reads = cloudinary.reads.length;
      expect((await http().post(`/v1/seller/photo-uploads/${ticket.id}/confirm`).set('Cookie', me.cookie).send(answer).expect(404)).body.error.code, label).toBe(
        'UPLOAD_NOT_FOUND',
      );
      expect(cloudinary.reads.length, label).toBe(reads);
    }
    // Cloudinary down while destroying: refused all the same, the row removed for the cleanup.
    const { ticket, answer } = await sent(me, { format: 'gif' });
    const stored = cloudinary.assets.get(`${FOLDER}/${ticket.publicId}`)!;
    cloudinary.read = () => Promise.resolve(stored);
    try {
      cloudinary.failing = true;
      expect((await http().post(`/v1/seller/photo-uploads/${ticket.id}/confirm`).set('Cookie', me.cookie).send(answer).expect(400)).body.error.code).toBe(
        'PHOTO_FORMAT_REFUSED',
      );
    } finally {
      cloudinary.failing = false;
      delete (cloudinary as Partial<FakeCloudinary>).read;
    }
    expect((await prisma.photoUpload.findUniqueOrThrow({ where: { id: ticket.id } })).status).toBe('DISCARDED');
    // 10 MB exactly, 2000 px a side, HEIC and WebP pass.
    for (const report of [{ bytes: 10 * MB }, { width: 2000, height: 2000 }, { format: 'heic' }, { format: 'webp' }, { format: 'PNG' }]) await ready(me, report);
  });

  it('two confirms of one upload at once answer the same', async () => {
    const me = await seller('double');
    const { ticket, publicId, answer } = await sent(me);
    // While this confirm reads Cloudinary, the other one marks the upload ready.
    cloudinary.onRead = async () => {
      cloudinary.onRead = null;
      await http().post(`/v1/seller/photo-uploads/${ticket.id}/confirm`).set('Cookie', me.cookie).send(answer).expect(200);
    };
    const res = await http().post(`/v1/seller/photo-uploads/${ticket.id}/confirm`).set('Cookie', me.cookie).send(answer).expect(200);
    expect(res.body).toEqual({ id: ticket.id, url: urlOf(publicId), width: 1500, height: 2000 });
    // Removed meanwhile instead: « introuvable ».
    const gone = await sent(me);
    cloudinary.onRead = async () => {
      cloudinary.onRead = null;
      await http().delete(`/v1/seller/photo-uploads/${gone.ticket.id}`).set('Cookie', me.cookie).expect(204);
    };
    await http().post(`/v1/seller/photo-uploads/${gone.ticket.id}/confirm`).set('Cookie', me.cookie).send(gone.answer).expect(404);
    expect((await prisma.photoUpload.findUniqueOrThrow({ where: { id: gone.ticket.id } })).status).toBe('DISCARDED');
  });

  it('every published copy needs a photo, « Neuf » too (story 04-07)', async () => {
    const me = await seller('requise');
    const book = await work('requise', 'Zephyrine Photo Requise');
    for (const condition of ['NEW', 'LIKE_NEW', 'GOOD', 'ACCEPTABLE']) {
      const res = await http()
        .post('/v1/seller/listings')
        .set('Cookie', me.cookie)
        .send(copy(book, { condition, description: 'Coin corné' }))
        .expect(400);
      expect(res.body.error.code, condition).toBe('PHOTO_REQUIRED');
    }
    expect(await prisma.listing.count({ where: { storeId: me.store.id } })).toBe(0);
    // A draft may wait for its photos, « Neuf » or used.
    await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { publish: false })).expect(201);
    const neuf = await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { condition: 'NEW', publish: false })).expect(201);
    expect(neuf.body).toMatchObject({ status: 'DRAFT', photos: [] });
    expect((await http().get(`/v1/books/${book.slug}`).expect(200)).body.offers).toEqual([]);
  });

  it('the copy’s photos in order', async () => {
    const me = await seller('ordre');
    const book = await work('ordre', 'Zephyrine Photos Ordre');
    const back = await ready(me);
    const cover = await ready(me);
    const defect = await ready(me);
    const res = await http()
      .post('/v1/seller/listings')
      .set('Cookie', me.cookie)
      .send(copy(book, { photoUploadIds: [cover.id, back.id, defect.id] }))
      .expect(201);
    expect(res.body.photos).toEqual([cover.url, back.url, defect.url]);
    const listing = await prisma.listing.findUniqueOrThrow({ where: { id: res.body.id }, include: { photos: { orderBy: { position: 'asc' } } } });
    expect(listing.photoUrl).toBe(cover.url);
    expect(listing.photos.map((p) => [p.position, p.uploadId])).toEqual([
      [0, cover.id],
      [1, back.id],
      [2, defect.id],
    ]);
    // The reader: the main image is the cover, « L'exemplaire » the three in that order; search too.
    const page = await http().get(`/v1/books/${book.slug}`).expect(200);
    expect(page.body.offers).toMatchObject([{ listingId: res.body.id, photos: [cover.url, back.url, defect.url] }]);
    const found = await http().get('/v1/search').query({ q: 'zephyrine photos ordre' }).expect(200);
    // One card for the book (story 04-10), its photo the cheapest copy's cover: this one's.
    expect(found.body.items[0]).toMatchObject({ slug: book.slug, photoUrl: cover.url });
    // Each URL within the database's shape and 512 characters.
    for (const url of res.body.photos as string[]) expect(url.length).toBeLessThanOrEqual(512);
    // An attached photo cannot be removed from the form's route.
    expect((await http().delete(`/v1/seller/photo-uploads/${cover.id}`).set('Cookie', me.cookie).expect(409)).body.error.code).toBe('PHOTO_ATTACHED');
  });

  describe('the main photo, chosen by the seller (story 15-02)', () => {
    const mainOf = async (listingId: string) =>
      (await prisma.listingPhoto.findMany({ where: { listingId, isMain: true }, select: { uploadId: true } })).map((p) => p.uploadId);
    const photoUrlOf = async (listingId: string) => (await prisma.listing.findUniqueOrThrow({ where: { id: listingId } })).photoUrl;

    it('chosen on create: main everywhere, first in the offer, on the search card', async () => {
      const me = await seller('principale');
      const book = await work('principale', 'Zephyrine Principale Choisie');
      const [a, b, c] = [await ready(me), await ready(me), await ready(me)];
      const res = await http()
        .post('/v1/seller/listings')
        .set('Cookie', me.cookie)
        .send(copy(book, { photoUploadIds: [a.id, b.id, c.id], mainUploadId: b.id }))
        .expect(201);
      const id = res.body.id as string;
      expect(await mainOf(id)).toEqual([b.id]);
      expect(await photoUrlOf(id)).toBe(b.url);
      // The seller's order is kept; the reader sees the main photo first, then the others in order.
      const page = await http().get(`/v1/books/${book.slug}`).expect(200);
      expect(page.body.offers).toMatchObject([{ listingId: id, photos: [b.url, a.url, c.url] }]);
      const found = await http().get('/v1/search').query({ q: 'zephyrine principale choisie' }).expect(200);
      expect(found.body.items[0]).toMatchObject({ slug: book.slug, photoUrl: b.url });
      // « Mes livres » says which one is main.
      const mine = await http().get(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).expect(200);
      expect(mine.body.photos).toEqual([
        { id: a.id, url: a.url, isMain: false, tableOfContents: false },
        { id: b.id, url: b.url, isMain: true, tableOfContents: false },
        { id: c.id, url: c.url, isMain: false, tableOfContents: false },
      ]);
    });

    it('left out on create: none chosen, the first is the main photo', async () => {
      const me = await seller('sans-choix');
      const book = await work('sans-choix', 'Zephyrine Sans Choix');
      const [a, b] = [await ready(me), await ready(me)];
      const id = (await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { photoUploadIds: [a.id, b.id] })).expect(201)).body.id as string;
      expect(await mainOf(id)).toEqual([]);
      expect(await photoUrlOf(id)).toBe(a.url);
    });

    it('a main photo not among the photos: 400 MAIN_PHOTO_NOT_IN_PHOTOS, nothing changes', async () => {
      const me = await seller('hors-photos');
      const book = await work('hors-photos', 'Zephyrine Hors Photos');
      const [a, b, other] = [await ready(me), await ready(me), await ready(me)];
      // On create: no copy written, the uploads still free.
      const refused = await http()
        .post('/v1/seller/listings')
        .set('Cookie', me.cookie)
        .send(copy(book, { photoUploadIds: [a.id, b.id], mainUploadId: other.id }))
        .expect(400);
      expect(refused.body.error.code).toBe('MAIN_PHOTO_NOT_IN_PHOTOS');
      expect(await prisma.listing.count({ where: { storeId: me.store.id } })).toBe(0);
      expect(await prisma.listingPhoto.count({ where: { uploadId: { in: [a.id, b.id] } } })).toBe(0);
      // On edit, with and without a new list: the copy as it was.
      const id = (await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { photoUploadIds: [a.id, b.id], mainUploadId: b.id })).expect(201)).body.id as string;
      for (const body of [{ photoUploadIds: [a.id], mainUploadId: b.id }, { mainUploadId: other.id }, { priceXaf: 9000, mainUploadId: other.id }]) {
        const res = await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send(body).expect(400);
        expect(res.body.error.code).toBe('MAIN_PHOTO_NOT_IN_PHOTOS');
      }
      const after = await prisma.listing.findUniqueOrThrow({ where: { id }, include: { photos: { orderBy: { position: 'asc' } } } });
      expect(after.priceXaf).toBe(2500);
      expect(after.photoUrl).toBe(b.url);
      expect(after.photos.map((p) => [p.uploadId, p.isMain])).toEqual([
        [a.id, false],
        [b.id, true],
      ]);
      // Not a uuid: the usual validation.
      expect((await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ mainUploadId: 'b' }).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    });

    // Review round 1 (P3): the choice can never point at another shop's photo, nor another copy's.
    it("another shop's photo, or another copy's: 400 MAIN_PHOTO_NOT_IN_PHOTOS, nothing changes", async () => {
      const me = await seller('principale-a-moi');
      const them = await seller('principale-a-eux');
      const book = await work('principale-autre', 'Zephyrine Principale Autre');
      const [a, b] = [await ready(me), await ready(me)];
      const theirs = await ready(them);
      const theirCopy = (await http().post('/v1/seller/listings').set('Cookie', them.cookie).send(copy(book, { photoUploadIds: [theirs.id] })).expect(201)).body.id as string;
      const [c, d] = [await ready(me), await ready(me)];
      const mine = (await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { photoUploadIds: [a.id, b.id], mainUploadId: a.id })).expect(201)).body.id as string;
      const myOther = (await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { photoUploadIds: [c.id, d.id] })).expect(201)).body.id as string;
      // Another shop's photo, attached to its own copy: on create and on edit.
      expect((await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { photoUploadIds: [b.id], mainUploadId: theirs.id })).expect(400)).body.error.code).toBe('MAIN_PHOTO_NOT_IN_PHOTOS');
      expect((await http().patch(`/v1/seller/listings/${mine}`).set('Cookie', me.cookie).send({ mainUploadId: theirs.id }).expect(400)).body.error.code).toBe('MAIN_PHOTO_NOT_IN_PHOTOS');
      // A photo of another of my own copies.
      expect((await http().patch(`/v1/seller/listings/${mine}`).set('Cookie', me.cookie).send({ mainUploadId: d.id }).expect(400)).body.error.code).toBe('MAIN_PHOTO_NOT_IN_PHOTOS');
      // Nothing moved: my choice, my other copy and their copy as they were.
      expect(await mainOf(mine)).toEqual([a.id]);
      expect(await mainOf(myOther)).toEqual([]);
      expect(await mainOf(theirCopy)).toEqual([]);
      expect(await photoUrlOf(theirCopy)).toBe(theirs.url);
    });

    it('on edit: kept on reorder, cleared when its photo is removed, chosen or cleared alone', async () => {
      const me = await seller('edition-principale');
      const book = await work('edition-principale', 'Zephyrine Edition Principale');
      const [a, b, c] = [await ready(me), await ready(me), await ready(me)];
      const id = (await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { photoUploadIds: [a.id, b.id, c.id], mainUploadId: b.id })).expect(201)).body.id as string;
      // Only the order changes, B left out of the body's choice: B stays main.
      await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ photoUploadIds: [c.id, b.id, a.id] }).expect(200);
      expect(await mainOf(id)).toEqual([b.id]);
      expect(await photoUrlOf(id)).toBe(b.url);
      // An edit of another field keeps it too.
      await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ priceXaf: 3000 }).expect(200);
      expect(await mainOf(id)).toEqual([b.id]);
      // B removed: no choice left, the first remaining photo is the fallback, on the card too.
      await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ photoUploadIds: [a.id, c.id] }).expect(200);
      expect(await mainOf(id)).toEqual([]);
      expect(await photoUrlOf(id)).toBe(a.url);
      const found = await http().get('/v1/search').query({ q: 'zephyrine edition principale' }).expect(200);
      expect(found.body.items[0]).toMatchObject({ slug: book.slug, photoUrl: a.url });
      // Chosen alone (no new list): among the current photos.
      await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ mainUploadId: c.id }).expect(200);
      expect(await mainOf(id)).toEqual([c.id]);
      expect(await photoUrlOf(id)).toBe(c.url);
      expect((await http().get(`/v1/books/${book.slug}`).expect(200)).body.offers).toMatchObject([{ listingId: id, photos: [c.url, a.url] }]);
      // Another choice replaces it (one main at a time), null clears it.
      await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ mainUploadId: a.id }).expect(200);
      expect(await mainOf(id)).toEqual([a.id]);
      await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ mainUploadId: null }).expect(200);
      expect(await mainOf(id)).toEqual([]);
      expect(await photoUrlOf(id)).toBe(a.url);
      // A new list with a new photo chosen at once.
      const d = await ready(me);
      await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ photoUploadIds: [a.id, d.id], mainUploadId: d.id }).expect(200);
      expect(await mainOf(id)).toEqual([d.id]);
      expect(await photoUrlOf(id)).toBe(d.url);
      // Every photo removed from a published copy: PHOTO_REQUIRED, as before.
      expect((await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ photoUploadIds: [] }).expect(400)).body.error.code).toBe('PHOTO_REQUIRED');
      expect(await mainOf(id)).toEqual([d.id]);
    });

    it('only the copy’s seller chooses its main photo', async () => {
      const me = await seller('proprietaire');
      const other = await seller('voisin');
      const book = await work('proprietaire', 'Zephyrine Proprietaire');
      const [a, b] = [await ready(me), await ready(me)];
      const id = (await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { photoUploadIds: [a.id, b.id] })).expect(201)).body.id as string;
      await http().patch(`/v1/seller/listings/${id}`).set('Cookie', other.cookie).send({ mainUploadId: b.id }).expect(404);
      await http().patch(`/v1/seller/listings/${id}`).send({ mainUploadId: b.id }).expect(401);
      expect(await mainOf(id)).toEqual([]);
    });

    it('at most one main photo per copy, in the database', async () => {
      const me = await seller('unique');
      const book = await work('unique', 'Zephyrine Unique');
      const [a, b] = [await ready(me), await ready(me)];
      const id = (await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { photoUploadIds: [a.id, b.id], mainUploadId: a.id })).expect(201)).body.id as string;
      await expect(prisma.listingPhoto.update({ where: { uploadId: b.id }, data: { isMain: true } })).rejects.toMatchObject({ code: 'P2002' });
      expect(await mainOf(id)).toEqual([a.id]);
    });

    it('a copy from before the story: its first photo is its main photo, nothing changes', async () => {
      const me = await seller('avant');
      const book = await work('avant', 'Zephyrine Avant Histoire');
      const listing = await prisma.listing.create({
        data: { bookId: book.id, editionId: book.editionId, storeId: me.store.id, priceXaf: 2500, condition: 'GOOD', quantity: 1 },
      });
      const urls: string[] = [];
      for (let position = 0; position < 2; position += 1) {
        const publicId = `${FOLDER}/${randomUUID()}`;
        const upload = await prisma.photoUpload.create({ data: { storeId: me.store.id, publicId } });
        urls.push(urlOf(publicId));
        // Written as before the migration: no isMain given (the column's default).
        await prisma.$executeRaw`INSERT INTO "ListingPhoto" ("id", "listingId", "uploadId", "position", "url") VALUES (gen_random_uuid(), ${listing.id}::uuid, ${upload.id}::uuid, ${position}, ${urlOf(publicId)})`;
      }
      await prisma.listing.update({ where: { id: listing.id }, data: { photoUrl: urls[0] } });
      expect(await mainOf(listing.id)).toEqual([]);
      expect((await http().get(`/v1/books/${book.slug}`).expect(200)).body.offers).toMatchObject([{ listingId: listing.id, photos: urls }]);
      expect(await photoUrlOf(listing.id)).toBe(urls[0]);
      // An edit that does not touch the photos leaves photoUrl as it was.
      await http().patch(`/v1/seller/listings/${listing.id}`).set('Cookie', me.cookie).send({ priceXaf: 2600 }).expect(200);
      expect(await photoUrlOf(listing.id)).toBe(urls[0]);
    });
  });

  it('seven, foreign or pending uploads are refused', async () => {
    const me = await seller('attache');
    const other = await seller('attache-autre');
    const book = await work('attache', 'Zephyrine Attache');
    const mine = await Promise.all(Array.from({ length: 7 }, () => ready(me)));
    const foreign = await ready(other);
    const pending = (await sent(me)).ticket.id as string;
    const old = await ready(me);
    await prisma.photoUpload.update({ where: { id: old.id }, data: { createdAt: new Date(Date.now() - 23.5 * 3600_000) } });

    const seven = await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { photoUploadIds: mine.map((p) => p.id) })).expect(400);
    expect(seven.body.error.code).toBe('VALIDATION_FAILED');
    expect(seven.body.error.details.map((d: { field: string }) => d.field)).toContain('photoUploadIds');
    for (const [label, ids] of [
      ['another shop’s', [mine[0]!.id, foreign.id]],
      ['pending', [mine[0]!.id, pending]],
      ['unknown', [randomUUID()]],
      ['older than 23 h', [old.id]],
    ] as const) {
      const res = await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { photoUploadIds: ids }));
      expect(res.status, label).toBe(400);
      expect(res.body.error.code, label).toBe('PHOTO_NOT_AVAILABLE');
    }
    for (const ids of [[mine[0]!.id, mine[0]!.id], ['not-a-uuid'], 'x'])
      expect((await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { photoUploadIds: ids })).expect(400)).body.error.code).toBe(
        'VALIDATION_FAILED',
      );
    expect(await prisma.listing.count({ where: { storeId: me.store.id } })).toBe(0);
    expect(await prisma.listingPhoto.count({ where: { uploadId: { in: mine.map((p) => p.id) } } })).toBe(0);

    // Six pass; a photo already on a listing does not go on a second one.
    await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { photoUploadIds: mine.slice(0, 6).map((p) => p.id) })).expect(201);
    const twice = await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { photoUploadIds: [mine[5]!.id, mine[6]!.id] })).expect(400);
    expect(twice.body.error.code).toBe('PHOTO_NOT_AVAILABLE');
    expect(await prisma.listing.count({ where: { storeId: me.store.id } })).toBe(1);
    // The database holds the places and the URL's shape too.
    const [listing] = await prisma.listing.findMany({ where: { storeId: me.store.id } });
    await expect(prisma.listingPhoto.create({ data: { listingId: listing!.id, uploadId: mine[6]!.id, position: 6, url: urlOf(mine[6]!.publicId) } })).rejects.toThrow(
      /ListingPhoto_position_range|check constraint/,
    );
    await expect(
      prisma.listingPhoto.create({ data: { listingId: listing!.id, uploadId: mine[6]!.id, position: 5, url: 'https://tracker.example/p.gif' } }),
    ).rejects.toThrow(/ListingPhoto_url_allowed|check constraint|Unique/);
  });

  it('removing a photo from the form destroys it', async () => {
    const me = await seller('retrait');
    const book = await work('retrait', 'Zephyrine Retrait');
    const photo = await ready(me);
    await http().delete(`/v1/seller/photo-uploads/${photo.id}`).set('Cookie', (await seller('retrait-autre')).cookie).expect(404);
    await http().delete(`/v1/seller/photo-uploads/${photo.id}`).set('Cookie', me.cookie).expect(204);
    expect(cloudinary.destroyed).toContain(photo.publicId);
    expect(await prisma.photoUpload.findUniqueOrThrow({ where: { id: photo.id } })).toMatchObject({ status: 'DISCARDED', discardedAt: expect.any(Date) });
    // Removed: no listing takes it; removing again changes nothing.
    const taken = await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { photoUploadIds: [photo.id] })).expect(400);
    expect(taken.body.error.code).toBe('PHOTO_NOT_AVAILABLE');
    await http().delete(`/v1/seller/photo-uploads/${photo.id}`).set('Cookie', me.cookie).expect(204);
    // Cloudinary down: answered all the same, the row removed and left for the daily cleanup.
    const kept = await ready(me);
    cloudinary.failing = true;
    await http().delete(`/v1/seller/photo-uploads/${kept.id}`).set('Cookie', me.cookie).expect(204);
    expect((await prisma.photoUpload.findUniqueOrThrow({ where: { id: kept.id } })).status).toBe('DISCARDED');
  });

  it('« Mes livres »: a photo an edit removes, and a deleted draft’s photos, are destroyed (story 04-06)', async () => {
    const me = await seller('mes-livres');
    const book = await work('mes-livres', 'Zephyrine Mes Livres');
    // An edit that replaces the photo: the old asset destroyed once committed, the new one kept.
    const first = await ready(me);
    const id = (await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { photoUploadIds: [first.id] })).expect(201)).body.id as string;
    const second = await ready(me);
    await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ photoUploadIds: [second.id] }).expect(200);
    expect(cloudinary.destroyed).toContain(first.publicId);
    expect(cloudinary.destroyed).not.toContain(second.publicId);
    // A draft deleted: each of its photos destroyed.
    const photos = [await ready(me), await ready(me)];
    const draft = (
      await http()
        .post('/v1/seller/listings')
        .set('Cookie', me.cookie)
        .send(copy(book, { publish: false, photoUploadIds: photos.map((p) => p.id) }))
        .expect(201)
    ).body.id as string;
    await http().delete(`/v1/seller/listings/${draft}`).set('Cookie', me.cookie).expect(204);
    for (const photo of photos) expect(cloudinary.destroyed).toContain(photo.publicId);
    // Cloudinary down: the edit is answered all the same, the upload left DISCARDED for the daily cleanup.
    const third = await ready(me);
    cloudinary.failing = true;
    await http().patch(`/v1/seller/listings/${id}`).set('Cookie', me.cookie).send({ photoUploadIds: [third.id] }).expect(200);
    expect(cloudinary.destroyed).not.toContain(second.publicId);
    expect((await prisma.photoUpload.findUniqueOrThrow({ where: { id: second.id } })).status).toBe('DISCARDED');
  });

  it('a removed upload’s ticket used later: refused, and the cleanup destroys the asset', async () => {
    const me = await seller('ticket-tardif');
    // Removed while still pending (the seller pressed « Retirer » mid-upload)…
    const { ticket, publicId } = await sent(me);
    cloudinary.assets.delete(publicId);
    await http().delete(`/v1/seller/photo-uploads/${ticket.id}`).set('Cookie', me.cookie).expect(204);
    // …then the same signed ticket used anyway: the asset lands at Cloudinary.
    const late = cloudinary.put(publicId);
    expect((await http().post(`/v1/seller/photo-uploads/${ticket.id}/confirm`).set('Cookie', me.cookie).send(late).expect(404)).body.error.code).toBe(
      'UPLOAD_NOT_FOUND',
    );
    expect(cloudinary.assets.has(publicId)).toBe(true);
    // Its row is still there, removed, and counts; the cleanup, once the ticket expired, destroys it.
    expect(await prisma.photoUpload.count({ where: { id: ticket.id, status: 'DISCARDED' } })).toBe(1);
    await prisma.photoUpload.update({ where: { id: ticket.id }, data: { createdAt: new Date(Date.now() - 25 * 3600_000) } });
    await app.get(PhotoCleanup).purge();
    expect(cloudinary.assets.has(publicId)).toBe(false);
    expect(await prisma.photoUpload.findUnique({ where: { id: ticket.id } })).toBeNull();
  });

  it('removing and listing one photo at once: one wins, never both', async () => {
    const me = await seller('course');
    const book = await work('course', 'Zephyrine Course');
    for (let round = 0; round < 4; round += 1) {
      const photo = await ready(me);
      const [removed, listed] = await Promise.all([
        http().delete(`/v1/seller/photo-uploads/${photo.id}`).set('Cookie', me.cookie),
        http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { photoUploadIds: [photo.id] })),
      ]);
      const row = await prisma.photoUpload.findUniqueOrThrow({ where: { id: photo.id }, include: { listingPhoto: true } });
      if (listed.status === 201) {
        expect(removed.status, `round ${round}`).toBe(409);
        expect(row.status).toBe('READY');
        expect(row.listingPhoto).not.toBeNull();
      } else {
        expect([removed.status, listed.body.error.code], `round ${round}`).toEqual([204, 'PHOTO_NOT_AVAILABLE']);
        expect(row.status).toBe('DISCARDED');
        expect(row.listingPhoto).toBeNull();
      }
    }
  });

  it('stale pending destroyed, attached kept, failure retried', async () => {
    expect(app.get(SchedulerRegistry).getCronJob(PHOTO_CLEANUP_JOB)).toBeDefined();
    const me = await seller('menage');
    const book = await work('menage', 'Zephyrine Menage');
    const stale = (await sent(me)).publicId;
    const staleReady = await ready(me);
    const fresh = await sent(me);
    const attached = await ready(me);
    await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { photoUploadIds: [attached.id] })).expect(201);
    const day = new Date(Date.now() - 25 * 3600_000);
    await prisma.photoUpload.updateMany({ where: { publicId: { in: [stale, staleReady.publicId, attached.publicId] } }, data: { createdAt: day } });
    const rowsOf = async () =>
      (await prisma.photoUpload.findMany({ where: { storeId: me.store.id }, select: { publicId: true } })).map((r) => r.publicId).sort();

    // Cloudinary down: nothing deleted, every row stays for the next run.
    cloudinary.failing = true;
    const before = await rowsOf();
    expect((await app.get(PhotoCleanup).purge()).kept).toBeGreaterThanOrEqual(2);
    expect(await rowsOf()).toEqual(before);

    cloudinary.failing = false;
    const destroyedBefore = cloudinary.destroyed.length;
    await app.get(PhotoCleanup).purge();
    expect(cloudinary.destroyed.slice(destroyedBefore)).toEqual(expect.arrayContaining([stale, staleReady.publicId]));
    expect(cloudinary.destroyed).not.toContain(attached.publicId);
    expect(cloudinary.destroyed).not.toContain(fresh.publicId);
    expect(await rowsOf()).toEqual([attached.publicId, fresh.publicId].sort());
    // Idempotent: a second run finds nothing of this shop's.
    const again = cloudinary.destroyed.length;
    await app.get(PhotoCleanup).purge();
    expect(cloudinary.destroyed.slice(again).filter((id) => [attached.publicId, fresh.publicId].includes(id))).toEqual([]);
    expect(await rowsOf()).toEqual([attached.publicId, fresh.publicId].sort());
  });

  it('a row that always fails does not block the cleanup of the others', async () => {
    const me = await seller('bloque');
    const failing = (await sent(me)).publicId;
    const next = (await sent(me)).publicId;
    // The oldest rows of the whole table, so a batch of one takes them first.
    await prisma.photoUpload.update({ where: { publicId: failing }, data: { createdAt: new Date('2000-01-01T00:00:00Z') } });
    await prisma.photoUpload.update({ where: { publicId: next }, data: { createdAt: new Date('2000-01-02T00:00:00Z') } });
    cloudinary.failFor.add(failing);
    const cleanup = app.get(PhotoCleanup);
    expect(await cleanup.purge(new Date(), 1)).toMatchObject({ destroyed: 0, kept: 1 });
    // The next run tries the row never tried before the one that failed.
    expect((await cleanup.purge(new Date(), 1)).destroyed).toBe(1);
    expect(cloudinary.destroyed).toContain(next);
    expect(await prisma.photoUpload.findUnique({ where: { publicId: next } })).toBeNull();
    // The failing row stays, dated, and is counted as stuck.
    expect(await prisma.photoUpload.findUniqueOrThrow({ where: { publicId: failing } })).toMatchObject({ cleanupFailedAt: expect.any(Date) });
    expect((await cleanup.purge(new Date(), 1)).stuck).toBeGreaterThanOrEqual(1);
  });

  it('a run past its deadline stops destroying: the rest is left as is for the next run (story 14-04, review round 1)', async () => {
    const me = await seller('delai');
    const late = (await sent(me)).publicId;
    await prisma.photoUpload.update({ where: { publicId: late }, data: { createdAt: new Date('2000-01-03T00:00:00Z') } });
    const cleanup = app.get(PhotoCleanup);
    const destroyedBefore = cloudinary.destroyed.length;
    // The deadline is already past: nothing is tried, nothing is dated as failed.
    expect(await cleanup.purge(new Date(), 1, Date.now() - 1)).toMatchObject({ destroyed: 0, kept: 0, deferred: 1 });
    expect(cloudinary.destroyed.length).toBe(destroyedBefore);
    expect(await prisma.photoUpload.findUniqueOrThrow({ where: { publicId: late } })).toMatchObject({ cleanupFailedAt: null });
    // The next run, in time, destroys it.
    expect(await cleanup.purge(new Date(), 1)).toMatchObject({ destroyed: 1, deferred: 0 });
    expect(cloudinary.destroyed).toContain(late);
  });

  it('503 without configuration', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(IMAGES_CONFIG).useValue(null).compile();
    const bare = configureApp(moduleRef.createNestApplication());
    await bare.init();
    try {
      const me = await seller('sans-config');
      const book = await work('sans-config', 'Zephyrine Sans Config');
      expect((await http(bare).get('/v1/seller/photo-uploads/availability').set('Cookie', me.cookie).expect(200)).body.available).toBe(false);
      expect((await http(bare).post('/v1/seller/photo-uploads').set('Cookie', me.cookie).expect(503)).body.error.code).toBe('IMAGES_NOT_CONFIGURED');
      const id = randomUUID();
      expect(
        (await http(bare).post(`/v1/seller/photo-uploads/${id}/confirm`).set('Cookie', me.cookie).send({ version: 1, signature: 'a'.repeat(40) }).expect(503)).body.error
          .code,
      ).toBe('IMAGES_NOT_CONFIGURED');
      expect((await http(bare).delete(`/v1/seller/photo-uploads/${id}`).set('Cookie', me.cookie).expect(503)).body.error.code).toBe('IMAGES_NOT_CONFIGURED');
      // No photo can be sent: every copy waits as a draft (story 04-07: « Neuf » too).
      await http(bare).post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { publish: false })).expect(201);
      for (const condition of ['NEW', 'GOOD'])
        expect((await http(bare).post('/v1/seller/listings').set('Cookie', me.cookie).send(copy(book, { condition })).expect(400)).body.error.code).toBe('PHOTO_REQUIRED');
    } finally {
      await bare.close();
    }
  });
  it('a reader’s request cover (story 11-04): same pipeline, the reader’s own limits, let go when the request closes', async () => {
    const aicha = await account('cover-aicha');
    const paul = await account('cover-paul');
    const ticketOf = async (me: { cookie: string }) => {
      const ticket = (await http().post('/v1/request-photos').set('Cookie', me.cookie).expect(201)).body;
      const publicId = `${ticket.assetFolder}/${ticket.publicId}`;
      return { id: ticket.id as string, publicId, answer: cloudinary.put(publicId) };
    };
    // Signed out: 401. Sent, then confirmed as a copy's photo is.
    await http().post('/v1/request-photos').expect(401);
    const cover = await ticketOf(aicha);
    const confirmed = await http().post(`/v1/request-photos/${cover.id}/confirm`).set('Cookie', aicha.cookie).send(cover.answer).expect(200);
    expect(confirmed.body.url).toBe(urlOf(cover.publicId));
    // Another reader's upload is « introuvable », and cannot go on their request.
    await http().post(`/v1/request-photos/${cover.id}/confirm`).set('Cookie', paul.cookie).send(cover.answer).expect(404);
    const post = (me: { cookie: string }, photoId: string) => http().post('/v1/requests').set('Cookie', me.cookie).send({ title: 'Ville cruelle', city: 'YAOUNDE', photoId });
    expect((await post(paul, cover.id).expect(400)).body.error.code).toBe('PHOTO_NOT_AVAILABLE');

    // On her request: anyone sees the cover, never who sent it.
    const { body: created } = await post(aicha, cover.id).expect(201);
    expect(created.photoUrl).toBe(urlOf(cover.publicId));
    const row = ((await http().get('/v1/requests?tab=recent&city=YAOUNDE').expect(200)).body.items as Array<{ id: string; photoUrl: string | null }>).find((item) => item.id === created.id);
    expect(row?.photoUrl).toBe(urlOf(cover.publicId));
    // One request per photo; attached, it cannot be removed.
    expect((await post(aicha, cover.id).expect(400)).body.error.code).toBe('PHOTO_NOT_AVAILABLE');
    expect((await http().delete(`/v1/request-photos/${cover.id}`).set('Cookie', aicha.cookie).expect(409)).body.error.code).toBe('PHOTO_ATTACHED');

    // Three on no request at most for a reader; one removed still counts until the cleanup.
    const loose = [await ticketOf(paul), await ticketOf(paul), await ticketOf(paul)];
    expect((await http().post('/v1/request-photos').set('Cookie', paul.cookie).expect(429)).body.error.code).toBe('TOO_MANY_UPLOADS');
    await http().delete(`/v1/request-photos/${loose[0]!.id}`).set('Cookie', paul.cookie).expect(204);
    expect(cloudinary.destroyed).toContain(loose[0]!.publicId);
    await http().post('/v1/request-photos').set('Cookie', paul.cookie).expect(429);

    // Past its 60 days the request closes and lets its cover go; the daily cleanup destroys it.
    const at = new Date(Date.now() - 61 * 24 * 3600_000);
    await prisma.bookRequest.update({ where: { id: created.id }, data: { createdAt: at, expiresAt: new Date(at.getTime() + 60 * 24 * 3600_000) } });
    await prisma.photoUpload.update({ where: { id: cover.id }, data: { createdAt: at } });
    await app.get(RequestSweeps).closeExpired();
    expect(await prisma.bookRequest.findUniqueOrThrow({ where: { id: created.id }, select: { status: true, photoUploadId: true, photoUrl: true } })).toEqual({ status: 'CLOSED', photoUploadId: null, photoUrl: null });
    await app.get(PhotoCleanup).purge();
    expect(cloudinary.destroyed).toContain(cover.publicId);
    expect(await prisma.photoUpload.count({ where: { id: cover.id } })).toBe(0);
  });

  it('a hidden request lets its cover go for good: DISCARDED, never on a new request, destroyed by the cleanup (story 11-04)', async () => {
    const aicha = await account('hide-cover');
    const ticket = (await http().post('/v1/request-photos').set('Cookie', aicha.cookie).expect(201)).body;
    const publicId = `${ticket.assetFolder}/${ticket.publicId}`;
    await http().post(`/v1/request-photos/${ticket.id}/confirm`).set('Cookie', aicha.cookie).send(cloudinary.put(publicId)).expect(200);
    const post = () => http().post('/v1/requests').set('Cookie', aicha.cookie).send({ title: 'Annonce déguisée', city: 'YAOUNDE', photoId: ticket.id });
    const { body: created } = await post().expect(201);

    await app.get(RequestModeration).hide(created.id, () => Promise.resolve());
    expect(await prisma.bookRequest.findUniqueOrThrow({ where: { id: created.id }, select: { photoUploadId: true, photoUrl: true } })).toEqual({ photoUploadId: null, photoUrl: null });
    expect((await prisma.photoUpload.findUniqueOrThrow({ where: { id: ticket.id } })).status).toBe('DISCARDED');
    // The reader cannot dress a new request with the cover the owner took down.
    expect((await post().expect(400)).body.error.code).toBe('PHOTO_NOT_AVAILABLE');
    // A day later, the cleanup destroys it.
    await prisma.photoUpload.update({ where: { id: ticket.id }, data: { createdAt: new Date(Date.now() - 25 * 3600_000) } });
    await app.get(PhotoCleanup).purge();
    expect(cloudinary.destroyed).toContain(publicId);
    expect(await prisma.photoUpload.count({ where: { id: ticket.id } })).toBe(0);
  });

  it('a reader sends 10 covers an hour and 20 a day at most (story 11-04)', async () => {
    const sent = async (label: string, count: number, ageMs: number) => {
      const reader = await account(label);
      const at = new Date(Date.now() - ageMs);
      await prisma.photoUpload.createMany({ data: Array.from({ length: count }, () => ({ userId: reader.id, publicId: `test/listings/${randomUUID()}`, createdAt: at })) });
      return reader;
    };
    const ask = (reader: { cookie: string }) => http().post('/v1/request-photos').set('Cookie', reader.cookie);
    // Ten in the last hour: the eleventh waits, whatever else.
    const hourly = await sent('hour-limit', 10, 10 * 60_000);
    const hourRefusal = (await ask(hourly).expect(429)).body.error;
    expect(hourRefusal).toMatchObject({ code: 'TOO_MANY_UPLOADS' });
    expect(hourRefusal.message).toContain('une heure');
    // Twenty earlier today (none in the last hour): the twenty-first waits for tomorrow.
    const daily = await sent('day-limit', 20, 3 * 3600_000);
    const dayRefusal = (await ask(daily).expect(429)).body.error;
    expect(dayRefusal.message).toContain('aujourd');
  });
});
