import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import {
  type MailMessage,
  MailSender,
} from '../src/common/mail/mail-sender.js';
import type {
  ListingStatus,
  StoreStatus,
} from '../src/generated/prisma/enums.js';
import type { UserRole } from '../src/identity/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cookieHeader } from './identity/account-email-helpers.js';
import { createWork } from './fixtures/works.js';
import { proveSecondFactor } from './fixtures/second-factor.js';
import { TERMS_VERSION } from '../src/identity/public/index.js';

/** This file's own prefix: users, shops and books it creates start with it and are deleted by it. */
const PREFIX = 'e2e-report-';
const PASS = 'lecture8';
const email = (label: string) =>
  `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
const word = () =>
  Array.from({ length: 8 }, () =>
    String.fromCharCode(97 + Math.floor(Math.random() * 26)),
  ).join('');
const REMOVAL_REASON = 'photos d’un autre exemplaire';

/** No account email leaves the test. */
class SilentMail extends MailSender {
  send(_message: MailMessage): Promise<void> {
    return Promise.resolve();
  }
}

type Account = { id: string; cookie: string };
type Row = {
  listingId: string;
  status: string;
  title: string;
  shopName: string;
  count: number;
  reasons: Array<{ reason: string; count: number }>;
  notes: Array<{ reason: string; note: string; reporter: string | null }>;
  since: string;
  lastAt: string;
};

describe('report a copy (story 10-05): a reader reports, the owner removes or dismisses', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  let admin: Account;

  async function account(
    label: string,
    role: UserRole = 'READER',
    name = `Aïcha ${label}`,
  ): Promise<Account> {
    const address = email(label);
    const res = await http()
      .post('/v1/auth/register')
      .send({ name, email: address, password: PASS, acceptTerms: true, termsVersion: TERMS_VERSION })
      .expect(201);
    const user = await prisma.user.update({
      where: { email: address },
      data: { role, emailVerifiedAt: new Date() },
    });
    if (role === 'ADMIN') await proveSecondFactor(prisma, user.id);
    return { id: user.id, cookie: cookieHeader(res) };
  }

  /** A SELLER owning a shop (approved unless said), signed in. */
  async function seller(
    label: string,
    status: StoreStatus = 'APPROVED',
  ): Promise<{ who: Account; shopId: string }> {
    const who = await account(label, 'SELLER');
    const shop = await prisma.store.create({
      data: {
        slug: `${PREFIX}${label}-${randomUUID().slice(0, 8)}`,
        name: `Feuillets ${word()}`,
        district: 'Bastos',
        ownerId: who.id,
        status,
        suspendedAt: status === 'SUSPENDED' ? new Date() : null,
        reviewedAt: new Date(),
        reviewedById: admin.id,
      },
      select: { id: true },
    });
    return { who, shopId: shop.id };
  }

  /** A copy of « Ville cruelle » at `storeId`. */
  async function copy(
    storeId: string,
    status: ListingStatus = 'PUBLISHED',
  ): Promise<string> {
    const book = await createWork(prisma, {
      slug: `${PREFIX}${randomUUID().slice(0, 8)}`,
      title: `Ville cruelle ${word()}`,
      author: 'Mongo Beti',
    });
    const listing = await prisma.listing.create({
      data: {
        bookId: book.id,
        editionId: book.editionId,
        storeId,
        priceXaf: 4300,
        condition: 'GOOD',
        quantity: 2,
        status,
        publishedAt: status === 'DRAFT' ? null : new Date(),
      },
    });
    return listing.id;
  }

  const report = (
    who: Account | null,
    listingId: string,
    body: Record<string, unknown> = { reason: 'OTHER_COPY_PHOTOS' },
  ) => {
    const req = http().post(`/v1/listings/${listingId}/reports`);
    return (who ? req.set('Cookie', who.cookie) : req).send(body);
  };
  const queue = async (who: Account = admin) =>
    (
      await http()
        .get('/v1/admin/reports')
        .set('Cookie', who.cookie)
        .expect(200)
    ).body.items as Row[];
  const rowOf = async (listingId: string) =>
    (await queue()).find((row) => row.listingId === listingId);
  const removeReported = (
    who: Account | null,
    listingId: string,
    reason: unknown = REMOVAL_REASON,
  ) => {
    const req = http().post(`/v1/admin/reports/${listingId}/remove`);
    return (who ? req.set('Cookie', who.cookie) : req).send({ reason });
  };
  const dismiss = (who: Account | null, listingId: string) => {
    const req = http().post(`/v1/admin/reports/${listingId}/dismiss`);
    return (who ? req.set('Cookie', who.cookie) : req).send({});
  };
  const rows = (listingId: string) =>
    prisma.listingReport.findMany({
      where: { listingId },
      orderBy: { createdAt: 'asc' },
    });
  const lines = (listingId: string, action: string) =>
    prisma.auditEntry.findMany({ where: { subjectId: listingId, action } });
  const code = (res: request.Response) =>
    (res.body as { error: { code: string } }).error.code;

  async function cleanUp(): Promise<void> {
    const users = await prisma.user.findMany({
      where: { email: { startsWith: PREFIX } },
      select: { id: true },
    });
    const userIds = users.map((u) => u.id);
    const shops = await prisma.store.findMany({
      where: { slug: { startsWith: PREFIX } },
      select: { id: true },
    });
    const shopIds = shops.map((s) => s.id);
    const books = await prisma.book.findMany({
      where: { slug: { startsWith: PREFIX } },
      select: { id: true },
    });
    const listings = await prisma.listing.findMany({
      where: { storeId: { in: shopIds } },
      select: { id: true },
    });
    await prisma.auditEntry.deleteMany({
      where: {
        OR: [
          { subjectId: { in: listings.map((l) => l.id) } },
          { actorId: { in: userIds } },
        ],
      },
    });
    // Reports go with their copies (cascade).
    await prisma.listing.deleteMany({ where: { storeId: { in: shopIds } } });
    await prisma.bookEdition.deleteMany({
      where: { bookId: { in: books.map((b) => b.id) } },
    });
    await prisma.book.deleteMany({
      where: { id: { in: books.map((b) => b.id) } },
    });
    await prisma.store.deleteMany({ where: { id: { in: shopIds } } });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailSender)
      .useValue(new SilentMail())
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    await cleanUp();
    admin = await account('admin', 'ADMIN');
  });

  afterAll(async () => {
    await cleanUp();
    await app.close();
  });

  it('criterion 1: reader reports a copy once — 201, one open report; again 200 with the same id, no second row', async () => {
    const { shopId } = await seller('once');
    const id = await copy(shopId);
    const aicha = await account('aicha');

    const first = await report(aicha, id).expect(201);
    const again = await report(aicha, id, { reason: 'PIRATED' }).expect(200);
    expect(again.body).toEqual({ id: first.body.id });
    expect(await rows(id)).toEqual([
      expect.objectContaining({
        id: first.body.id,
        reporterId: aicha.id,
        reason: 'OTHER_COPY_PHOTOS',
        note: null,
        closedAt: null,
        outcome: null,
      }),
    ]);
    // An upper-case id is the same copy.
    await report(aicha, id.toUpperCase()).expect(200);
  });

  it('criterion 1: two reports at once by one reader make one row', async () => {
    const { shopId } = await seller('race');
    const id = await copy(shopId);
    const aicha = await account('race');
    const answers = await Promise.all(
      Array.from({ length: 4 }, () => report(aicha, id)),
    );
    expect(answers.map((res) => res.status).sort((a, b) => a - b)).toEqual([
      200, 200, 200, 201,
    ]);
    expect(new Set(answers.map((res) => res.body.id)).size).toBe(1);
    expect(await rows(id)).toHaveLength(1);
  });

  it('criterion 2: refuses a bad reason or note (400), a copy not on sale (404), the seller’s own copy (409); no row', async () => {
    const { who: owner, shopId } = await seller('refuse');
    const online = await copy(shopId);
    const aicha = await account('refuse');

    expect(
      code(await report(aicha, online, { reason: 'OTHER' }).expect(400)),
    ).toBe('VALIDATION_FAILED');
    expect(
      code(
        await report(aicha, online, { reason: 'OTHER', note: '   ' }).expect(
          400,
        ),
      ),
    ).toBe('VALIDATION_FAILED');
    expect(
      code(
        await report(aicha, online, {
          reason: 'PIRATED',
          note: 'x'.repeat(301),
        }).expect(400),
      ),
    ).toBe('VALIDATION_FAILED');
    expect(
      code(await report(aicha, online, { reason: 'SPAM' }).expect(400)),
    ).toBe('VALIDATION_FAILED');
    expect(
      code(
        await report(aicha, online, {
          reason: 'OTHER',
          note: 'caché‮texte',
        }).expect(400),
      ),
    ).toBe('VALIDATION_FAILED');
    expect(
      code(
        await report(aicha, online, {
          reason: 'PIRATED',
          reporterId: owner.id,
        }).expect(400),
      ),
    ).toBe('VALIDATION_FAILED');

    for (const status of ['DRAFT', 'WITHDRAWN', 'REMOVED'] as const)
      expect(
        code(await report(aicha, await copy(shopId, status)).expect(404)),
      ).toBe('LISTING_NOT_FOUND');
    const suspended = await seller('suspended', 'SUSPENDED');
    expect(
      code(await report(aicha, await copy(suspended.shopId)).expect(404)),
    ).toBe('LISTING_NOT_FOUND');
    const pending = await seller('pending', 'PENDING');
    expect(
      code(await report(aicha, await copy(pending.shopId)).expect(404)),
    ).toBe('LISTING_NOT_FOUND');
    expect(code(await report(aicha, randomUUID()).expect(404))).toBe(
      'LISTING_NOT_FOUND',
    );
    expect(code(await report(aicha, 'not-a-uuid').expect(404))).toBe(
      'LISTING_NOT_FOUND',
    );

    expect(code(await report(owner, online).expect(409))).toBe('OWN_LISTING');
    expect(await rows(online)).toEqual([]);

    // A note is kept as typed, trimmed: text only, never HTML.
    await report(aicha, online, {
      reason: 'OTHER',
      note: '  <b>Couverture</b>   d’une autre  édition ',
    }).expect(201);
    expect((await rows(online))[0]).toMatchObject({
      reason: 'OTHER',
      note: '<b>Couverture</b> d’une autre édition',
    });
  });

  it('criterion 2: the 11th report of a day is 429 RATE_LIMITED (perUserReport)', async () => {
    const saved = process.env.REPORT_ACCOUNT_LIMIT;
    delete process.env.REPORT_ACCOUNT_LIMIT;
    try {
      const { shopId } = await seller('quota');
      const busy = await account('quota');
      const ids = await Promise.all(
        Array.from({ length: 11 }, () => copy(shopId)),
      );
      for (const id of ids.slice(0, 10)) await report(busy, id).expect(201);
      const eleventh = await report(busy, ids[10]!).expect(429);
      expect(code(eleventh)).toBe('RATE_LIMITED');
      expect(eleventh.body.error.details).toEqual({ limit: 'perUserReport' });
      expect(await rows(ids[10]!)).toEqual([]);
    } finally {
      process.env.REPORT_ACCOUNT_LIMIT = saved;
    }
  });

  it('criterion 3: signed out, a post answers 401', async () => {
    const { shopId } = await seller('signedout');
    const id = await copy(shopId);
    expect(code(await report(null, id).expect(401))).toBe('UNAUTHENTICATED');
    expect(await rows(id)).toEqual([]);
  });

  it('criterion 4: queue groups reports by copy — one row, the count, the reasons with their counts, the notes with first name and initial', async () => {
    const { shopId } = await seller('group');
    const id = await copy(shopId);
    const quiet = await copy(shopId);
    const readers = [
      await account('g1', 'READER', 'Aïcha Ngono'),
      await account('g2', 'READER', 'Paul Biya Mbarga'),
      await account('g3', 'READER', 'Rose'),
    ];
    await report(readers[0]!, id, { reason: 'OTHER_COPY_PHOTOS' }).expect(201);
    await report(readers[1]!, id, {
      reason: 'MISLEADING_CONDITION',
      note: 'Pages manquantes',
    }).expect(201);
    await report(readers[2]!, id, {
      reason: 'OTHER_COPY_PHOTOS',
      note: 'Couverture d’une autre édition',
    }).expect(201);

    const row = await rowOf(id);
    expect(row).toMatchObject({
      listingId: id,
      status: 'PUBLISHED',
      count: 3,
      reasons: [
        { reason: 'OTHER_COPY_PHOTOS', count: 2 },
        { reason: 'MISLEADING_CONDITION', count: 1 },
      ],
      notes: [
        {
          reason: 'MISLEADING_CONDITION',
          note: 'Pages manquantes',
          reporter: 'Paul M.',
        },
        {
          reason: 'OTHER_COPY_PHOTOS',
          note: 'Couverture d’une autre édition',
          reporter: 'Rose',
        },
      ],
    });
    expect(row!.title).toMatch(/^Ville cruelle /);
    expect(Date.parse(row!.since)).toBeLessThanOrEqual(Date.parse(row!.lastAt));
    expect(await rowOf(quiet)).toBeUndefined();
    // Review round 2 (P3): `total` counts every copy with open reports, for the sentence and the chip.
    const body = (await http().get('/v1/admin/reports').set('Cookie', admin.cookie).expect(200)).body as { items: Row[]; total: number };
    const open = await prisma.listingReport.findMany({ where: { closedAt: null }, distinct: ['listingId'], select: { listingId: true } });
    expect(body.total).toBe(open.length);
    expect(body.total).toBeGreaterThanOrEqual(body.items.length);
    // No reporter's email or id in the row.
    expect(JSON.stringify(row)).not.toMatch(/@example\.com/);
    expect(JSON.stringify(row)).not.toContain(readers[0]!.id);
  });

  it('criterion 5: « Retirer » removes the copy (10-04) and closes its 3 reports REMOVED, in one go; the row leaves', async () => {
    const { shopId } = await seller('remove');
    const id = await copy(shopId);
    for (const label of ['r1', 'r2', 'r3'])
      await report(await account(label), id).expect(201);

    expect(code(await removeReported(admin, id, 'non').expect(400))).toBe(
      'VALIDATION_FAILED',
    );
    expect(
      (await prisma.listing.findUniqueOrThrow({ where: { id } })).status,
    ).toBe('PUBLISHED');

    expect((await removeReported(admin, id).expect(200)).body).toEqual({
      listingId: id,
      outcome: 'REMOVED',
      closed: 3,
    });
    expect(
      (await prisma.listing.findUniqueOrThrow({ where: { id } })).status,
    ).toBe('REMOVED');
    const closed = await rows(id);
    expect(closed).toHaveLength(3);
    for (const r of closed)
      expect(r).toMatchObject({
        outcome: 'REMOVED',
        closedById: admin.id,
        closedAt: expect.any(Date),
      });
    expect(await lines(id, 'LISTING_REMOVED')).toEqual([
      expect.objectContaining({ actorId: admin.id, reason: REMOVAL_REASON }),
    ]);
    expect(await rowOf(id)).toBeUndefined();
    // Done again: nothing open any more, nothing changes.
    expect(code(await removeReported(admin, id).expect(404))).toBe(
      'REPORT_NOT_FOUND',
    );
    expect(await lines(id, 'LISTING_REMOVED')).toHaveLength(1);
  });

  it('criterion 5: « Retirer » on a copy with no open report changes nothing (404 REPORT_NOT_FOUND, still on sale)', async () => {
    const { shopId } = await seller('noreport');
    const id = await copy(shopId);
    expect(code(await removeReported(admin, id).expect(404))).toBe(
      'REPORT_NOT_FOUND',
    );
    expect(
      (await prisma.listing.findUniqueOrThrow({ where: { id } })).status,
    ).toBe('PUBLISHED');
    expect(await lines(id, 'LISTING_REMOVED')).toEqual([]);
    expect(code(await removeReported(admin, randomUUID()).expect(404))).toBe(
      'LISTING_NOT_FOUND',
    );
  });

  it('review round 1 (P3): « Retirer » on a copy already REMOVED from « Catalogue » closes its reports with one REPORT_CLOSED_REMOVED line keeping the typed reason', async () => {
    const { shopId } = await seller('already');
    const id = await copy(shopId);
    await report(await account('already1'), id).expect(201);
    await report(await account('already2'), id).expect(201);
    // 10-04's « Catalogue » removes it first: its reports stay open.
    await http()
      .post(`/v1/admin/listings/${id}/remove`)
      .set('Cookie', admin.cookie)
      .send({ reason: 'retiré depuis le catalogue' })
      .expect(200);
    expect(await lines(id, 'LISTING_REMOVED')).toHaveLength(1);
    expect(await rowOf(id)).toMatchObject({ count: 2 });

    expect((await removeReported(admin, id).expect(200)).body).toEqual({
      listingId: id,
      outcome: 'REMOVED',
      closed: 2,
    });
    expect(
      (await prisma.listing.findUniqueOrThrow({ where: { id } })).status,
    ).toBe('REMOVED');
    for (const r of await rows(id))
      expect(r).toMatchObject({ outcome: 'REMOVED', closedById: admin.id });
    // 10-04 writes no second LISTING_REMOVED; the closure and its reason get their own line.
    expect(await lines(id, 'LISTING_REMOVED')).toHaveLength(1);
    expect(await lines(id, 'REPORT_CLOSED_REMOVED')).toEqual([
      expect.objectContaining({
        actorId: admin.id,
        subjectType: 'Listing',
        reason: REMOVAL_REASON,
        after: { reports: 2 },
      }),
    ]);
    expect(await rowOf(id)).toBeUndefined();
  });

  it('criterion 5: « Ignorer » closes the reports DISMISSED with one journal line; the copy stays online; a later report opens a new row', async () => {
    const { shopId } = await seller('dismiss');
    const id = await copy(shopId);
    const aicha = await account('dismiss1');
    await report(aicha, id).expect(201);
    await report(await account('dismiss2'), id, { reason: 'PIRATED' }).expect(
      201,
    );

    expect((await dismiss(admin, id).expect(200)).body).toEqual({
      listingId: id,
      outcome: 'DISMISSED',
      closed: 2,
    });
    expect(
      (await prisma.listing.findUniqueOrThrow({ where: { id } })).status,
    ).toBe('PUBLISHED');
    for (const r of await rows(id))
      expect(r).toMatchObject({ outcome: 'DISMISSED', closedById: admin.id });
    expect(await lines(id, 'REPORT_DISMISSED')).toEqual([
      expect.objectContaining({
        actorId: admin.id,
        subjectType: 'Listing',
        after: { reports: 2 },
      }),
    ]);
    expect(await rowOf(id)).toBeUndefined();
    expect(code(await dismiss(admin, id).expect(404))).toBe('REPORT_NOT_FOUND');
    expect(await lines(id, 'REPORT_DISMISSED')).toHaveLength(1);

    // Reported again later: a new row, by the same reader too.
    const again = await report(aicha, id).expect(201);
    expect(await rowOf(id)).toMatchObject({ count: 1 });
    expect(
      (await rows(id)).filter((r) => r.closedAt === null).map((r) => r.id),
    ).toEqual([again.body.id]);
  });

  it('edge: a copy its shop withdraws after the report stays in the queue, marked WITHDRAWN, until the owner closes it', async () => {
    const { shopId } = await seller('withdrawn');
    const id = await copy(shopId);
    await report(await account('withdrawn'), id).expect(201);
    await prisma.listing.update({
      where: { id },
      data: { status: 'WITHDRAWN' },
    });
    expect(await rowOf(id)).toMatchObject({ status: 'WITHDRAWN', count: 1 });
    await removeReported(admin, id).expect(200);
    expect(
      (await prisma.listing.findUniqueOrThrow({ where: { id } })).status,
    ).toBe('REMOVED');
  });

  it('criterion 6: reader and seller get 404 on the admin report routes (10-07), signed out too; an admin without the second factor 403', async () => {
    const { who: owner, shopId } = await seller('roles');
    const id = await copy(shopId);
    const aicha = await account('roles');
    await report(aicha, id).expect(201);
    for (const who of [aicha, owner, null]) {
      if (who)
        await http()
          .get('/v1/admin/reports')
          .set('Cookie', who.cookie)
          .expect(404);
      else await http().get('/v1/admin/reports').expect(404);
      await removeReported(who, id).expect(404);
      await dismiss(who, id).expect(404);
    }
    const unproved = await (async () => {
      const address = email('unproved');
      const res = await http()
        .post('/v1/auth/register')
        .send({ name: 'Admin Sans Code', email: address, password: PASS, acceptTerms: true, termsVersion: TERMS_VERSION })
        .expect(201);
      await prisma.user.update({
        where: { email: address },
        data: { role: 'ADMIN', emailVerifiedAt: new Date() },
      });
      return { cookie: cookieHeader(res) };
    })();
    expect(
      code(
        await http()
          .get('/v1/admin/reports')
          .set('Cookie', unproved.cookie)
          .expect(403),
      ),
    ).toBe('SECOND_FACTOR_REQUIRED');
    expect(code(await dismiss(unproved as Account, id).expect(403))).toBe(
      'SECOND_FACTOR_REQUIRED',
    );
    // Nothing closed by any of them.
    expect((await rows(id)).every((r) => r.closedAt === null)).toBe(true);
  });

  it('account deletion: the reporter is detached, the report stays (shown without a name)', async () => {
    const { shopId } = await seller('deletion');
    const id = await copy(shopId);
    const leaving = await account('leaving', 'READER', 'Jeanne Leaving');
    await report(leaving, id, {
      reason: 'OTHER',
      note: 'Exemplaire abîmé',
    }).expect(201);
    await http()
      .delete('/v1/me')
      .set('Cookie', leaving.cookie)
      .send({ confirmation: 'SUPPRIMER', current: PASS })
      .expect(204);
    expect(await rows(id)).toEqual([
      expect.objectContaining({
        reporterId: null,
        note: 'Exemplaire abîmé',
        closedAt: null,
      }),
    ]);
    expect(await rowOf(id)).toMatchObject({
      count: 1,
      notes: [{ reason: 'OTHER', note: 'Exemplaire abîmé', reporter: null }],
    });
  });
});
