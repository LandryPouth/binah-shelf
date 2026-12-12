import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import type { Role as UserRole } from '../src/generated/prisma/enums.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

/** Everything this file creates starts with this prefix and is deleted by it. */
const PREFIX = 'e2e-contact-guard-';
const PASS = 'lecture8';
const PROOF = process.env.EDGE_PROXY_SECRET!;

let ipCount = 0;
/** One client address per test: the file stays under the per-client limit. */
const nextIp = () => `10.43.${Math.floor(++ipCount / 250)}.${ipCount % 250}`;

function cookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown;
  const all = Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  return all.map((c) => c.split(';')[0]).join('; ');
}

const PHONE = 'Très bon état, appelez le 6 99 12 34 56';
const BOOK_NUMBERS = 'ISBN 978-2-07-036822-8, 2e édition 2019, 352 pages, 12 000 F';

/** The `rules` the 400 names for `field` (`details: [{ field, rules }]`). */
const rulesOf = (res: request.Response, field: string) =>
  ((res.body.error?.details ?? []) as { field: string; rules: string[] }[]).filter((d) => d.field === field).flatMap((d) => d.rules);

describe('no phone, link, email or HTML in a seller’s texts (story 14-02)', () => {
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
      put: (url: string) => at(agent.put(url)),
    };
  };

  async function account(label: string, role: UserRole = 'READER') {
    const email = `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
    const res = await http().post('/v1/auth/register').send({ name: label, email, password: PASS }).expect(201);
    const user = await prisma.user.update({ where: { email }, data: { role }, select: { id: true } });
    return { id: user.id, cookie: cookieHeader(res) };
  }

  /** A SELLER owning an approved shop with a complete profile. */
  async function seller(label: string) {
    const who = await account(label, 'SELLER');
    const store = await prisma.store.create({
      data: {
        slug: `${PREFIX}${label}-${randomUUID().slice(0, 8)}`,
        name: `Boutique ${label}`,
        tagline: 'Librairie de quartier',
        city: 'YAOUNDE',
        district: 'Bastos',
        address: 'Rue 1.839, en face de la pharmacie',
        specialities: ['JEUNESSE'],
        activityType: 'SHOP_WITH_PREMISES',
        ownerId: who.id,
        status: 'APPROVED',
        reviewedAt: new Date(),
        reviewedById: who.id,
      },
    });
    return { ...who, store };
  }

  /** A draft copy (no photo needed) of a new book, with `extra` fields. */
  const draft = (extra: Record<string, unknown> = {}) => ({
    book: { title: `${PREFIX}Ville cruelle ${randomUUID().slice(0, 6)}`, author: 'Eza Boto' },
    condition: 'GOOD',
    priceXaf: 2500,
    publish: false,
    ...extra,
  });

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
    const users = await prisma.user.findMany({ where: { email: { startsWith: PREFIX } }, select: { id: true } });
    const userIds = users.map((u) => u.id);
    const stores = await prisma.store.findMany({ where: { ownerId: { in: userIds } }, select: { id: true } });
    const storeIds = stores.map((s) => s.id);
    const listings = await prisma.listing.findMany({ where: { storeId: { in: storeIds } }, select: { bookId: true } });
    await prisma.listing.deleteMany({ where: { storeId: { in: storeIds } } });
    await prisma.book.deleteMany({ where: { id: { in: listings.map((l) => l.bookId) } } });
    await prisma.auditEntry.deleteMany({ where: { subjectId: { in: [...storeIds, ...userIds] } } });
    await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  it('listing description with a phone: 400 TEXT_CONTAINS_PHONE on create and on update, nothing saved', async () => {
    const me = await seller('listing');
    const refused = await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(draft({ description: PHONE })).expect(400);
    expect(refused.body.error.code).toBe('VALIDATION_FAILED');
    expect(rulesOf(refused, 'description')).toEqual(['TEXT_CONTAINS_PHONE']);
    expect(await prisma.listing.count({ where: { storeId: me.store.id } })).toBe(0);

    const created = await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(draft({ description: 'Coin corné' })).expect(201);
    const update = await http().patch(`/v1/seller/listings/${created.body.id}`).set('Cookie', me.cookie).send({ description: PHONE }).expect(400);
    expect(rulesOf(update, 'description')).toEqual(['TEXT_CONTAINS_PHONE']);
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: created.body.id } })).description).toBe('Coin corné');

    // Each reason has its own rule.
    for (const [text, rule] of [
      ['voir wa.me/237699123456', 'TEXT_CONTAINS_LINK'],
      ['page237@gmail.com', 'TEXT_CONTAINS_EMAIL'],
      ['<b>promo</b>', 'TEXT_CONTAINS_HTML'],
    ] as const) {
      const res = await http().patch(`/v1/seller/listings/${created.body.id}`).set('Cookie', me.cookie).send({ description: text }).expect(400);
      expect(rulesOf(res, 'description')).toEqual([rule]);
    }
  });

  it('a description saved before the guard is kept: the copy is still edited when it is not sent', async () => {
    const me = await seller('legacy');
    const created = await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(draft()).expect(201);
    await prisma.listing.update({ where: { id: created.body.id }, data: { description: PHONE } });
    await http().patch(`/v1/seller/listings/${created.body.id}`).set('Cookie', me.cookie).send({ priceXaf: 3000 }).expect(200);
    const saved = await prisma.listing.findUniqueOrThrow({ where: { id: created.body.id } });
    expect(saved).toMatchObject({ priceXaf: 3000, description: PHONE });
  });

  it('the numbers a book is described with are accepted', async () => {
    const me = await seller('numbers');
    const res = await http().post('/v1/seller/listings').set('Cookie', me.cookie).send(draft({ description: BOOK_NUMBERS })).expect(201);
    expect(res.body.description).toBe(BOOK_NUMBERS);
  });

  it('storefront texts: each reason refused with its own code, book numbers and hours accepted', async () => {
    const me = await seller('storefront');
    const publish = (changes: Record<string, unknown>) => http().patch('/v1/seller/store').set('Cookie', me.cookie).send({ changes });
    for (const [text, rule] of [
      ['wa.me/237699123456', 'TEXT_CONTAINS_LINK'],
      ['www.page237.cm', 'TEXT_CONTAINS_LINK'],
      ['page237@gmail.com', 'TEXT_CONTAINS_EMAIL'],
      ['<b>promo</b>', 'TEXT_CONTAINS_HTML'],
      ['Appelez le 6 99 12 34 56', 'TEXT_CONTAINS_PHONE'],
    ] as const) {
      const res = await publish({ about: `Nos livres.\n${text}` }).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
      expect(rulesOf(res, 'changes.about')).toEqual([rule]);
    }
    expect(rulesOf(await publish({ tagline: 'Appelez le 699 12 34 56' }).expect(400), 'changes.tagline')).toEqual(['TEXT_CONTAINS_PHONE']);
    expect(rulesOf(await publish({ hours: 'Infos : www.page237.cm' }).expect(400), 'changes.hours')).toEqual(['TEXT_CONTAINS_LINK']);
    expect((await prisma.store.findUniqueOrThrow({ where: { id: me.store.id } })).about).toBeNull();

    // The address and district are free: a street holds numbers.
    await publish({ about: `Rééditions de 1998 à 2019.\n${BOOK_NUMBERS}`, hours: 'Lun-Sam 08.00-19.00', address: 'BP 12345 Yaoundé, rue 1.839' }).expect(200);
    expect(await prisma.store.findUniqueOrThrow({ where: { id: me.store.id } })).toMatchObject({ hours: 'Lun-Sam 08.00-19.00' });
  });

  it('the pickup note, shown on every book page, and the pause note are guarded (review round 1)', async () => {
    const me = await seller('pickup');
    const pickup = (note: string) =>
      http().put('/v1/seller/delivery/pickup').set('Cookie', me.cookie).send({ note, hours: [{ weekday: 1, opensAt: 480, closesAt: 1140 }] });
    expect(rulesOf(await pickup('appelez le 699 12 34 56 avant de venir').expect(400), 'note')).toEqual(['TEXT_CONTAINS_PHONE']);
    expect(rulesOf(await pickup('voir linktr.ee/page237').expect(400), 'note')).toEqual(['TEXT_CONTAINS_LINK']);
    const pause = (note: string) =>
      http().put('/v1/seller/delivery/pause').set('Cookie', me.cookie).send({ pause: { from: '2099-01-01', until: '2099-01-02', note } });
    expect(rulesOf(await pause('WhatsApp 6 77 12 34 56').expect(400), 'pause.note')).toEqual(['TEXT_CONTAINS_PHONE']);
    // A plain note, and one with a date, are accepted.
    await pickup('en face de la pharmacie, à l’étage, fermé le 24/12/2026').expect(200);
  });

  it('the application’s tagline, which becomes the storefront’s, is guarded too', async () => {
    const me = await account('applicant');
    const res = await http()
      .post('/v1/shop-application')
      .set('Cookie', me.cookie)
      .send({ name: `${PREFIX}Boutique ${randomUUID().slice(0, 6)}`, tagline: 'WhatsApp 6 77 12 34 56' })
      .expect(400);
    expect(rulesOf(res, 'tagline')).toEqual(['TEXT_CONTAINS_PHONE']);
  });
});
