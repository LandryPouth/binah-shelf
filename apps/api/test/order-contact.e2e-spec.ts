import { randomInt } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import type { OrderStatus } from '../src/generated/prisma/enums.js';
import { OrderPayments } from '../src/orders/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cartWorld } from './fixtures/cart-world.js';

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'order-contact-e2e-';

/** The buyer's number of every order here (`pickupBody`: « 6 90 12 34 56 »), and its digits. */
const BUYER_PHONE = '+237690123456';
const BUYER_DIGITS = '690123456';

/**
 * Story 11-08 (owner, 12/12/2026: no chat in Binah, WhatsApp once the order is confirmed): the
 * shop's number reaches the reader, and the reader's the shop, from « Accepter » on and never
 * before, never to anyone else.
 */
describe('order contact (story 11-08): WhatsApp opens at the confirmation, for the two parties only', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let payments: OrderPayments;
  const world = cartWorld(PREFIX, () => app, () => prisma);
  const { http } = world;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    payments = app.get(OrderPayments);
  });

  afterAll(async () => {
    await world.cleanUp();
    await app.close();
  });

  /** A Cameroonian mobile number no other approved shop holds (`Store_phone_approved_key`). */
  const shopPhone = () => `+2376${String(randomInt(0, 100_000_000)).padStart(8, '0')}`;

  /** An approved shop with a phone (unless `phone` is null), owned by a new seller, signed in. */
  async function sellerShop(label: string, name: string, phone: string | null = shopPhone()) {
    const owner = await world.reader(`owner-${label}`);
    await prisma.user.update({ where: { id: owner.id }, data: { role: 'SELLER', emailVerifiedAt: new Date() } });
    const shop = await world.shop(name);
    await prisma.store.update({ where: { id: shop.id }, data: { ownerId: owner.id, reviewedAt: new Date(), reviewedById: owner.id, phone } });
    return { owner, shop, phone };
  }

  /** A paid pickup order of one copy at `storeId`, by a new reader. */
  async function paidOrderAt(storeId: string, label: string) {
    const reader = await world.reader(label);
    const copy = await world.copy(storeId, 2, 4500);
    await http().put(`/v1/cart/items/${copy.id}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    const ref = (await world.orderPickup(reader.cookie).expect(201)).body.ref as string;
    const { id } = await prisma.order.findUniqueOrThrow({ where: { ref }, select: { id: true } });
    expect((await payments.markPaid(id)).ok).toBe(true);
    return { ref, id, reader };
  }

  const readOrder = (cookie: string, ref: string) => http().get(`/v1/orders/${ref}`).set('Cookie', cookie);
  const parcel = (cookie: string, ref: string) => http().get(`/v1/seller/orders/${ref}`).set('Cookie', cookie);
  const accept = (cookie: string, ref: string) => http().post(`/v1/seller/orders/${ref}/accept`).set('Cookie', cookie).send().expect(200);
  /** The digits of `phone` after its country code: what must never show in a closed answer. */
  const local = (phone: string) => phone.slice(4);

  it('paid order: contact null; accepted: the shop\'s digits', async () => {
    const { owner, shop, phone } = await sellerShop('paid', 'Page 237');
    const order = await paidOrderAt(shop.id, 'paid-reader');

    const paid = await readOrder(order.reader.cookie, order.ref).expect(200);
    expect(paid.body.status).toBe('PAID');
    expect(paid.body.contact).toBeNull();
    expect(paid.text).not.toContain(local(phone!));

    await accept(owner.cookie, order.ref);
    const accepted = await readOrder(order.reader.cookie, order.ref).expect(200);
    expect(accepted.body.status).toBe('ACCEPTED');
    expect(accepted.body.contact).toEqual({ whatsapp: phone!.slice(1) });

    // The shop changes its number (03-02): the order reads the current one, not a copy.
    const moved = shopPhone();
    await prisma.store.update({ where: { id: shop.id }, data: { phone: moved } });
    expect((await readOrder(order.reader.cookie, order.ref).expect(200)).body.contact).toEqual({ whatsapp: moved.slice(1) });
  });

  it('six statuses, both sides: numbers only when open', async () => {
    const { owner, shop, phone } = await sellerShop('six', 'Page 237 six');
    const order = await paidOrderAt(shop.id, 'six-reader');
    const statuses: OrderStatus[] = ['PENDING_PAYMENT', 'PAYMENT_EXPIRED', 'CANCELLED', 'PAID', 'ACCEPTED', 'READY_FOR_HANDOVER'];
    // The status set directly: this test is about who reads what in each, not how an order gets there.
    for (const status of statuses) {
      await prisma.order.update({ where: { id: order.id }, data: { status, holdExpiresAt: new Date(Date.now() + 15 * 60_000) } });
      const open = status === 'ACCEPTED' || status === 'READY_FOR_HANDOVER';

      const mine = await readOrder(order.reader.cookie, order.ref).expect(200);
      expect(mine.body.status).toBe(status);
      if (open) expect(mine.body.contact).toEqual({ whatsapp: phone!.slice(1) });
      else {
        expect(mine.body.contact).toBeNull();
        expect(mine.text).not.toContain(local(phone!));
      }

      const theirs = await parcel(owner.cookie, order.ref);
      if (status === 'PENDING_PAYMENT' || status === 'PAYMENT_EXPIRED' || status === 'CANCELLED') {
        // Before payment, or never paid: not the shop's parcel at all (07-07).
        expect(theirs.status).toBe(404);
        expect(theirs.text).not.toContain(BUYER_DIGITS);
        continue;
      }
      expect(theirs.status).toBe(200);
      if (open) expect(theirs.body.buyer.phone).toBe(BUYER_PHONE);
      else {
        expect(theirs.body.buyer.phone).toBeNull();
        expect(theirs.text).not.toContain(BUYER_DIGITS);
      }
    }
  });

  it('reader B and another shop: 404/403, no number in the body', async () => {
    const a = await sellerShop('mine', 'Page 237 bis');
    const b = await sellerShop('other', 'Terre des Livres');
    const order = await paidOrderAt(a.shop.id, 'reader-a');
    await accept(a.owner.cookie, order.ref);
    const readerB = await world.reader('reader-b');

    // Reader B: A's order is « introuvable » (07-05), and A's shop's parcel is not a reader's (07-07).
    const byB = await readOrder(readerB.cookie, order.ref).expect(404);
    expect(byB.body.error.code).toBe('ORDER_NOT_FOUND');
    const parcelByB = await parcel(readerB.cookie, order.ref).expect(403);
    // Another shop's owner: neither the order (not theirs as a reader) nor the parcel (not their shop).
    const byOther = await readOrder(b.owner.cookie, order.ref).expect(404);
    const parcelByOther = await parcel(b.owner.cookie, order.ref).expect(404);
    expect(parcelByOther.body.error.code).toBe('ORDER_NOT_FOUND');
    // Signed out.
    const anonymous = await readOrder('', order.ref).expect(401);

    for (const res of [byB, parcelByB, byOther, parcelByOther, anonymous]) {
      expect(res.text).not.toContain(local(a.phone!));
      expect(res.text).not.toContain(BUYER_DIGITS);
      expect(res.text).not.toContain('wa.me');
    }
  });

  it('seller parcel: phone null when paid, set when accepted', async () => {
    const { owner, shop } = await sellerShop('parcel', 'Librairie des Peuples');
    const order = await paidOrderAt(shop.id, 'parcel-reader');

    const paid = await parcel(owner.cookie, order.ref).expect(200);
    expect(paid.body.buyer.phone).toBeNull();
    // The shop's name, for « ici Librairie des Peuples » in its message to the buyer.
    expect(paid.body.shopName).toBe('Librairie des Peuples');
    expect(paid.text).not.toContain(BUYER_DIGITS);
    // The orders list never carries a phone, open or not.
    const listPaid = await http().get('/v1/seller/orders').set('Cookie', owner.cookie).expect(200);
    expect(listPaid.text).not.toContain(BUYER_DIGITS);

    await accept(owner.cookie, order.ref);
    expect((await parcel(owner.cookie, order.ref).expect(200)).body.buyer.phone).toBe(BUYER_PHONE);
    const listAccepted = await http().get('/v1/seller/orders').set('Cookie', owner.cookie).expect(200);
    expect(listAccepted.text).not.toContain(BUYER_DIGITS);
  });

  it('shop without phone, order without recipient phone: contact null', async () => {
    // A shop with no phone (a seed shop, or one approved before 03-02 asked for it).
    const silent = await sellerShop('no-phone', 'Librairie sans téléphone', null);
    const order = await paidOrderAt(silent.shop.id, 'no-phone-reader');
    await accept(silent.owner.cookie, order.ref);
    const read = await readOrder(order.reader.cookie, order.ref).expect(200);
    expect(read.body.status).toBe('ACCEPTED');
    expect(read.body.contact).toBeNull();

    // An order of story 07-01: no handover snapshot, so no recipient phone; the shop has a phone.
    const { owner, shop, phone } = await sellerShop('no-recipient', 'Page 237 ter');
    const old = await paidOrderAt(shop.id, 'no-recipient-reader');
    await accept(owner.cookie, old.ref);
    await prisma.order.update({
      where: { id: old.id },
      data: { termsAcceptedAt: null, recipientName: null, recipientPhone: null, pickupAddress: null, pickupSlot: null },
    });
    const seller = await parcel(owner.cookie, old.ref).expect(200);
    expect(seller.body.buyer.phone).toBeNull();
    // The reader still reaches the shop: its number is the shop's, not the order's.
    const reader = await readOrder(old.reader.cookie, old.ref).expect(200);
    expect(reader.body.handover).toBeNull();
    expect(reader.body.contact).toEqual({ whatsapp: phone!.slice(1) });
  });

  it('a shop no longer approved: its number is not given out', async () => {
    const { owner, shop, phone } = await sellerShop('suspended', 'Librairie suspendue');
    const order = await paidOrderAt(shop.id, 'suspended-reader');
    await accept(owner.cookie, order.ref);
    await prisma.store.update({ where: { id: shop.id }, data: { status: 'CHANGES_REQUESTED' } });
    const read = await readOrder(order.reader.cookie, order.ref).expect(200);
    expect(read.body.contact).toBeNull();
    expect(read.text).not.toContain(local(phone!));
  });

  it('a suspended shop (story 10-03): the buyer of an accepted order still reaches it on WhatsApp', async () => {
    const { owner, shop, phone } = await sellerShop('suspended-1003', 'Librairie suspendue 10-03');
    const order = await paidOrderAt(shop.id, 'suspended-1003-reader');
    await accept(owner.cookie, order.ref);
    await prisma.store.update({ where: { id: shop.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } });
    expect((await readOrder(order.reader.cookie, order.ref).expect(200)).body.contact).toEqual({ whatsapp: phone!.slice(1) });
  });
});
