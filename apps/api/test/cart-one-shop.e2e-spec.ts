import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cartWorld } from './fixtures/cart-world.js';

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'cart1shop-e2e-';

type Line = { copy: { listingId: string }; quantity: number; available: number; state: string };
type Cart = { store: { name: string; city: string } | null; items: Line[]; booksXaf: number; count: number; suggestions: { listingId: string }[] };

describe('/v1/cart (story 07-02): quantities, removal, replace, states, suggestions, count', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const world = cartWorld(PREFIX, () => app, () => prisma);
  const { http } = world;
  let page237: { id: string; slug: string };
  let feuillets: { id: string; slug: string };
  let threeLeft: string;
  let other: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    page237 = await world.shop('Page 237');
    feuillets = await world.shop('Feuillets', 'Akwa');
    await prisma.store.update({ where: { id: feuillets.id }, data: { city: 'DOUALA' } });
    threeLeft = (await world.copy(page237.id, 3, 7500)).id;
    other = (await world.copy(feuillets.id, 2, 4000, 'Ville cruelle')).id;
  });

  afterAll(async () => {
    await world.cleanUp();
    await app.close();
  });

  const readCart = async (cookie: string): Promise<Cart> => (await http().get('/v1/cart').set('Cookie', cookie).expect(200)).body as Cart;

  it('quantity above available is refused', async () => {
    const reader = await world.reader('qty');
    await http().put(`/v1/cart/items/${threeLeft}`).set('Cookie', reader.cookie).send({ quantity: 3 }).expect(200);
    const res = await http().put(`/v1/cart/items/${threeLeft}`).set('Cookie', reader.cookie).send({ quantity: 4 }).expect(409);
    expect(res.body.error).toMatchObject({ code: 'QUANTITY_UNAVAILABLE', details: { available: 3 } });
    const cart = await readCart(reader.cookie);
    expect(cart.items.map((i) => i.quantity)).toEqual([3]);
    expect(cart.count).toBe(3);
  });

  it('removing the last line frees the shop', async () => {
    const reader = await world.reader('last');
    await http().put(`/v1/cart/items/${threeLeft}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    await http().delete(`/v1/cart/items/${threeLeft}`).set('Cookie', reader.cookie).expect(204);
    // Idempotent: the line is already gone.
    await http().delete(`/v1/cart/items/${threeLeft}`).set('Cookie', reader.cookie).expect(204);
    const cart = await readCart(reader.cookie);
    expect(cart).toMatchObject({ store: null, items: [], booksXaf: 0, count: 0, suggestions: [] });
    expect(await prisma.cart.count({ where: { userId: reader.id } })).toBe(0);
    // Any shop now: no conflict.
    await http().put(`/v1/cart/items/${other}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
  });

  it('DELETE /v1/cart empties it; on an empty cart it is still 204', async () => {
    const reader = await world.reader('empty');
    await http().delete('/v1/cart').set('Cookie', reader.cookie).expect(204);
    await http().put(`/v1/cart/items/${threeLeft}`).set('Cookie', reader.cookie).send({ quantity: 2 }).expect(200);
    await http().delete('/v1/cart').set('Cookie', reader.cookie).expect(204);
    expect((await readCart(reader.cookie)).items).toEqual([]);
  });

  it('replace empties then adds', async () => {
    const reader = await world.reader('replace');
    await http().put(`/v1/cart/items/${threeLeft}`).set('Cookie', reader.cookie).send({ quantity: 2 }).expect(200);
    const conflict = await http().put(`/v1/cart/items/${other}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(409);
    // The drawer names the cart's shop: the API is the one place that knows it.
    expect(conflict.body.error).toMatchObject({ code: 'CART_OTHER_SHOP', details: { store: { name: 'Page 237', slug: page237.slug } } });

    const res = await http().put(`/v1/cart/items/${other}`).query({ replace: 'true' }).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    expect(res.body.items.map((i: Line) => i.copy.listingId)).toEqual([other]);
    expect(res.body.store).toMatchObject({ name: 'Feuillets', city: 'DOUALA' });
    expect(res.body.count).toBe(1);
    expect(await prisma.cartItem.count({ where: { cart: { userId: reader.id } } })).toBe(1);

    // A replace whose copy cannot be added leaves the cart as it was.
    const none = (await world.copy(page237.id, 0, 3000, 'Walaande')).id;
    await http().put(`/v1/cart/items/${none}`).query({ replace: 'true' }).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(409);
    expect((await readCart(reader.cookie)).items.map((i) => i.copy.listingId)).toEqual([other]);

    // Only `true` or `false`: anything else is refused, never read as a replace.
    await http().put(`/v1/cart/items/${threeLeft}`).query({ replace: 'yes' }).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(400);
  });

  it('line states', async () => {
    const reader = await world.reader('states');
    const shop = await world.shop('Les Lignes');
    const ok = (await world.copy(shop.id, 3, 3000, 'Ok')).id;
    const low = (await world.copy(shop.id, 2, 3000, 'Low')).id;
    const soldOut = (await world.copy(shop.id, 1, 3000, 'Sold')).id;
    const withdrawn = (await world.copy(shop.id, 2, 3000, 'Gone')).id;
    for (const [id, quantity] of [[ok, 1], [low, 2], [soldOut, 1], [withdrawn, 1]] as const) {
      await http().put(`/v1/cart/items/${id}`).set('Cookie', reader.cookie).send({ quantity }).expect(200);
    }
    // Sold meanwhile, a copy less, withdrawn by its seller.
    await prisma.listing.update({ where: { id: soldOut }, data: { quantity: 0 } });
    await prisma.listing.update({ where: { id: low }, data: { quantity: 1 } });
    await prisma.listing.update({ where: { id: withdrawn }, data: { status: 'WITHDRAWN' } });

    const cart = await readCart(reader.cookie);
    expect(cart.items.map((i) => [i.copy.listingId, i.state, i.available])).toEqual([
      [ok, 'OK', 3],
      [low, 'LOW', 1],
      [soldOut, 'SOLD_OUT', 0],
      [withdrawn, 'WITHDRAWN', 0],
    ]);

    // A `LOW` line (2 asked, 1 left), review 1 as decided: a lowering still above what is
    // available stays refused (the cart never saves more than the shop has), lowering to what is
    // available is saved and the line is `OK` again.
    const above = await http().put(`/v1/cart/items/${low}`).set('Cookie', reader.cookie).send({ quantity: 2 }).expect(409);
    expect(above.body.error).toMatchObject({ code: 'QUANTITY_UNAVAILABLE', details: { available: 1 } });
    await http().put(`/v1/cart/items/${low}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    const lowered = await readCart(reader.cookie);
    expect(lowered.items.find((i) => i.copy.listingId === low)).toMatchObject({ quantity: 1, state: 'OK', available: 1 });

    // The shop no longer approved: every line is withdrawn, no suggestion, no shop named.
    await prisma.store.update({ where: { id: shop.id }, data: { status: 'PENDING', submittedAt: new Date() } });
    const hidden = await readCart(reader.cookie);
    expect(hidden.items.map((i) => i.state)).toEqual(['WITHDRAWN', 'WITHDRAWN', 'WITHDRAWN', 'WITHDRAWN']);
    expect(hidden.store).toBeNull();
    expect(hidden.suggestions).toEqual([]);
  });

  it('suggestions: same shop, in stock, not in cart, at most 4', async () => {
    const reader = await world.reader('sugg');
    const shop = await world.shop('Page 238');
    const inCart = (await world.copy(shop.id, 2, 5000, 'Dans le panier')).id;
    // Six others in stock, one sold out, one withdrawn, one draft, one of another shop.
    const prices = [6000, 8000, 8500, 5000, 9000, 9500];
    const six: string[] = [];
    for (const [i, price] of prices.entries()) six.push((await world.copy(shop.id, 1, price, `Autre ${i}`)).id);
    const soldOut = (await world.copy(shop.id, 0, 1000, 'Épuisé')).id;
    const withdrawn = (await world.copy(shop.id, 1, 1000, 'Retiré')).id;
    await prisma.listing.update({ where: { id: withdrawn }, data: { status: 'WITHDRAWN' } });
    const draft = (await world.copy(shop.id, 1, 1000, 'Brouillon')).id;
    await prisma.listing.update({ where: { id: draft }, data: { status: 'DRAFT' } });
    await http().put(`/v1/cart/items/${inCart}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);

    const cart = await readCart(reader.cookie);
    // Cheapest first: 5 000, 6 000, 8 000, 8 500.
    expect(cart.suggestions.map((s) => s.listingId)).toEqual([six[3], six[0], six[1], six[2]]);
    expect(cart.suggestions.map((s) => s.listingId)).not.toContain(inCart);
    for (const id of [soldOut, withdrawn, draft, threeLeft]) expect(cart.suggestions.map((s) => s.listingId)).not.toContain(id);

    // « + Ajouter » adds one: it leaves the suggestions and the summary counts it.
    const added = await http().put(`/v1/cart/items/${six[3]}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    expect(added.body.count).toBe(2);
    expect(added.body.booksXaf).toBe(10000);
    expect(added.body.suggestions.map((s: { listingId: string }) => s.listingId)).toEqual([six[0], six[1], six[2], six[4]]);
  });

  it('count: GET /v1/cart/count is the copies in the cart, 0 when empty, own reader only, 401 signed out', async () => {
    const reader = await world.reader('count');
    const stranger = await world.reader('stranger');
    expect((await http().get('/v1/cart/count').set('Cookie', reader.cookie).expect(200)).body).toEqual({ count: 0 });
    await http().put(`/v1/cart/items/${threeLeft}`).set('Cookie', reader.cookie).send({ quantity: 2 }).expect(200);
    expect((await http().get('/v1/cart/count').set('Cookie', reader.cookie).expect(200)).body).toEqual({ count: 2 });
    expect((await http().get('/v1/cart/count').set('Cookie', stranger.cookie).expect(200)).body).toEqual({ count: 0 });
    await http().get('/v1/cart/count').expect(401);
    await http().get('/v1/cart/count').query({ userId: reader.id }).set('Cookie', stranger.cookie).expect(400);
    // The removal routes are the session's too.
    await http().delete(`/v1/cart/items/${threeLeft}`).expect(401);
    await http().delete('/v1/cart').expect(401);
    await http().delete(`/v1/cart/items/${threeLeft}`).set('Cookie', stranger.cookie).expect(204);
    await http().delete('/v1/cart').set('Cookie', stranger.cookie).expect(204);
    expect((await http().get('/v1/cart/count').set('Cookie', reader.cookie).expect(200)).body).toEqual({ count: 2 });
  });

  it('count leaves out a line whose copy went back to draft, as the cart does (review 2)', async () => {
    const reader = await world.reader('count-draft');
    const drafted = (await world.copy(page237.id, 2, 3000, 'Le Ventre de l’Atlantique')).id;
    await http().put(`/v1/cart/items/${threeLeft}`).set('Cookie', reader.cookie).send({ quantity: 2 }).expect(200);
    await http().put(`/v1/cart/items/${drafted}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    expect((await http().get('/v1/cart/count').set('Cookie', reader.cookie).expect(200)).body).toEqual({ count: 3 });

    await prisma.listing.update({ where: { id: drafted }, data: { status: 'DRAFT' } });
    const cart = await readCart(reader.cookie);
    expect(cart.items.map((item) => item.copy.listingId)).toEqual([threeLeft]);
    expect(cart.count).toBe(2);
    expect((await http().get('/v1/cart/count').set('Cookie', reader.cookie).expect(200)).body).toEqual({ count: cart.count });
  });

  it('two puts of two shops at once on an empty cart: one 200, one 409 CART_OTHER_SHOP, one shop (review 2)', async () => {
    const reader = await world.reader('race-put');
    const answers = await Promise.all(
      [threeLeft, other].map((id) => http().put(`/v1/cart/items/${id}`).set('Cookie', reader.cookie).send({ quantity: 1 })),
    );
    expect(answers.map((res) => res.status).sort()).toEqual([200, 409]);
    expect(answers.find((res) => res.status === 409)!.body.error.code).toBe('CART_OTHER_SHOP');
    const cart = await readCart(reader.cookie);
    expect(cart.items).toHaveLength(1);
    const winner = answers.find((res) => res.status === 200)!.body as Cart;
    expect(cart.store!.name).toBe(winner.store!.name);
  });

  it('two replaces of two shops at once never mix shops (review 2)', async () => {
    const reader = await world.reader('race-replace');
    const own = (await world.copy(page237.id, 2, 2500, 'Ville cruelle')).id;
    await http().put(`/v1/cart/items/${own}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    const answers = await Promise.all(
      [threeLeft, other].map((id) => http().put(`/v1/cart/items/${id}`).query({ replace: 'true' }).set('Cookie', reader.cookie).send({ quantity: 1 })),
    );
    // Each replace runs alone under the cart's lock: both succeed, the last one's shop wins whole.
    expect(answers.map((res) => res.status)).toEqual([200, 200]);
    const cart = await readCart(reader.cookie);
    const shops = new Set(cart.items.map((item) => (item.copy as { store?: { name: string } | null }).store?.name));
    expect(shops.size).toBe(1);
    expect([...shops][0]).toBe(cart.store!.name);
    // Never both copies of the two shops together.
    expect(cart.items.map((item) => item.copy.listingId)).not.toEqual(expect.arrayContaining([threeLeft, other]));
  });

  it('two tabs: a quantity in one, a removal in the other — the last write wins (review 3)', async () => {
    const reader = await world.reader('two-tabs');
    await http().put(`/v1/cart/items/${threeLeft}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    // Tab A raises to 2, then tab B removes: the line is gone.
    await http().put(`/v1/cart/items/${threeLeft}`).set('Cookie', reader.cookie).send({ quantity: 2 }).expect(200);
    await http().delete(`/v1/cart/items/${threeLeft}`).set('Cookie', reader.cookie).expect(204);
    expect((await readCart(reader.cookie)).items).toEqual([]);
    // Tab B removes, then tab A (still showing the line) sends 3: the line is back at 3.
    await http().delete(`/v1/cart/items/${threeLeft}`).set('Cookie', reader.cookie).expect(204);
    await http().put(`/v1/cart/items/${threeLeft}`).set('Cookie', reader.cookie).send({ quantity: 3 }).expect(200);
    const cart = await readCart(reader.cookie);
    expect(cart.items.map((item) => [item.copy.listingId, item.quantity])).toEqual([[threeLeft, 3]]);
    expect(cart.count).toBe(3);
  });
});
