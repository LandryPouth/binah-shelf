import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { OrderPayments } from '../src/orders/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cartWorld } from './fixtures/cart-world.js';

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'seller-parcel-e2e-';

describe('/v1/seller/orders/{ref} (story 07-07): « Préparer un colis », the parcel, its checklist and « Colis prêt »', () => {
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

  /** An approved shop owned by a new seller, signed in. */
  async function sellerShop(label: string, name: string) {
    const owner = await world.reader(`owner-${label}`);
    await prisma.user.update({ where: { id: owner.id }, data: { role: 'SELLER', emailVerifiedAt: new Date() } });
    const shop = await world.shop(name);
    await prisma.store.update({ where: { id: shop.id }, data: { ownerId: owner.id, reviewedAt: new Date(), reviewedById: owner.id } });
    return { owner, shop };
  }

  type Reader = Awaited<ReturnType<typeof world.reader>>;
  /** A paid order at `storeId` of one copy per title, by `reader` (a new one when absent). */
  async function paidOrderAt(storeId: string, label: string, titles: string[] = ['Les Impatientes'], reader?: Reader) {
    const buyer = reader ?? (await world.reader(label));
    const copies = [];
    for (const title of titles) {
      const copy = await world.copy(storeId, 2, 4500, title);
      copies.push(copy);
      await http().put(`/v1/cart/items/${copy.id}`).set('Cookie', buyer.cookie).send({ quantity: 1 }).expect(200);
    }
    const ref = (await world.orderPickup(buyer.cookie).expect(201)).body.ref as string;
    const { id } = await prisma.order.findUniqueOrThrow({ where: { ref }, select: { id: true } });
    expect((await payments.markPaid(id)).ok).toBe(true);
    return { ref, id, reader: buyer, copies };
  }

  const parcel = (cookie: string, ref: string) => http().get(`/v1/seller/orders/${ref}`).set('Cookie', cookie);
  const pick = (cookie: string, ref: string, itemId: string, picked: boolean) =>
    http().put(`/v1/seller/orders/${ref}/items/${itemId}/picked`).set('Cookie', cookie).send({ picked });
  const ready = (cookie: string, ref: string) => http().post(`/v1/seller/orders/${ref}/ready`).set('Cookie', cookie).send();
  const accept = (cookie: string, ref: string) => http().post(`/v1/seller/orders/${ref}/accept`).set('Cookie', cookie).send().expect(200);

  it('ready refused until every item is picked, then once', async () => {
    const { owner, shop } = await sellerShop('ready', 'Page 237');
    const order = await paidOrderAt(shop.id, 'ready-reader', ['Les Impatientes', 'Petit Pays', 'Ville cruelle']);
    await accept(owner.cookie, order.ref);
    const items = (await parcel(owner.cookie, order.ref).expect(200)).body.items as Array<{ id: string; pickedAt: string | null }>;
    expect(items).toHaveLength(3);
    expect(items.every((item) => item.pickedAt === null)).toBe(true);

    await pick(owner.cookie, order.ref, items[0]!.id, true).expect(200);
    const afterTwo = await pick(owner.cookie, order.ref, items[1]!.id, true).expect(200);
    expect(afterTwo.body.items.filter((item: { pickedAt: string | null }) => item.pickedAt).length).toBe(2);
    expect((await ready(owner.cookie, order.ref).expect(409)).body.error.code).toBe('ITEMS_NOT_PICKED');
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id }, select: { status: true } })).status).toBe('ACCEPTED');

    // Ticks are saved per item: another device reading the parcel sees the same progress, and an untick holds.
    await pick(owner.cookie, order.ref, items[1]!.id, false).expect(200);
    expect((await parcel(owner.cookie, order.ref).expect(200)).body.items.filter((item: { pickedAt: string | null }) => item.pickedAt).length).toBe(1);
    await pick(owner.cookie, order.ref, items[1]!.id, true).expect(200);
    await pick(owner.cookie, order.ref, items[2]!.id, true).expect(200);

    const [first, second] = await Promise.all([ready(owner.cookie, order.ref), ready(owner.cookie, order.ref)]);
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(first.body).toMatchObject({ ref: order.ref, status: 'READY_FOR_HANDOVER', readyAt: expect.any(String) });
    expect(second.body.readyAt).toBe(first.body.readyAt);
    const history = await prisma.orderStatusHistory.findMany({ where: { orderId: order.id, to: 'READY_FOR_HANDOVER' }, select: { from: true, actorId: true } });
    expect(history).toEqual([{ from: 'ACCEPTED', actorId: owner.id }]);

    // Once ready, the checklist is closed: no untick behind the buyer's back.
    expect((await pick(owner.cookie, order.ref, items[0]!.id, false).expect(409)).body.error.code).toBe('PARCEL_NOT_IN_PREPARATION');
    expect((await prisma.orderItem.findUniqueOrThrow({ where: { id: items[0]!.id }, select: { pickedAt: true } })).pickedAt).not.toBeNull();
    // The reader's own order reads the new status.
    expect((await http().get(`/v1/orders/${order.ref}`).set('Cookie', order.reader.cookie).expect(200)).body.status).toBe('READY_FOR_HANDOVER');
  });

  it('the parcel says each book’s language as ordered: a correction, a new title or the copy’s deletion change nothing; no language stays none (story 15-15, criteria 5 and 6)', async () => {
    const { owner, shop } = await sellerShop('language', 'Kiosque');
    const buyer = await world.reader('language-reader');
    const english = await world.copy(shop.id, 2, 6500, 'Deep Work', 'en');
    const unknown = await world.copy(shop.id, 2, 3000, 'Sans langue', null);
    for (const copy of [english, unknown]) await http().put(`/v1/cart/items/${copy.id}`).set('Cookie', buyer.cookie).send({ quantity: 1 }).expect(200);
    const ref = (await world.orderPickup(buyer.cookie).expect(201)).body.ref as string;
    const { id } = await prisma.order.findUniqueOrThrow({ where: { ref }, select: { id: true } });
    expect((await payments.markPaid(id)).ok).toBe(true);
    const books = async () => (await parcel(owner.cookie, ref).expect(200)).body.items.map((item: { title: string; language: string | null }) => [item.title, item.language]);
    const ordered = [['Deep Work', 'en'], ['Sans langue', null]];
    expect(await books()).toEqual(ordered);
    await prisma.book.update({ where: { id: english.bookId }, data: { language: 'fr', title: 'Un autre titre' } });
    await prisma.book.update({ where: { id: unknown.bookId }, data: { language: 'fr' } });
    expect(await books()).toEqual(ordered);
    await prisma.listing.delete({ where: { id: english.id } });
    expect(await books()).toEqual(ordered);
  });

  it('another shop or a reader; not accepted', async () => {
    const a = await sellerShop('mine', 'Page 237 bis');
    const b = await sellerShop('other', 'Terre des Livres');
    const order = await paidOrderAt(a.shop.id, 'theirs', ['Les Impatientes', 'Petit Pays']);
    const itemIds = (await prisma.orderItem.findMany({ where: { orderId: order.id }, select: { id: true } })).map((item) => item.id);

    // Another shop's owner: « introuvable », whatever the route, nothing said of its existence.
    expect((await parcel(b.owner.cookie, order.ref).expect(404)).body.error.code).toBe('ORDER_NOT_FOUND');
    await pick(b.owner.cookie, order.ref, itemIds[0]!, true).expect(404);
    await ready(b.owner.cookie, order.ref).expect(404);
    // The buyer, a reader: not a seller. Signed out: 401.
    expect((await parcel(order.reader.cookie, order.ref).expect(403)).body.error.code).toBe('FORBIDDEN');
    await pick(order.reader.cookie, order.ref, itemIds[0]!, true).expect(403);
    await ready(order.reader.cookie, order.ref).expect(403);
    await http().get(`/v1/seller/orders/${order.ref}`).expect(401);

    // Its own shop, the order paid but not accepted: readable (« Accepter » instead of the checklist), no ticking, no ready.
    const paid = await parcel(a.owner.cookie, order.ref).expect(200);
    expect(paid.body.status).toBe('PAID');
    expect(paid.body.buyer.phone).toBeNull();
    expect((await pick(a.owner.cookie, order.ref, itemIds[0]!, true).expect(409)).body.error.code).toBe('PARCEL_NOT_IN_PREPARATION');
    expect((await ready(a.owner.cookie, order.ref).expect(409)).body.error.code).toBe('PARCEL_NOT_IN_PREPARATION');

    // An item of another order, under this order's ref: not found.
    const otherOrder = await paidOrderAt(a.shop.id, 'theirs-2');
    await accept(a.owner.cookie, order.ref);
    const foreignItem = (await prisma.orderItem.findFirstOrThrow({ where: { orderId: otherOrder.id }, select: { id: true } })).id;
    expect((await pick(a.owner.cookie, order.ref, foreignItem, true).expect(404)).body.error.code).toBe('ORDER_ITEM_NOT_FOUND');
    expect((await pick(a.owner.cookie, order.ref, 'not-a-uuid', true).expect(404)).body.error.code).toBe('ORDER_ITEM_NOT_FOUND');
    await pick(a.owner.cookie, order.ref, itemIds[0]!, 'yes' as unknown as boolean).expect(400);

    // Before payment: « introuvable » to its own shop too.
    const pendingReader = await world.reader('pending');
    const copy = await world.copy(a.shop.id, 2, 4500);
    await http().put(`/v1/cart/items/${copy.id}`).set('Cookie', pendingReader.cookie).send({ quantity: 1 }).expect(200);
    const pendingRef = (await world.orderPickup(pendingReader.cookie).expect(201)).body.ref as string;
    await parcel(a.owner.cookie, pendingRef).expect(404);

    // Nothing changed by the refused calls.
    expect(await prisma.orderItem.count({ where: { orderId: { in: [order.id, otherOrder.id] }, pickedAt: { not: null } } })).toBe(0);
    expect(await prisma.orderStatusHistory.count({ where: { orderId: order.id, to: 'READY_FOR_HANDOVER' } })).toBe(0);
  });

  it('nth order at this shop, the phone only once accepted, the shelf location and the money', async () => {
    const { owner, shop } = await sellerShop('buyer', 'Librairie des Peuples');
    const elsewhere = await sellerShop('elsewhere', 'Librairie Saint-Paul');
    const buyer = await world.reader('regular');
    // Three earlier paid orders here, one elsewhere, and one never paid here: this is the 4th.
    for (const n of [1, 2, 3]) await paidOrderAt(shop.id, `regular-${n}`, ['Petit Pays'], buyer);
    await paidOrderAt(elsewhere.shop.id, 'regular-elsewhere', ['Petit Pays'], buyer);
    // Never paid, and created before this order: only the `paidAt` filter keeps it out of the count.
    const unpaidCopy = await world.copy(shop.id, 2, 4500);
    await http().put(`/v1/cart/items/${unpaidCopy.id}`).set('Cookie', buyer.cookie).send({ quantity: 1 }).expect(200);
    await world.orderPickup(buyer.cookie).expect(201);
    const order = await paidOrderAt(shop.id, 'regular-4', ['Les Impatientes', 'Ville cruelle'], buyer);

    // The seller's own shelf note on one copy; the other copy deleted since: its snapshot stays, with no location.
    await prisma.listing.update({ where: { id: order.copies[0]!.id }, data: { sellerRef: 'rayon Jeunesse, étagère 2' } });
    await prisma.orderItem.updateMany({ where: { orderId: order.id, listingId: order.copies[1]!.id }, data: { listingId: null } });
    // A delivery fee of 2 000 F on this order (CHECK Order_amounts: the total follows).
    await prisma.order.update({ where: { id: order.id }, data: { deliveryFeeXaf: 2000, totalXaf: 9000 + 2000 } });

    const paid = (await parcel(owner.cookie, order.ref).expect(200)).body;
    expect(paid.buyer).toMatchObject({ name: 'Aïcha N.', nthOrder: 4, phone: null });
    expect(JSON.stringify(paid)).not.toMatch(/\+237|690123456/);

    await accept(owner.cookie, order.ref);
    const res = (await parcel(owner.cookie, order.ref).expect(200)).body;
    expect(res).toMatchObject({
      ref: order.ref,
      status: 'ACCEPTED',
      mode: 'CUSTOMER_PICKUP',
      itemCount: 2,
      paidAt: expect.any(String),
      acceptedAt: expect.any(String),
      readyAt: null,
      handoverLabel: expect.any(String),
      // The half-day as data (story 16-04): the seller's page writes it in its own language.
      delay: null,
      pickupWindow: { day: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), weekday: expect.any(Number), from: expect.any(Number), to: expect.any(Number) },
      buyer: { name: 'Aïcha N.', nthOrder: 4, phone: '+237690123456', district: null, addressLine: null, landmark: null },
      money: { booksXaf: 9000, deliveryFeeXaf: 2000, commissionRateBps: 1000, commissionXaf: 900, payoutXaf: 10100 },
    });
    const byTitle = Object.fromEntries(res.items.map((item: { title: string }) => [item.title, item]));
    expect(byTitle['Les Impatientes']).toMatchObject({ shelfRef: 'rayon Jeunesse, étagère 2', unitPriceXaf: 4500, quantity: 1, condition: 'VERY_GOOD', pickedAt: null });
    expect(byTitle['Ville cruelle']).toMatchObject({ shelfRef: null, unitPriceXaf: 4500 });
    // The list « Vos colis » still never carries a phone.
    expect(JSON.stringify((await http().get('/v1/seller/orders').set('Cookie', owner.cookie).expect(200)).body)).not.toMatch(/\+237|690123456/);
  });

  it('a delivery order: the district, then address and landmark once accepted, the delay as its label', async () => {
    const { owner, shop } = await sellerShop('delivery', 'Librairie du Carrefour');
    const order = await paidOrderAt(shop.id, 'delivery-reader', ['Les Impatientes']);
    // A delivery snapshot as 07-04 freezes it, without a carrier since 07-08 (CHECK Order_handover_snapshot).
    await prisma.order.update({
      where: { id: order.id },
      data: {
        mode: 'SELLER_DELIVERY',
        zoneLabel: 'Bastos, Etoa-Meki',
        delayLabel: 'Demain',
        delay: 'NEXT_DAY',
        district: 'Etoa-Meki',
        addressLine: 'Rue 1.234, porte bleue',
        landmark: 'Face à la pharmacie',
        pickupAddress: null,
        pickupSlot: null,
        pickupDay: null,
        pickupFrom: null,
        pickupTo: null,
        deliveryFeeXaf: 1500,
        totalXaf: 4500 + 1500,
      },
    });
    // Story 11-08: before « Accepter » the shop reads the name and the district only.
    const before = await parcel(owner.cookie, order.ref).expect(200);
    expect(before.body.buyer).toMatchObject({ district: 'Etoa-Meki', addressLine: null, landmark: null, phone: null });
    expect(before.text).not.toContain('Rue 1.234');
    expect(before.text).not.toContain('Face à la pharmacie');
    await accept(owner.cookie, order.ref);
    const res = (await parcel(owner.cookie, order.ref).expect(200)).body;
    expect(res).toMatchObject({
      mode: 'SELLER_DELIVERY',
      handoverLabel: 'Demain',
      delay: 'NEXT_DAY',
      pickupWindow: null,
      pickupAddress: null,
      buyer: { district: 'Etoa-Meki', addressLine: 'Rue 1.234, porte bleue', landmark: 'Face à la pharmacie', phone: '+237690123456' },
      money: { booksXaf: 4500, deliveryFeeXaf: 1500, commissionRateBps: 1000, commissionXaf: 450, payoutXaf: 5550 },
    });
  });

  it('a shelf note of another shop’s copy is never read, a malformed ref is « introuvable »', async () => {
    const { owner, shop } = await sellerShop('refs', 'Les Classiques');
    const order = await paidOrderAt(shop.id, 'refs-reader');
    // A listing id pointing at another shop's copy (never written by the app; a guard on the read).
    const otherShop = await world.shop('Ailleurs');
    const otherCopy = await world.copy(otherShop.id, 1, 3000);
    await prisma.listing.update({ where: { id: otherCopy.id }, data: { sellerRef: 'chez les autres' } });
    await prisma.orderItem.updateMany({ where: { orderId: order.id }, data: { listingId: otherCopy.id } });
    const res = (await parcel(owner.cookie, order.ref).expect(200)).body;
    expect(res.items[0].shelfRef).toBeNull();
    await parcel(owner.cookie, 'BNH-0000').expect(404);
  });
  it('a suspended shop reads its parcels but can act on none of them (story 10-03, review 2)', async () => {
    const { owner, shop } = await sellerShop('suspended', 'Feuillets suspendus');
    const paid = await paidOrderAt(shop.id, 'suspended-paid');
    const accepted = await paidOrderAt(shop.id, 'suspended-accepted', ['Petit Pays']);
    await accept(owner.cookie, accepted.ref);
    await prisma.store.update({ where: { id: shop.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } });

    // « Vos colis » lists both, and each parcel opens, read only (the buyer may write on WhatsApp once accepted).
    expect((await http().get('/v1/seller/orders').set('Cookie', owner.cookie).expect(200)).body).toMatchObject({ counts: { toAccept: 1, toPrepare: 1 } });
    expect((await parcel(owner.cookie, paid.ref).expect(200)).body).toMatchObject({ ref: paid.ref, status: 'PAID' });
    const read = (await parcel(owner.cookie, accepted.ref).expect(200)).body as { status: string; items: Array<{ id: string }> };
    expect(read.status).toBe('ACCEPTED');

    // Every action is refused with the suspension's words, and nothing moves.
    const code = (res: { body: { error: { code: string } } }) => res.body.error.code;
    expect(code(await http().post(`/v1/seller/orders/${paid.ref}/accept`).set('Cookie', owner.cookie).send().expect(403))).toBe('SHOP_NOT_APPROVED');
    expect(code(await pick(owner.cookie, accepted.ref, read.items[0]!.id, true).expect(403))).toBe('SHOP_NOT_APPROVED');
    expect(code(await ready(owner.cookie, accepted.ref).expect(403))).toBe('SHOP_NOT_APPROVED');
    expect((await prisma.order.findUniqueOrThrow({ where: { id: paid.id }, select: { status: true } })).status).toBe('PAID');
    expect((await prisma.order.findUniqueOrThrow({ where: { id: accepted.id }, select: { status: true } })).status).toBe('ACCEPTED');
    expect(await prisma.orderItem.count({ where: { orderId: accepted.id, pickedAt: { not: null } } })).toBe(0);
  });
});
