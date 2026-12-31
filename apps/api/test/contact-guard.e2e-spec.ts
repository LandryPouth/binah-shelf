import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import type { Role as UserRole } from '../src/generated/prisma/enums.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { TERMS_VERSION } from '../src/identity/public/index.js';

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
    const res = await http().post('/v1/auth/register').send({ name: label, email, password: PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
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

    // A street, a lot and a PO box hold numbers: the address accepts them.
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

  it('delivery-zone district names, shown on every book page, are guarded one by one (review round 2)', async () => {
    const me = await seller('zones');
    const zones = (districts: string[]) =>
      http()
        .put('/v1/seller/delivery/zones')
        .set('Cookie', me.cookie)
        .send({ zones: [{ districts, restOfCity: false, city: 'YAOUNDE', delay: 'NEXT_DAY', feeXaf: 1000 }] });
    expect(rulesOf(await zones(['Nlongkak', 'Bastos 699 12 34 56']).expect(400), 'zones.0.districts')).toEqual(['TEXT_CONTAINS_PHONE']);
    expect(rulesOf(await zones(['wa.me/237699']).expect(400), 'zones.0.districts')).toEqual(['TEXT_CONTAINS_LINK']);
    // Plain district names, numbered ones included, are accepted.
    await zones(['Bastos', 'Mvog-Ada', 'Nkolbisson 2']).expect(200);
  });

  it('book title, author and publisher hold no contact detail; the numbers of a book pass (owner, 12/12/2026)', async () => {
    const me = await seller('bookfields');
    const create = (book: Record<string, unknown>) =>
      http()
        .post('/v1/seller/listings')
        .set('Cookie', me.cookie)
        .send(draft({ book: { title: `${PREFIX}Ville cruelle ${randomUUID().slice(0, 6)}`, author: 'Eza Boto', ...book } }));
    expect(rulesOf(await create({ title: 'Ville cruelle, WhatsApp 699 12 34 56' }).expect(400), 'book.title')).toEqual(['TEXT_CONTAINS_PHONE']);
    expect(rulesOf(await create({ author: 'Eza Boto, page237@gmail.com' }).expect(400), 'book.author')).toEqual(['TEXT_CONTAINS_EMAIL']);
    expect(rulesOf(await create({ publisher: 'voir editions-beti.cm' }).expect(400), 'book.publisher')).toEqual(['TEXT_CONTAINS_LINK']);
    expect(await prisma.listing.count({ where: { storeId: me.store.id } })).toBe(0);
    await create({ title: `${PREFIX}Les 1001 nuits, tome 2 ${randomUUID().slice(0, 6)}`, author: 'Victor Hugo (1802-1885)', publisher: 'Éditions CLÉ, Yaoundé, 1975' }).expect(201);
  });

  it('the shop name refuses phones and emails, a domain-like name stays; the address gets the full guard (owner, 12/12/2026)', async () => {
    const me = await seller('nameaddress');
    const publish = (changes: Record<string, unknown>) => http().patch('/v1/seller/store').set('Cookie', me.cookie).send({ changes });
    expect(rulesOf(await publish({ name: 'Page 237 · 699 12 34 56' }).expect(400), 'changes.name')).toEqual(['TEXT_CONTAINS_PHONE']);
    expect(rulesOf(await publish({ name: 'Librairie contact@page237.cm' }).expect(400), 'changes.name')).toEqual(['TEXT_CONTAINS_EMAIL']);
    expect(rulesOf(await publish({ address: 'Akwa, appelez 677 12 34 56 au portail' }).expect(400), 'changes.address')).toEqual(['TEXT_CONTAINS_PHONE']);
    expect(rulesOf(await publish({ address: 'Bastos, voir wa.me/237677' }).expect(400), 'changes.address')).toEqual(['TEXT_CONTAINS_LINK']);
    await publish({ name: 'Librairie.cm', address: 'Lot 245, Cité SIC, Bonamoussadi, BP 8023 Douala' }).expect(200);
    expect(await prisma.store.findUniqueOrThrow({ where: { id: me.store.id } })).toMatchObject({ name: 'Librairie.cm', address: 'Lot 245, Cité SIC, Bonamoussadi, BP 8023 Douala' });

    // The application's name and address become the storefront's: the same rules.
    const applicant = await account('applicantnames');
    const res = await http()
      .post('/v1/shop-application')
      .set('Cookie', applicant.cookie)
      .send({ name: 'Librairie 6 77 12 34 56', address: 'Akwa, écrivez à page237@gmail.com' })
      .expect(400);
    expect(rulesOf(res, 'name')).toEqual(['TEXT_CONTAINS_PHONE']);
    expect(rulesOf(res, 'address')).toEqual(['TEXT_CONTAINS_EMAIL']);
  });

  it('the shop district, shown on every book card and the shops list, gets the full guard (review round 3)', async () => {
    const me = await seller('district');
    const publish = (changes: Record<string, unknown>) => http().patch('/v1/seller/store').set('Cookie', me.cookie).send({ changes });
    expect(rulesOf(await publish({ district: 'Bastos 699 12 34 56' }).expect(400), 'changes.district')).toEqual(['TEXT_CONTAINS_PHONE']);
    expect(rulesOf(await publish({ district: 'Bastos, voir monsite.cm' }).expect(400), 'changes.district')).toEqual(['TEXT_CONTAINS_LINK']);
    expect(await prisma.store.findUniqueOrThrow({ where: { id: me.store.id } })).not.toMatchObject({ district: 'Bastos 699 12 34 56' });
    await publish({ district: 'Mvog-Ada, carrefour 3' }).expect(200);
    expect(await prisma.store.findUniqueOrThrow({ where: { id: me.store.id } })).toMatchObject({ district: 'Mvog-Ada, carrefour 3' });

    // The application's district becomes the storefront's: the same rule, on create and on update.
    const applicant = await account('applicantdistrict');
    const res = await http()
      .post('/v1/shop-application')
      .set('Cookie', applicant.cookie)
      .send({ name: `${PREFIX}Boutique ${randomUUID().slice(0, 6)}`, district: 'Akwa page237 arobase gmail' })
      .expect(400);
    expect(rulesOf(res, 'district')).toEqual(['TEXT_CONTAINS_EMAIL']);
    // The body is validated before the draft is looked up: refused whether a draft exists or not.
    const update = await http().patch('/v1/shop-application').set('Cookie', applicant.cookie).send({ district: 'Akwa (699) - (12) - (34) - (56)' }).expect(400);
    expect(rulesOf(update, 'district')).toEqual(['TEXT_CONTAINS_PHONE']);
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
