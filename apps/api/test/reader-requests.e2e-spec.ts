import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { type MailMessage, MailSender } from '../src/common/mail/mail-sender.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { FOUND_BATCH, RequestSweeps } from '../src/requests/public/index.js';
import { READER_PASS } from './fixtures/cart-world.js';
import { requestWorld } from './fixtures/request-world.js';
import { proveSecondFactor } from './fixtures/second-factor.js';
import { createWork } from './fixtures/works.js';

const PREFIX = 'reader-requests-';
const DAY_MS = 24 * 3600_000;

class SilentMail extends MailSender {
  send(_message: MailMessage): Promise<void> {
    return Promise.resolve();
  }
}

const rulesOf = (body: { error?: { details?: { field: string; rules: string[] }[] } }, field: string) =>
  (body.error?.details ?? []).filter((d) => d.field === field).flatMap((d) => d.rules);

type PublicRow = {
  id: string;
  title: string;
  author: string | null;
  city: string;
  status: string;
  acceptedCondition: string;
  school: boolean;
  supportCount: number;
  found: { shops: number; priceXaf: number; shopName: string | null; condition: string | null; bookSlug: string | null } | null;
};

describe('/v1/requests (story 11-04): « On cherche… », moi aussi, found, expiry, hidden', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let sweeps: RequestSweeps;
  const world = requestWorld(PREFIX, () => app, () => prisma);
  const http = () => world.http();
  const deletedIds: string[] = [];
  const bookIds: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(MailSender).useValue(new SilentMail()).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    sweeps = app.get(RequestSweeps);
  });

  afterAll(async () => {
    await prisma.listing.deleteMany({ where: { bookId: { in: bookIds } } });
    await world.cleanUp(deletedIds);
    await prisma.book.deleteMany({ where: { id: { in: bookIds } } });
    await app.close();
  });

  const post = (cookie: string, body: object) => http().post('/v1/requests').set('Cookie', cookie).send(body);
  const list = async (query: string) => (await http().get(`/v1/requests?${query}`).expect(200)).body as { items: PublicRow[]; nextCursor: string | null; counts: { found: number } };
  const support = (cookie: string, id: string) => http().post(`/v1/requests/${id}/support`).set('Cookie', cookie);
  const unsupport = (cookie: string, id: string) => http().delete(`/v1/requests/${id}/support`).set('Cookie', cookie);

  async function book(title: string, author: string) {
    const work = await createWork(prisma, { slug: `${PREFIX}${randomUUID().slice(0, 8)}`, title, author });
    bookIds.push(work.id);
    return work;
  }

  it('public list is anonymous; ten open max', async () => {
    const aicha = await world.reader('aicha');
    const body = {
      title: 'Le Pauvre Christ de Bomba',
      author: 'Mongo Beti',
      acceptedCondition: 'USED',
      city: 'DOUALA',
      school: true,
    };
    const { body: created } = await post(aicha.cookie, body).expect(201);
    expect(created).toMatchObject({ ...body, status: 'OPEN', supportCount: 0, found: null });

    // Anonymous: no cookie needed, and never her id or name.
    const page = await list('tab=recent&city=DOUALA');
    const row = page.items.find((item) => item.id === created.id);
    expect(row).toEqual({
      id: created.id,
      title: 'Le Pauvre Christ de Bomba',
      author: 'Mongo Beti',
      details: null,
      city: 'DOUALA',
      createdAt: expect.any(String),
      status: 'OPEN',
      acceptedCondition: 'USED',
      school: true,
      supportCount: 0,
      found: null,
      photoUrl: null,
    });
    const raw = JSON.stringify(page);
    expect(raw).not.toContain(aicha.id);
    expect(raw).not.toContain('Aïcha');

    // Nine more open requests make ten; the eleventh is refused and not written.
    for (let i = 2; i <= 10; i++) await post(aicha.cookie, { title: `Demande numéro ${i}`, city: 'DOUALA' }).expect(201);
    const refused = await post(aicha.cookie, { title: 'Une de trop', city: 'DOUALA' }).expect(409);
    expect(refused.body.error.code).toBe('TOO_MANY_OPEN_REQUESTS');
    expect(await prisma.bookRequest.count({ where: { userId: aicha.id } })).toBe(10);
    // A closed one no longer counts.
    await prisma.bookRequest.updateMany({ where: { userId: aicha.id, title: 'Demande numéro 2' }, data: { status: 'CLOSED' } });
    await post(aicha.cookie, { title: 'Une de plus', city: 'DOUALA' }).expect(201);

    // Nine open and three posts at once: one goes through, two are refused, ten rows.
    const racer = await world.reader('racer');
    for (let i = 1; i <= 9; i++) await post(racer.cookie, { title: `Course numéro ${i}`, city: 'DOUALA' }).expect(201);
    const raced = await Promise.all([1, 2, 3].map((i) => post(racer.cookie, { title: `Au même instant ${i}`, city: 'DOUALA' })));
    expect(raced.map((response) => response.status).sort((a, b) => a - b)).toEqual([201, 409, 409]);
    expect(await prisma.bookRequest.count({ where: { userId: racer.id } })).toBe(10);

    // Bounds: author ≤ 80, details ≤ 160, an unknown condition; a budget is no field any more (11-09), whatever its value.
    const other = await world.reader('bounds');
    for (const bad of [
      { budgetXaf: 4000 },
      { budgetXaf: null },
      { author: 'a'.repeat(81) },
      { details: 'd'.repeat(161) },
      { acceptedCondition: 'MINT' },
    ])
      expect(
        (
          await post(other.cookie, {
            title: 'Ville cruelle',
            city: 'YAOUNDE',
            ...bad,
          }).expect(400)
        ).body.error.code,
      ).toBe('VALIDATION_FAILED');
    // An unknown book: 400, never a dangling link.
    expect((await post(other.cookie, { title: 'Ville cruelle', city: 'YAOUNDE', bookSlug: 'no-such-book-here' }).expect(400)).body.error.code).toBe('BOOK_NOT_FOUND');
  });

  it('support is idempotent, not on own', async () => {
    const aicha = await world.reader('aicha-support');
    const paul = await world.reader('paul');
    const { body: created } = await post(aicha.cookie, { title: 'Trois prétendants… un mari', city: 'YAOUNDE' }).expect(201);

    expect((await support(paul.cookie, created.id).expect(200)).body).toEqual({ supportCount: 1, supportedByMe: true });
    expect((await support(paul.cookie, created.id).expect(200)).body).toEqual({ supportCount: 1, supportedByMe: true });
    const mine = (await http().get('/v1/requests/mine').set('Cookie', paul.cookie).expect(200)).body as { supportedIds: string[]; supported: PublicRow[] };
    expect(mine.supportedIds).toContain(created.id);
    expect(mine.supported.map((item) => item.id)).toContain(created.id);
    const hers = (await http().get('/v1/requests/mine').set('Cookie', aicha.cookie).expect(200)).body as { ownOpenIds: string[] };
    expect(hers.ownOpenIds).toEqual([created.id]);
    expect((await list('tab=popular&city=YAOUNDE')).items.find((item) => item.id === created.id)?.supportCount).toBe(1);

    // Her own request: 409, nothing written.
    expect((await support(aicha.cookie, created.id).expect(409)).body.error.code).toBe('OWN_REQUEST');
    expect(await prisma.requestSupport.count({ where: { requestId: created.id } })).toBe(1);

    // Withdrawn twice: counted down once.
    expect((await unsupport(paul.cookie, created.id).expect(200)).body).toEqual({ supportCount: 0, supportedByMe: false });
    expect((await unsupport(paul.cookie, created.id).expect(200)).body).toEqual({ supportCount: 0, supportedByMe: false });

    // Signed out: 401; unknown request: 404.
    await http().post(`/v1/requests/${created.id}/support`).expect(401);
    expect((await support(paul.cookie, randomUUID()).expect(404)).body.error.code).toBe('REQUEST_NOT_FOUND');

    // The most supported first in « Les plus demandés ».
    const { body: other } = await post(aicha.cookie, { title: 'Sous l’orage', city: 'YAOUNDE' }).expect(201);
    await support(paul.cookie, other.id).expect(200);
    const ids = (await list('tab=popular&city=YAOUNDE')).items.map((item) => item.id);
    expect(ids.indexOf(other.id)).toBeLessThan(ids.indexOf(created.id));

    // A supporter who deletes their account: their support goes, and the count drops.
    await http().delete('/v1/me').set('Cookie', paul.cookie).send({ confirmation: 'SUPPRIMER', current: READER_PASS }).expect(204);
    deletedIds.push(paul.id);
    expect((await prisma.bookRequest.findUniqueOrThrow({ where: { id: other.id } })).supportCount).toBe(0);
    expect(await prisma.requestSupport.count({ where: { userId: paul.id } })).toBe(0);
  });

  it('found when an offer fits; notifies each once', async () => {
    const aicha = await world.reader('aicha-found');
    const paul = await world.reader('paul-found');
    const work = await book('Le Monde s’effondre', 'Chinua Achebe');
    const { body: request } = await post(aicha.cookie, {
      title: 'Le Monde s’effondre',
      city: 'YAOUNDE',
      acceptedCondition: 'USED',
      bookSlug: work.slug,
    }).expect(201);
    await support(paul.cookie, request.id).expect(200);

    // Sold out, in another city, or new when she accepts used: it stays OPEN. No budget (11-09): never too dear.
    const page = await world.sellerShop('page', 'Page 237', 'YAOUNDE');
    const douala = await world.sellerShop('douala', 'Feuillets', 'DOUALA');
    const soldOut = await prisma.listing.create({
      data: {
        bookId: work.id,
        editionId: work.editionId,
        storeId: page.shop.id,
        priceXaf: 5500,
        condition: 'GOOD',
        quantity: 0,
      },
    });
    await prisma.listing.create({
      data: {
        bookId: work.id,
        editionId: work.editionId,
        storeId: douala.shop.id,
        priceXaf: 3000,
        condition: 'GOOD',
        quantity: 1,
      },
    });
    await prisma.listing.create({
      data: {
        bookId: work.id,
        editionId: work.editionId,
        storeId: page.shop.id,
        priceXaf: 4000,
        condition: 'NEW',
        quantity: 1,
      },
    });
    await sweeps.markFound();
    expect((await prisma.bookRequest.findUniqueOrThrow({ where: { id: request.id } })).status).toBe('OPEN');

    // Page 237 has its copy in good condition at 5 500 F again: FOUND after the sweep.
    await prisma.listing.update({
      where: { id: soldOut.id },
      data: { quantity: 1 },
    });
    await sweeps.markFound();
    const found = (await list('tab=found&city=YAOUNDE')).items.find((item) => item.id === request.id);
    expect(found).toMatchObject({ status: 'FOUND', found: { shops: 1, priceXaf: 5500, shopName: 'Page 237', condition: 'GOOD', bookSlug: work.slug } });
    expect((await list('tab=popular&city=YAOUNDE')).items.map((item) => item.id)).not.toContain(request.id);

    // One REQUEST_FOUND each, even after another sweep.
    await sweeps.markFound();
    const rows = await prisma.notification.findMany({ where: { kind: 'REQUEST_FOUND', refId: request.id }, select: { userId: true } });
    expect(rows.map((row) => row.userId).sort()).toEqual([aicha.id, paul.id].sort());

    // Paul still sees the request he supported, found; it is no longer « vous aussi » and his
    // support stays (the count is the request's history now).
    const paulMine = (await http().get('/v1/requests/mine').set('Cookie', paul.cookie).expect(200)).body as { supported: PublicRow[]; supportedIds: string[] };
    expect(paulMine.supported.find((item) => item.id === request.id)).toMatchObject({ status: 'FOUND', supportCount: 1 });
    expect(paulMine.supportedIds).not.toContain(request.id);
    expect(
      (await unsupport(paul.cookie, request.id).expect(404)).body.error.code,
    ).toBe('REQUEST_NOT_FOUND');
    // The message names the one shop, its price, and (11-09) the book's page.
    expect(await sweeps.foundMessage(request.id, 'fr')).toEqual([
      'Le Monde s’effondre',
      'Page 237',
      expect.stringMatching(/^5\s?500\sF$/u),
      expect.stringMatching(new RegExp(`/fr/books/${work.slug}$`)),
    ]);
  });

  it('two shops fit: « 2 boutiques · dès » the lowest price', async () => {
    const aicha = await world.reader('aicha-two');
    const work = await book('Les Soleils des indépendances', 'Ahmadou Kourouma');
    const { body: request } = await post(aicha.cookie, { title: 'Les Soleils des indépendances', city: 'YAOUNDE', bookSlug: work.slug }).expect(201);
    const a = await world.sellerShop('two-a', 'Kiosque Mokolo', 'YAOUNDE');
    const b = await world.sellerShop('two-b', 'Page 237 bis', 'YAOUNDE');
    await prisma.listing.create({ data: { bookId: work.id, editionId: work.editionId, storeId: a.shop.id, priceXaf: 3500, condition: 'GOOD', quantity: 1 } });
    await prisma.listing.create({ data: { bookId: work.id, editionId: work.editionId, storeId: b.shop.id, priceXaf: 3000, condition: 'NEW', quantity: 2 } });
    await sweeps.markFound();
    const row = (await list('tab=found&city=YAOUNDE')).items.find((item) => item.id === request.id);
    expect(row?.found).toEqual({ shops: 2, priceXaf: 3000, shopName: null, condition: null, bookSlug: work.slug });
    // The message says the lowest price as such: « chez 2 boutiques : dès 3 000 F ».
    expect(await sweeps.foundMessage(request.id, 'fr')).toEqual([
      'Les Soleils des indépendances',
      '2 boutiques',
      expect.stringMatching(/^dès 3\s?000\sF$/u),
      expect.stringMatching(new RegExp(`/fr/books/${work.slug}$`)),
    ]);
    expect(await sweeps.foundMessage(request.id, 'en')).toEqual([
      'Les Soleils des indépendances',
      '2 bookshops',
      expect.stringMatching(/^from /u),
      expect.stringMatching(new RegExp(`/en/books/${work.slug}$`)),
    ]);
  });

  it('story 15-11 (criterion 12): the sweep finds a request by a copy of another printing of its book', async () => {
    const reader = await world.reader('works-sweep');
    const tag = randomUUID().slice(0, 8);
    const asked = await book(`Profondeur ${tag}`, 'Cal Témoin');
    const other = await createWork(prisma, { slug: `${PREFIX}${tag}-en`, title: `Profondeur ${tag}`, author: 'Témoin, Cal', language: 'en' });
    bookIds.push(other.id);
    const { body: request } = await post(reader.cookie, { title: `Profondeur ${tag}`, city: 'YAOUNDE', bookSlug: asked.slug }).expect(201);
    const shop = await world.sellerShop('works-sweep', 'Librairie des deux tirages', 'YAOUNDE');
    await prisma.listing.create({ data: { bookId: other.id, editionId: other.editionId, storeId: shop.shop.id, priceXaf: 4200, condition: 'GOOD', quantity: 1 } });
    await sweeps.markFound();
    const row = (await list('tab=found&city=YAOUNDE')).items.find((item) => item.id === request.id);
    expect(row).toMatchObject({ status: 'FOUND', found: { shops: 1, priceXaf: 4200, bookSlug: asked.slug } });
    // « Mes demandes » lists that copy too.
    const mine = (await http().get('/v1/requests/mine').set('Cookie', reader.cookie).expect(200)).body as { items: Array<{ id: string; found: { priceXaf: number } | null }> };
    expect(mine.items.find((item) => item.id === request.id)?.found).toMatchObject({ priceXaf: 4200 });
  });

  it('every open linked request is checked each run, past the first page of candidates', async () => {
    const many = await world.reader('many-found');
    const filler = await world.reader('many-filler');
    const work = await book('Une vie de boy', 'Ferdinand Oyono');
    const other = await book('Le Vieux Nègre et la médaille', 'Ferdinand Oyono');
    // A page's worth and one more, older, linked to a book no shop sells: they never fit.
    const at = Date.now() - DAY_MS;
    await prisma.bookRequest.createMany({
      data: Array.from({ length: FOUND_BATCH + 1 }, (_, i) => ({ userId: filler.id, title: `Sans offre ${i}`, city: 'DOUALA' as const, bookId: other.id, createdAt: new Date(at + i), expiresAt: new Date(at + i + 60 * DAY_MS) })),
    });
    const { body: request } = await post(many.cookie, { title: 'Une vie de boy', city: 'DOUALA', bookSlug: work.slug }).expect(201);
    const shop = await world.sellerShop('many', 'Librairie du Nord', 'DOUALA');
    await prisma.listing.create({ data: { bookId: work.id, editionId: work.editionId, storeId: shop.shop.id, priceXaf: 2500, condition: 'GOOD', quantity: 1 } });
    await sweeps.markFound();
    expect((await prisma.bookRequest.findUniqueOrThrow({ where: { id: request.id } })).status).toBe('FOUND');
    await prisma.bookRequest.deleteMany({ where: { userId: { in: [many.id, filler.id] } } });
  });

  it('closed after 60 days', async () => {
    const aicha = await world.reader('aicha-expiry');
    const { body: old } = await post(aicha.cookie, { title: 'Mission terminée', city: 'YAOUNDE' }).expect(201);
    const { body: fresh } = await post(aicha.cookie, { title: 'Le Vieux Nègre et la médaille', city: 'YAOUNDE' }).expect(201);
    const at = new Date(Date.now() - 61 * DAY_MS);
    await prisma.bookRequest.update({ where: { id: old.id }, data: { createdAt: at, expiresAt: new Date(at.getTime() + 60 * DAY_MS) } });
    // Past its 60 days, it leaves the lists before the sweep runs.
    expect((await list('tab=popular&city=YAOUNDE')).items.map((item) => item.id)).not.toContain(old.id);
    await sweeps.closeExpired();
    expect((await prisma.bookRequest.findUniqueOrThrow({ where: { id: old.id } })).status).toBe('CLOSED');
    expect((await prisma.bookRequest.findUniqueOrThrow({ where: { id: fresh.id } })).status).toBe('OPEN');
  });

  it('found 60 days ago: off « Trouvés » at once, then closed by the daily sweep; found since: stays', async () => {
    const aicha = await world.reader('aicha-found-expiry');
    const { body: old } = await post(aicha.cookie, { title: 'Trouvé il y a longtemps', city: 'BAFOUSSAM' }).expect(201);
    const { body: recent } = await post(aicha.cookie, { title: 'Trouvé hier', city: 'BAFOUSSAM' }).expect(201);
    const found = (at: Date) => ({ status: 'FOUND' as const, foundAt: at, foundShops: 2, foundPriceXaf: 3000 });
    await prisma.bookRequest.update({ where: { id: old.id }, data: found(new Date(Date.now() - 61 * DAY_MS)) });
    await prisma.bookRequest.update({ where: { id: recent.id }, data: found(new Date(Date.now() - DAY_MS)) });
    const shown = await list('tab=found&city=BAFOUSSAM');
    expect(shown.items.map((item) => item.id)).toEqual([recent.id]);
    expect(shown.counts.found).toBe(1);
    await sweeps.closeExpired();
    expect(await prisma.bookRequest.findUniqueOrThrow({ where: { id: old.id }, select: { status: true, foundAt: true, foundShops: true } })).toEqual({ status: 'CLOSED', foundAt: null, foundShops: null });
    expect((await prisma.bookRequest.findUniqueOrThrow({ where: { id: recent.id } })).status).toBe('FOUND');
  });

  it('a hidden request never turns FOUND, even when an offer fits', async () => {
    const aicha = await world.reader('aicha-hidden-found');
    const work = await book('Ville cruelle', 'Eza Boto');
    const { body: request } = await post(aicha.cookie, { title: 'Ville cruelle', city: 'DOUALA', bookSlug: work.slug }).expect(201);
    await prisma.bookRequest.update({ where: { id: request.id }, data: { hiddenAt: new Date() } });
    const shop = await world.sellerShop('hidden-found', 'Librairie de Bonapriso', 'DOUALA');
    await prisma.listing.create({ data: { bookId: work.id, editionId: work.editionId, storeId: shop.shop.id, priceXaf: 2000, condition: 'GOOD', quantity: 1 } });
    await sweeps.markFound();
    expect((await prisma.bookRequest.findUniqueOrThrow({ where: { id: request.id } })).status).toBe('OPEN');
    expect(await prisma.notification.count({ where: { kind: 'REQUEST_FOUND', refId: request.id } })).toBe(0);
  });

  it('two expiry sweeps at once: one runs, the other skips', async () => {
    // A short hold keeps the test quick; the first run still holds the lock when the second tries.
    const runs = await Promise.all([sweeps.runExpiry({ minHoldMs: 2_000 }), sweeps.runExpiry({ minHoldMs: 2_000 })]);
    expect(runs.map((run) => run.status).sort()).toEqual(['ran', 'skipped']);
  });

  it('owner hides, audited; reader 404 (story 10-07)', async () => {
    const aicha = await world.reader('aicha-hide');
    const owner = await world.reader('owner-hide');
    // The desk wants an ADMIN with a verified email and number (shop-review.e2e-spec.ts's account).
    await prisma.user.update({ where: { id: owner.id }, data: { role: 'ADMIN', emailVerifiedAt: new Date() } });
    await world.verifiedNumber(owner.id, `+2376${String(Date.now()).slice(-8)}`);
    await proveSecondFactor(prisma, owner.id);
    const { body: request } = await post(aicha.cookie, { title: 'Ville cruelle', city: 'YAOUNDE' }).expect(201);
    const hide = (cookie: string, reason: string) => http().post(`/v1/admin/requests/${request.id}/hide`).set('Cookie', cookie).send({ reason });

    expect((await hide(aicha.cookie, 'Hors sujet').expect(404)).body.error.code).toBe('NOT_FOUND');
    await hide(owner.cookie, '  Annonce déguisée  ').expect(204);
    for (const tab of ['popular', 'recent', 'found']) expect((await list(`tab=${tab}&city=YAOUNDE`)).items.map((item) => item.id)).not.toContain(request.id);
    const seller = await world.sellerShop('hide', 'Page hide', 'YAOUNDE');
    const seen = (await http().get('/v1/seller/requests').set('Cookie', seller.owner.cookie).expect(200)).body.items as Array<{ id: string }>;
    expect(seen.map((item) => item.id)).not.toContain(request.id);
    const [entry] = await prisma.auditEntry.findMany({ where: { subjectType: 'BookRequest', subjectId: request.id } });
    expect(entry).toMatchObject({ action: 'REQUEST_HIDDEN', actorId: owner.id, reason: 'Annonce déguisée' });
    // Hidden twice: one entry; an unknown request: 404.
    await hide(owner.cookie, 'Encore').expect(204);
    expect(await prisma.auditEntry.count({ where: { subjectType: 'BookRequest', subjectId: request.id } })).toBe(1);
    expect((await http().post(`/v1/admin/requests/${randomUUID()}/hide`).set('Cookie', owner.cookie).send({ reason: 'Hors sujet' }).expect(404)).body.error.code).toBe('REQUEST_NOT_FOUND');
    await prisma.auditEntry.deleteMany({ where: { subjectType: 'BookRequest', subjectId: request.id } });
  });

  it('details with contact refused, no row', async () => {
    const aicha = await world.reader('aicha-guard');
    const res = await post(aicha.cookie, { title: 'Ville cruelle', city: 'YAOUNDE', details: 'contact : wa.me/237677123456' }).expect(400);
    expect(rulesOf(res.body, 'details')).toEqual(['TEXT_CONTAINS_LINK']);
    expect(rulesOf((await post(aicha.cookie, { title: 'Ville cruelle', city: 'YAOUNDE', author: 'Appelez le 6 77 12 34 56' }).expect(400)).body, 'author')).toEqual(['TEXT_CONTAINS_PHONE']);
    // Years and tome numbers stay allowed.
    await post(aicha.cookie, { title: 'Ville cruelle', city: 'YAOUNDE', details: 'Édition 1954, tome 2' }).expect(201);
    expect(await prisma.bookRequest.count({ where: { userId: aicha.id } })).toBe(1);
  });

  it('pages with a cursor, never repeating a row', async () => {
    const aicha = await world.reader('aicha-pages');
    for (let i = 1; i <= 7; i++) await post(aicha.cookie, { title: `Page demande ${i}`, city: 'KRIBI' }).expect(201);
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page = await list(`tab=recent&city=KRIBI&limit=3${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      seen.push(...page.items.map((item) => item.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen).toHaveLength(new Set(seen).size);
    expect(seen.length).toBeGreaterThanOrEqual(7);
    expect((await http().get('/v1/requests?tab=recent&cursor=garbage').expect(400)).body.error.code).toBe('INVALID_CURSOR');
    expect((await http().get('/v1/requests?tab=nope').expect(400)).body.error.code).toBe('VALIDATION_FAILED');
  });
});
