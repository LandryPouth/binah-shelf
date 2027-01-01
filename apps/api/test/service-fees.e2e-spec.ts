import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { MailSender } from '../src/common/mail/mail-sender.js';
import { OrderPayments } from '../src/orders/public/index.js';
import { PAYMENT_PROVIDER, type PaymentProvider } from '../src/payments/public/index.js';
import { Pricing, type Rates } from '../src/pricing/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cartKeyOfView, cartWorld } from './fixtures/cart-world.js';
import { expectLedger, forgetLedger } from './fixtures/ledger-world.js';
import { FakeMailSender } from './identity/account-email-helpers.js';

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'service-fees-e2e-';
const PAYER = '671731430';

/** 10 % + 3 %, all on the reader: N1 of the spec's table. */
const N1: Rates = { commissionRateBps: 1000, providerFeeBps: 300, buyerShareBps: 10_000 };
const HALF: Rates = { ...N1, buyerShareBps: 5000 };
/** 10 % + 1 %: 1 430 F on 13 000 F. */
const CHEAPER: Rates = { ...N1, providerFeeBps: 100 };

describe('service fees on the order (story 08-03)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let payments: OrderPayments;
  let provider: PaymentProvider;
  /** `Pricing`, its rates changed by the test (story 08-12 will read them from the database). */
  let rates: Rates = N1;
  /** What the next read of the rates waits on, once: see `holdNextOrder`. */
  let gate: (() => Promise<void>) | undefined;
  /** Lets a held order go: by the test, or after it when an expectation failed first. */
  let letGo = () => {};
  const pricing = {
    current: async () => {
      const read = { ...rates };
      await gate?.();
      return read;
    },
  };
  const mail = new FakeMailSender();
  const world = cartWorld(PREFIX, () => app, () => prisma);
  const { http } = world;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(Pricing).useValue(pricing).overrideProvider(MailSender).useValue(mail).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    payments = app.get(OrderPayments);
    provider = app.get<PaymentProvider>(PAYMENT_PROVIDER);
  });

  afterEach(() => {
    rates = N1;
    gate = undefined;
    letGo();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    const mine = { order: { store: { slug: { startsWith: PREFIX } } } };
    const orders = await prisma.order.findMany({ where: mine.order, select: { id: true } });
    // The ledger refuses a DELETE: its rows go first, with its triggers off (story 08-04).
    await forgetLedger(prisma, orders.map((o) => o.id));
    await prisma.providerOperation.deleteMany({ where: { intent: mine } });
    await prisma.paymentIntent.deleteMany({ where: mine });
    await prisma.auditEntry.deleteMany({ where: { subjectType: 'Order', subjectId: { in: orders.map((o) => o.id) } } });
    await world.cleanUp();
    await app.close();
  });

  /** An approved shop with a seller, delivering in Bastos for 1 000 F. */
  async function sellerShop(label: string) {
    const owner = await world.reader(`owner-${label}`);
    await prisma.user.update({ where: { id: owner.id }, data: { role: 'SELLER', emailVerifiedAt: new Date() } });
    const shop = await world.shop('Page 237');
    await prisma.store.update({ where: { id: shop.id }, data: { ownerId: owner.id, reviewedAt: new Date(), reviewedById: owner.id } });
    await prisma.deliveryZone.create({ data: { storeId: shop.id, position: 0, city: 'YAOUNDE', districts: ['Bastos'], restOfCity: false, delay: 'NEXT_DAY', feeXaf: 1000 } });
    return { owner, shop };
  }

  type Lines = Array<[price: number, quantity: number]>;
  /** Aïcha with `lines` (price, quantity) of a new shop in her cart; 13 000 F of books by default. */
  async function aicha(label: string, lines: Lines = [[7500, 1], [5500, 1]]) {
    const seller = await sellerShop(label);
    const reader = await world.reader(label);
    for (const [price, quantity] of lines) {
      const copy = await world.copy(seller.shop.id, quantity, price);
      await http().put(`/v1/cart/items/${copy.id}`).set('Cookie', reader.cookie).send({ quantity }).expect(200);
    }
    return { ...seller, reader };
  }

  const checkout = async (cookie: string) => (await http().get('/v1/checkout').set('Cookie', cookie).expect(200)).body;

  /** The body `/checkout` sends for a delivery to Bastos: what the page shows now, `extra` over it. */
  async function bodyOf(cookie: string, extra: Record<string, unknown> = {}) {
    const view = await checkout(cookie);
    return {
      idempotencyKey: randomUUID(),
      mode: 'SELLER_DELIVERY',
      zoneId: view.options.zones[0].id,
      feeXaf: 1000,
      booksXaf: view.cart.booksXaf,
      cartKey: cartKeyOfView(view.cart),
      serviceFeeXaf: view.cart.serviceFeeXaf,
      acceptTerms: true,
      address: { name: 'Aïcha N.', phone: '6 90 12 34 56', district: 'Bastos', addressLine: 'Rue 1.839' },
      ...extra,
    };
  }
  const post = (cookie: string, body: object) => http().post('/v1/orders').set('Cookie', cookie).send(body);
  const place = async (cookie: string, extra: Record<string, unknown> = {}) => (await post(cookie, await bodyOf(cookie, extra)).expect(201)).body;
  const rowOf = (ref: string) => prisma.order.findUniqueOrThrow({ where: { ref } });
  const nothingWritten = async (readerId: string) => {
    expect(await prisma.order.count({ where: { buyerId: readerId } })).toBe(0);
    expect(await prisma.deliveryAddress.count({ where: { userId: readerId } })).toBe(0);
  };
  const held = (storeId: string) => prisma.stockReservation.count({ where: { storeId, status: 'ACTIVE' } });
  const read = async (cookie: string, ref: string) => (await http().get(`/v1/orders/${ref}`).set('Cookie', cookie).expect(200)).body;
  const pay = (cookie: string, ref: string) => http().post(`/v1/orders/${ref}/payments`).set('Cookie', cookie).send({ operator: 'MTN', msisdn: PAYER }).expect(202);
  const parcel = async (cookie: string, ref: string) => (await http().get(`/v1/seller/orders/${ref}`).set('Cookie', cookie).expect(200)).body;
  const parcelRow = async (cookie: string) => (await http().get('/v1/seller/orders').set('Cookie', cookie).expect(200)).body.toAccept[0];

  /** Holds the next order inside its transaction, under the cart's lock, its rates read, until `release`. */
  function holdNextOrder() {
    let entered = () => {};
    const inside = new Promise<void>((resolve) => (entered = resolve));
    const released = new Promise<void>((resolve) => (letGo = resolve));
    gate = () => {
      gate = undefined;
      entered();
      return released;
    };
    return { inside, release: () => letGo() };
  }
  /** Until `n` connections of this database wait on a lock: the other calls are really queued. */
  const queued = (n: number) =>
    vi.waitFor(async () => {
      const [row] = await prisma.$queryRaw<[{ n: number }]>`SELECT count(*)::int AS "n" FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`;
      expect(row.n).toBe(n);
    }, { timeout: 4000 });

  it('AC 2: 10 % + 3 % on 13 000 F delivered for 1 000 F: the order holds the rates and fees, and the payment asks 15 690 F', async () => {
    const { reader, owner } = await aicha('n1');
    const cart = (await http().get('/v1/cart').set('Cookie', reader.cookie).expect(200)).body;
    expect(cart).toMatchObject({ booksXaf: 13_000, serviceFeeXaf: 1690, totalBeforeDeliveryXaf: 14_690 });
    expect((await checkout(reader.cookie)).cart).toMatchObject({ serviceFeeXaf: 1690, totalBeforeDeliveryXaf: 14_690 });

    const order = await place(reader.cookie);
    expect(order).toMatchObject({ booksXaf: 13_000, deliveryFeeXaf: 1000, serviceFeeXaf: 1690, totalXaf: 15_690 });
    expect(await rowOf(order.ref)).toMatchObject({ commissionRateBps: 1000, providerFeeBps: 300, buyerShareBps: 10_000, buyerFeeXaf: 1690, shopFeeXaf: 0, booksXaf: 13_000, deliveryFeeXaf: 1000, totalXaf: 15_690 });
    // The shop's part never reaches a reader.
    const list = (await http().get('/v1/orders').set('Cookie', reader.cookie).expect(200)).body;
    expect(list.items[0].totalXaf).toBe(15_690);
    expect(JSON.stringify([order, list])).not.toMatch(/shopFee|buyerFee|buyerShare|providerFee/);

    const sent = vi.spyOn(provider, 'collect');
    expect((await pay(reader.cookie, order.ref)).body.amountXaf).toBe(15_690);
    expect(sent.mock.calls[0]![0]).toMatchObject({ amountXaf: 15_690 });

    const { id } = await rowOf(order.ref);
    expect((await payments.markPaid(id)).ok).toBe(true);
    expect((await parcel(owner.cookie, order.ref)).money).toEqual({ booksXaf: 13_000, deliveryFeeXaf: 1000, shopFeeXaf: 0, payoutXaf: 14_000 });
    const row = await parcelRow(owner.cookie);
    expect(row.payoutXaf).toBe(14_000);
    expect(row).not.toHaveProperty('totalXaf');
  });

  it('AC 3: the reader pays half: she reads 845 F and 14 845 F, the shop 13 155 F', async () => {
    rates = HALF;
    const { reader, owner } = await aicha('n2');
    const order = await place(reader.cookie);
    expect(order).toMatchObject({ serviceFeeXaf: 845, totalXaf: 14_845 });
    expect(await rowOf(order.ref)).toMatchObject({ buyerShareBps: 5000, buyerFeeXaf: 845, shopFeeXaf: 845, totalXaf: 14_845 });
    const { id } = await rowOf(order.ref);
    expect((await payments.markPaid(id)).ok).toBe(true);
    expect((await parcel(owner.cookie, order.ref)).money).toEqual({ booksXaf: 13_000, deliveryFeeXaf: 1000, shopFeeXaf: 845, payoutXaf: 13_155 });
    expect((await parcelRow(owner.cookie)).payoutXaf).toBe(13_155);
    // Her new-order email: what she receives, never the reader's 14 845 F.
    const { email } = await prisma.user.findUniqueOrThrow({ where: { id: owner.id }, select: { email: true } });
    const newOrder = () => mail.to(email).filter((m) => m.subject.startsWith('Nouvelle commande '));
    await vi.waitFor(() => expect(newOrder()).toHaveLength(1));
    expect(newOrder()[0]!.subject).toContain('13 155 F pour vous');
    expect(`${newOrder()[0]!.subject}\n${newOrder()[0]!.text}`).not.toContain('14 845');
  });

  it('AC 4: rates changed after the order: paid, read and listed at those of its creation', async () => {
    const { reader, owner } = await aicha('frozen');
    const order = await place(reader.cookie);
    const written = await rowOf(order.ref);
    rates = { commissionRateBps: 3000, providerFeeBps: 1500, buyerShareBps: 0 };
    expect((await pay(reader.cookie, order.ref)).body.amountXaf).toBe(15_690);
    expect((await payments.markPaid(written.id)).ok).toBe(true);
    expect(await read(reader.cookie, order.ref)).toMatchObject({ serviceFeeXaf: 1690, totalXaf: 15_690, status: 'PAID' });
    expect(await rowOf(order.ref)).toMatchObject({ commissionRateBps: 1000, providerFeeBps: 300, buyerShareBps: 10_000, buyerFeeXaf: 1690, shopFeeXaf: 0, totalXaf: 15_690 });
    expect((await parcel(owner.cookie, order.ref)).money.payoutXaf).toBe(14_000);
  });

  it('AC 5: she saw 1 690 F, the rates now give 1 430 F: 409 once, nothing written, the cart kept; the next « Payer » places it', async () => {
    const { reader, shop } = await aicha('changed');
    const body = await bodyOf(reader.cookie);
    expect(body.serviceFeeXaf).toBe(1690);
    rates = CHEAPER;
    const refused = await post(reader.cookie, body).expect(409);
    expect(refused.body.error).toMatchObject({ code: 'SERVICE_FEE_CHANGED', details: { serviceFeeXaf: 1430 } });
    await nothingWritten(reader.id);
    expect(await held(shop.id)).toBe(0);
    expect((await checkout(reader.cookie)).cart).toMatchObject({ booksXaf: 13_000, count: 2, serviceFeeXaf: 1430, totalBeforeDeliveryXaf: 14_430 });

    const made = await post(reader.cookie, { ...body, serviceFeeXaf: 1430 }).expect(201);
    expect(made.body).toMatchObject({ serviceFeeXaf: 1430, totalXaf: 15_430 });
    // Its key sent again, whatever the rates and the fee now: the same order.
    rates = N1;
    for (const serviceFeeXaf of [1430, 1690, 0]) {
      const again = await post(reader.cookie, { ...body, serviceFeeXaf }).expect(200);
      expect(again.body).toMatchObject({ ref: made.body.ref, totalXaf: 15_430 });
    }
    expect(await prisma.order.count({ where: { buyerId: reader.id } })).toBe(1);
  });

  it('a price and the fee change together: CART_CHANGED comes first', async () => {
    const { reader, shop } = await aicha('both');
    const body = await bodyOf(reader.cookie);
    await prisma.listing.updateMany({ where: { storeId: shop.id, priceXaf: 7500 }, data: { priceXaf: 8000 } });
    rates = CHEAPER;
    expect((await post(reader.cookie, body).expect(409)).body.error.code).toBe('CART_CHANGED');
    await nothingWritten(reader.id);
  });

  it('a language corrected and the rates changed before « Payer » (stories 15-15 and 08-03): refused until both are shown, nothing written; then the new total, the language frozen', async () => {
    const { reader, shop } = await aicha('crossing');
    const [copy] = await prisma.listing.findMany({ where: { storeId: shop.id }, orderBy: { priceXaf: 'desc' }, select: { id: true, bookId: true } });
    const shown = await bodyOf(reader.cookie);
    expect(shown.serviceFeeXaf).toBe(1690);
    await prisma.book.update({ where: { id: copy!.bookId }, data: { language: 'en' } });
    rates = CHEAPER;
    const now = await bodyOf(reader.cookie, { idempotencyKey: shown.idempotencyKey });
    expect(now.cartKey).not.toBe(shown.cartKey);
    expect(now.serviceFeeXaf).toBe(1430);

    const refused = async (body: object, code: string) => {
      expect((await post(reader.cookie, body).expect(409)).body.error.code).toBe(code);
      await nothingWritten(reader.id);
      expect(await held(shop.id)).toBe(0);
      expect((await prisma.listing.findUniqueOrThrow({ where: { id: copy!.id } })).reservedQuantity).toBe(0);
    };
    await refused(shown, 'CART_CHANGED');
    // One new value of the two is not enough, either way round.
    await refused({ ...shown, cartKey: now.cartKey }, 'SERVICE_FEE_CHANGED');
    await refused({ ...shown, serviceFeeXaf: now.serviceFeeXaf }, 'CART_CHANGED');

    // 13 000 F of books, 1 000 F of delivery, 11 % of the books.
    const made = (await post(reader.cookie, now).expect(201)).body;
    expect(made).toMatchObject({ booksXaf: 13_000, deliveryFeeXaf: 1000, serviceFeeXaf: 1430, totalXaf: 15_430 });
    expect(await rowOf(made.ref)).toMatchObject({ providerFeeBps: 100, buyerFeeXaf: 1430, totalXaf: 15_430 });
    expect(await held(shop.id)).toBe(2);
    await prisma.book.update({ where: { id: copy!.bookId }, data: { language: 'de' } });
    const languages = (await read(reader.cookie, made.ref)).items.map((item: { language: string | null }) => item.language);
    expect(languages.sort()).toEqual(['en', 'fr']);
  });

  it('the split changed but not the reader’s fee: her total is the one she saw, placed at the rates of now', async () => {
    const { reader } = await aicha('split');
    const body = await bodyOf(reader.cookie);
    // 20 % + 6 %, the reader paying half: 1 690 F each.
    rates = { commissionRateBps: 2000, providerFeeBps: 600, buyerShareBps: 5000 };
    const made = await post(reader.cookie, body).expect(201);
    expect(made.body).toMatchObject({ serviceFeeXaf: 1690, totalXaf: 15_690 });
    expect(await rowOf(made.body.ref)).toMatchObject({ commissionRateBps: 2000, providerFeeBps: 600, buyerShareBps: 5000, shopFeeXaf: 1690 });
  });

  it('two « Payer » of the same key at the same moment, the rates moving: one order, one hold, one total', async () => {
    const { reader, shop } = await aicha('race');
    const body = await bodyOf(reader.cookie);
    const hold = holdNextOrder();
    const first = post(reader.cookie, body).then((answer) => answer);
    await hold.inside;
    // The rates move while the first is in flight: a repeat that looked at them would answer 409.
    rates = CHEAPER;
    const others = [post(reader.cookie, body), post(reader.cookie, body)].map((call) => call.then((answer) => answer));
    await queued(2);
    hold.release();
    const answers = await Promise.all([first, ...others]);
    expect(answers.map((a) => a.status)).toEqual([201, 200, 200]);
    expect(new Set(answers.map((a) => `${a.body.ref} ${a.body.totalXaf}`))).toEqual(new Set([`${answers[0]!.body.ref} 15690`]));
    expect(await prisma.order.count({ where: { buyerId: reader.id } })).toBe(1);
    expect(await held(shop.id)).toBe(2);
  });

  it('two « Payer » with different keys at the same moment, one with a stale fee: one order, at the fee it showed', async () => {
    const { reader } = await aicha('two-tabs');
    const fresh = await bodyOf(reader.cookie);
    const stale = { ...fresh, idempotencyKey: randomUUID(), serviceFeeXaf: 1430 };
    // The stale one goes first, the fresh one queued behind it: only the fee can refuse it.
    const hold = holdNextOrder();
    const first = post(reader.cookie, stale).then((answer) => answer);
    await hold.inside;
    const second = post(reader.cookie, fresh).then((answer) => answer);
    await queued(1);
    hold.release();
    const [a, b] = await Promise.all([first, second]);
    expect(a.status).toBe(409);
    expect(a.body.error).toMatchObject({ code: 'SERVICE_FEE_CHANGED', details: { serviceFeeXaf: 1690 } });
    expect(b.status).toBe(201);
    expect((await prisma.order.findMany({ where: { buyerId: reader.id }, select: { totalXaf: true } }))).toEqual([{ totalXaf: 15_690 }]);
  });

  it.each<[string, Record<string, unknown>]>([
    ['no fee', { serviceFeeXaf: undefined }],
    ['a negative fee', { serviceFeeXaf: -1 }],
    ['a fee with decimals', { serviceFeeXaf: 1690.5 }],
    ['a fee as text', { serviceFeeXaf: '1690' }],
    ['a total of its own', { totalXaf: 14_000 }],
  ])('AC 6: %s is refused (400) and nothing is written', async (_, extra) => {
    const { reader, shop } = await aicha('bad');
    const refused = await post(reader.cookie, await bodyOf(reader.cookie, extra)).expect(400);
    expect(refused.body.error.code).toBe('VALIDATION_FAILED');
    await nothingWritten(reader.id);
    expect(await held(shop.id)).toBe(0);
  });

  it('a rate of 0: no fee, the total is books + delivery', async () => {
    rates = { commissionRateBps: 0, providerFeeBps: 0, buyerShareBps: 10_000 };
    const { reader } = await aicha('zero');
    expect(await place(reader.cookie)).toMatchObject({ serviceFeeXaf: 0, totalXaf: 14_000 });
  });

  it('a large order, 99 copies at 500 000 F: every franc accounted for', async () => {
    const { reader } = await aicha('large', [[500_000, 99]]);
    const order = await place(reader.cookie);
    expect(order).toMatchObject({ booksXaf: 49_500_000, serviceFeeXaf: 6_435_000, totalXaf: 55_936_000 });
    expect(await rowOf(order.ref)).toMatchObject({ buyerFeeXaf: 6_435_000, shopFeeXaf: 0, totalXaf: 55_936_000 });
  });

  it('AC 7: an order of before the story, awaiting payment, is paid for its old total; its shop’s share does not move', async () => {
    const { reader, owner } = await aicha('old');
    const order = await place(reader.cookie);
    // As the migration fills an order of before: the commission on the shop, nothing on the reader.
    await prisma.order.update({
      where: { ref: order.ref },
      data: { commissionRateBps: 1000, providerFeeBps: 0, buyerShareBps: 0, buyerFeeXaf: 0, shopFeeXaf: 1300, totalXaf: 14_000 },
    });
    const sent = vi.spyOn(provider, 'collect');
    expect((await pay(reader.cookie, order.ref)).body.amountXaf).toBe(14_000);
    expect(sent.mock.calls[0]![0]).toMatchObject({ amountXaf: 14_000 });
    const { id } = await rowOf(order.ref);
    expect((await payments.markPaid(id)).ok).toBe(true);
    expect(await rowOf(order.ref)).toMatchObject({ commissionRateBps: 1000, buyerFeeXaf: 0, shopFeeXaf: 1300, totalXaf: 14_000, status: 'PAID' });
    expect((await parcel(owner.cookie, order.ref)).money).toEqual({ booksXaf: 13_000, deliveryFeeXaf: 1000, shopFeeXaf: 1300, payoutXaf: 12_700 });
  });

  // Story 08-04: kept last, so it reads what every test above left.
  it('no money came through the job here: nothing is booked for these orders (story 08-04)', async () => {
    const orders = await prisma.order.findMany({ where: { store: { slug: { startsWith: PREFIX } } }, select: { id: true } });
    await expectLedger(prisma, orders.map((o) => o.id));
  });
});
