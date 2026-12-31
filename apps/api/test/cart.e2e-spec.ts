import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { type MailMessage, MailSender } from '../src/common/mail/mail-sender.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cartWorld, READER_PASS } from './fixtures/cart-world.js';

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'cart-e2e-';

/** No account email leaves the test (deleting an account tells the old address). */
class SilentMail extends MailSender {
  send(_message: MailMessage): Promise<void> {
    return Promise.resolve();
  }
}

describe('/v1/cart (story 07-01): a reader\'s one-shop cart, their own only', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const world = cartWorld(PREFIX, () => app, () => prisma);
  const { http } = world;
  const deletedIds: string[] = [];
  let page237: { id: string; slug: string };
  let feuillets: { id: string };
  let twoLeft: string;
  let other: string;
  let none: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(MailSender).useValue(new SilentMail()).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    page237 = await world.shop('Page 237');
    feuillets = await world.shop('Feuillets', 'Akwa');
    twoLeft = (await world.copy(page237.id, 2, 6500)).id;
    other = (await world.copy(feuillets.id, 3, 4000, 'Munyal')).id;
    none = (await world.copy(page237.id, 0, 3000, 'Walaande')).id;
  });

  afterAll(async () => {
    await world.cleanUp(deletedIds);
    await app.close();
  });

  it('put is idempotent and listed once: the copy, quantity 1, its shop and booksXaf', async () => {
    const reader = await world.reader('idem');
    await http().put(`/v1/cart/items/${twoLeft}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    await http().put(`/v1/cart/items/${twoLeft}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);

    const res = await http().get('/v1/cart').set('Cookie', reader.cookie).expect(200);
    expect(res.body).toEqual({
      store: { slug: page237.slug, name: 'Page 237', district: 'Bastos', city: 'YAOUNDE' },
      items: [
        {
          copy: expect.objectContaining({ listingId: twoLeft, priceXaf: 6500, condition: 'VERY_GOOD', inStock: true, book: expect.objectContaining({ title: 'Les Impatientes' }) }),
          quantity: 1,
          available: 2,
          state: 'OK',
        },
      ],
      booksXaf: 6500,
      // Story 08-03: 13 % of the books at the suite's rates.
      serviceFeeXaf: 845,
      totalBeforeDeliveryXaf: 7345,
      // Story 07-02: the bag's count, and no other copy in stock at Page 237 to suggest.
      count: 1,
      suggestions: [],
    });
    expect(await prisma.cartItem.count({ where: { cart: { userId: reader.id } } })).toBe(1);

    // A put sets the line, it never adds: 2 then 1 is 1.
    await http().put(`/v1/cart/items/${twoLeft}`).set('Cookie', reader.cookie).send({ quantity: 2 }).expect(200);
    const set = await http().put(`/v1/cart/items/${twoLeft.toUpperCase()}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    expect(set.body.items.map((i: { quantity: number }) => i.quantity)).toEqual([1]);
  });

  it("each line and each « Aussi chez » copy says its printing's language, null when not given; a correction shows at the next reading, price, quantity and stock unchanged (story 15-15, criteria 1 and 4)", async () => {
    const shop = await world.shop('Kiosque Ngoa-Ekellé');
    const french = await world.copy(shop.id, 2, 6000, 'Deep Work');
    const english = await world.copy(shop.id, 2, 6500, 'Deep Work', 'en');
    const unknown = await world.copy(shop.id, 2, 3000, 'Sans langue', null);
    const suggested = await world.copy(shop.id, 2, 2500, 'Atomic Habits', 'de');
    const reader = await world.reader('language');
    for (const id of [french.id, english.id, unknown.id]) await http().put(`/v1/cart/items/${id}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    const read = async () => (await http().get('/v1/cart').set('Cookie', reader.cookie).expect(200)).body;
    const languages = (cart: { items: Array<{ copy: { listingId: string; language: string | null } }> }) =>
      Object.fromEntries(cart.items.map((item) => [item.copy.listingId, item.copy.language]));

    const before = await read();
    expect(languages(before)).toEqual({ [french.id]: 'fr', [english.id]: 'en', [unknown.id]: null });
    expect(before.suggestions.map((copy: { listingId: string; language: string | null }) => [copy.listingId, copy.language])).toEqual([[suggested.id, 'de']]);

    await prisma.book.update({ where: { id: english.bookId }, data: { language: 'es' } });
    const after = await read();
    expect(languages(after)[english.id]).toBe('es');
    expect(after).toEqual({ ...before, items: before.items.map((item: { copy: { listingId: string } }) => (item.copy.listingId === english.id ? { ...item, copy: { ...item.copy, language: 'es' } } : item)) });
    expect(await prisma.listing.findUniqueOrThrow({ where: { id: english.id } })).toMatchObject({ priceXaf: 6500, quantity: 2, reservedQuantity: 0 });
  });

  it('an empty cart reads as empty, no shop', async () => {
    const reader = await world.reader('empty');
    expect((await http().get('/v1/cart').set('Cookie', reader.cookie).expect(200)).body).toEqual({ store: null, items: [], booksXaf: 0, serviceFeeXaf: 0, totalBeforeDeliveryXaf: 0, count: 0, suggestions: [] });
  });

  it("reader B never sees A's cart; no session is 401; a userId in the query or body is refused", async () => {
    const a = await world.reader('a');
    const b = await world.reader('b');
    await http().put(`/v1/cart/items/${twoLeft}`).set('Cookie', a.cookie).send({ quantity: 1 }).expect(200);
    expect((await http().get('/v1/cart').set('Cookie', b.cookie).expect(200)).body.items).toEqual([]);
    // B's own put never lands in A's cart.
    await http().put(`/v1/cart/items/${other}`).set('Cookie', b.cookie).send({ quantity: 1 }).expect(200);
    expect((await http().get('/v1/cart').set('Cookie', a.cookie).expect(200)).body.items.map((i: { copy: { listingId: string } }) => i.copy.listingId)).toEqual([twoLeft]);

    await http().get('/v1/cart').expect(401);
    await http().put(`/v1/cart/items/${twoLeft}`).send({ quantity: 1 }).expect(401);
    await http().get('/v1/cart').query({ userId: a.id }).set('Cookie', b.cookie).expect(400);
    await http().put(`/v1/cart/items/${twoLeft}`).set('Cookie', b.cookie).send({ quantity: 1, userId: a.id }).expect(400);
    await http().put(`/v1/cart/items/${twoLeft}`).query({ userId: a.id }).set('Cookie', b.cookie).send({ quantity: 1 }).expect(400);
    expect(await prisma.cartItem.count({ where: { cart: { userId: a.id } } })).toBe(1);
  });

  it('another shop is 409 CART_OTHER_SHOP and the cart is unchanged; a sold-out copy is 409 COPY_UNAVAILABLE, too many QUANTITY_UNAVAILABLE (story 07-02)', async () => {
    const reader = await world.reader('shop');
    await http().put(`/v1/cart/items/${twoLeft}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    const before = (await http().get('/v1/cart').set('Cookie', reader.cookie).expect(200)).body;

    const res = await http().put(`/v1/cart/items/${other}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(409);
    expect(res.body.error.code).toBe('CART_OTHER_SHOP');
    expect((await http().get('/v1/cart').set('Cookie', reader.cookie).expect(200)).body).toEqual(before);

    expect((await http().put(`/v1/cart/items/${none}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(409)).body.error.code).toBe('COPY_UNAVAILABLE');
    expect((await http().put(`/v1/cart/items/${twoLeft}`).set('Cookie', reader.cookie).send({ quantity: 3 }).expect(409)).body.error.code).toBe('QUANTITY_UNAVAILABLE');
    expect((await http().get('/v1/cart').set('Cookie', reader.cookie).expect(200)).body).toEqual(before);
  });

  it("a shop whose orders are paused today is 409 SHOP_PAUSED and the cart is unchanged; before or after the pause, the copy is added (story 07-03)", async () => {
    const reader = await world.reader('paused');
    const shop = await world.shop('Librairie en pause');
    const copy = (await world.copy(shop.id, 3, 5000)).id;
    // Today in Douala, as the shop's pause reads it (a `date` column, Africa/Douala).
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Douala' }).format(new Date());
    const day = (offset: number) => {
      const d = new Date(`${today}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + offset);
      return d;
    };
    const pause = (from: number, until: number) => prisma.store.update({ where: { id: shop.id }, data: { ordersPausedFrom: day(from), ordersPausedUntil: day(until) } });

    await pause(-1, 1);
    const res = await http().put(`/v1/cart/items/${copy}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(409);
    expect(res.body.error.code).toBe('SHOP_PAUSED');
    expect(res.body.error.message).toMatch(/pause/);
    expect((await http().get('/v1/cart').set('Cookie', reader.cookie).expect(200)).body).toEqual({ store: null, items: [], booksXaf: 0, serviceFeeXaf: 0, totalBeforeDeliveryXaf: 0, count: 0, suggestions: [] });

    // Check order (review 07-03 round 2): the pause comes before the stock, so more than the stock is SHOP_PAUSED…
    expect((await http().put(`/v1/cart/items/${copy}`).set('Cookie', reader.cookie).send({ quantity: 5 }).expect(409)).body.error.code).toBe('SHOP_PAUSED');
    // …and « not public » comes before the pause: a paused shop not approved is never named.
    for (const status of ['PENDING', 'CHANGES_REQUESTED'] as const) {
      await prisma.store.update({ where: { id: shop.id }, data: { status } });
      expect((await http().put(`/v1/cart/items/${copy}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(409)).body.error.code).toBe('COPY_UNAVAILABLE');
    }
    await prisma.store.update({ where: { id: shop.id }, data: { status: 'APPROVED' } });
    expect((await http().get('/v1/cart').set('Cookie', reader.cookie).expect(200)).body).toEqual({ store: null, items: [], booksXaf: 0, serviceFeeXaf: 0, totalBeforeDeliveryXaf: 0, count: 0, suggestions: [] });

    // The pause's last day is still paused; the day after, and a pause to come, are not.
    await pause(-2, 0);
    expect((await http().put(`/v1/cart/items/${copy}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(409)).body.error.code).toBe('SHOP_PAUSED');
    await pause(-3, -1);
    await http().put(`/v1/cart/items/${copy}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    await pause(1, 3);
    await http().put(`/v1/cart/items/${copy}`).set('Cookie', reader.cookie).send({ quantity: 2 }).expect(200);

    // A line already in the cart cannot be raised while the shop is paused.
    await pause(0, 0);
    expect((await http().put(`/v1/cart/items/${copy}`).set('Cookie', reader.cookie).send({ quantity: 3 }).expect(409)).body.error.code).toBe('SHOP_PAUSED');
    expect((await http().get('/v1/cart').set('Cookie', reader.cookie).expect(200)).body.items[0].quantity).toBe(2);
    // Lowering it stays possible (review 07-03 P3): it reserves nothing more. The same quantity is still refused.
    await http().put(`/v1/cart/items/${copy}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    expect((await http().get('/v1/cart').set('Cookie', reader.cookie).expect(200)).body.items[0].quantity).toBe(1);
    expect((await http().put(`/v1/cart/items/${copy}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(409)).body.error.code).toBe('SHOP_PAUSED');
  });

  it('an unknown copy is 404; a quantity out of 1–99 or missing is 400', async () => {
    const reader = await world.reader('bad');
    expect((await http().put(`/v1/cart/items/${randomUUID()}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(404)).body.error.code).toBe('LISTING_NOT_FOUND');
    await http().put('/v1/cart/items/not-a-uuid').set('Cookie', reader.cookie).send({ quantity: 1 }).expect(404);
    for (const quantity of [0, 100, 1.5, '1', null]) await http().put(`/v1/cart/items/${twoLeft}`).set('Cookie', reader.cookie).send({ quantity }).expect(400);
    await http().put(`/v1/cart/items/${twoLeft}`).set('Cookie', reader.cookie).send({}).expect(400);
  });

  it('a draft copy is 404 LISTING_NOT_FOUND and nothing is written', async () => {
    const reader = await world.reader('draft404');
    const draft = (await world.copy(page237.id, 2, 2500, 'Brouillon')).id;
    await prisma.listing.update({ where: { id: draft }, data: { status: 'DRAFT' } });
    expect((await http().put(`/v1/cart/items/${draft}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(404)).body.error.code).toBe('LISTING_NOT_FOUND');
    expect(await prisma.cartItem.count({ where: { cart: { userId: reader.id } } })).toBe(0);
  });

  it('a line no longer available stays listed but adds nothing to booksXaf', async () => {
    const reader = await world.reader('total');
    const gone = (await world.copy(page237.id, 1, 9000, 'Retiré')).id;
    await http().put(`/v1/cart/items/${twoLeft}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    await http().put(`/v1/cart/items/${gone}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    expect((await http().get('/v1/cart').set('Cookie', reader.cookie).expect(200)).body).toMatchObject({ booksXaf: 15500, serviceFeeXaf: 2015, totalBeforeDeliveryXaf: 17_515 });
    await prisma.listing.update({ where: { id: gone }, data: { status: 'WITHDRAWN' } });
    const res = await http().get('/v1/cart').set('Cookie', reader.cookie).expect(200);
    expect(res.body.items.map((i: { copy: { listingId: string }; available: number }) => [i.copy.listingId, i.available])).toEqual([
      [twoLeft, 2],
      [gone, 0],
    ]);
    expect(res.body).toMatchObject({ booksXaf: 6500, serviceFeeXaf: 845 });
  });

  it('a cart with no line still available gives way to a copy of another shop; one available line keeps 409 CART_OTHER_SHOP', async () => {
    const reader = await world.reader('stuck');
    const a = (await world.copy(page237.id, 1, 3500, 'Épuisé A')).id;
    const b = (await world.copy(page237.id, 1, 3600, 'Épuisé B')).id;
    await http().put(`/v1/cart/items/${a}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    await http().put(`/v1/cart/items/${b}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    // One of the two still available: the cart stays the other shop's.
    await prisma.listing.update({ where: { id: a }, data: { status: 'WITHDRAWN' } });
    expect((await http().put(`/v1/cart/items/${other}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(409)).body.error.code).toBe('CART_OTHER_SHOP');
    // Neither any more: the dead lines go and the new copy starts the cart.
    await prisma.listing.update({ where: { id: b }, data: { status: 'WITHDRAWN' } });
    await http().put(`/v1/cart/items/${other}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    const res = await http().get('/v1/cart').set('Cookie', reader.cookie).expect(200);
    expect(res.body.store).toEqual(expect.objectContaining({ name: 'Feuillets' }));
    expect(res.body.items.map((i: { copy: { listingId: string } }) => i.copy.listingId)).toEqual([other]);
    expect(res.body.booksXaf).toBe(4000);
  });

  it('a copy of a shop no longer approved is not named, and cannot be added', async () => {
    const reader = await world.reader('pending');
    const hidden = await world.shop('Librairie Cachée');
    const copy = (await world.copy(hidden.id, 2, 5000)).id;
    await http().put(`/v1/cart/items/${copy}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    await prisma.store.update({ where: { id: hidden.id }, data: { status: 'PENDING', submittedAt: new Date() } });
    const res = await http().get('/v1/cart').set('Cookie', reader.cookie).expect(200);
    expect(res.body.store).toBeNull();
    expect(res.body.items[0]).toMatchObject({ copy: { store: null, inStock: false }, available: 0 });
    expect(JSON.stringify(res.body)).not.toContain('Librairie Cachée');
    expect((await http().put(`/v1/cart/items/${copy}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(409)).body.error.code).toBe('COPY_UNAVAILABLE');
  });

  it('deleting the account empties the cart and touches no other reader', async () => {
    const reader = await world.reader('gone');
    const stays = await world.reader('stays');
    await http().put(`/v1/cart/items/${twoLeft}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    await http().put(`/v1/cart/items/${twoLeft}`).set('Cookie', stays.cookie).send({ quantity: 1 }).expect(200);
    deletedIds.push(reader.id);
    await http().delete('/v1/me').set('Cookie', reader.cookie).send({ confirmation: 'SUPPRIMER', current: READER_PASS }).expect(204);
    expect(await prisma.cart.count({ where: { userId: reader.id } })).toBe(0);
    expect(await prisma.cartItem.count({ where: { cart: { userId: stays.id } } })).toBe(1);
  });

  it('a deleted draft takes its cart line with it (cascade)', async () => {
    const reader = await world.reader('draft');
    const draft = await world.copy(page237.id, 1, 2000, 'Mistiriijo');
    await http().put(`/v1/cart/items/${draft.id}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    await prisma.listing.delete({ where: { id: draft.id } });
    expect((await http().get('/v1/cart').set('Cookie', reader.cookie).expect(200)).body.items).toEqual([]);
  });
});
