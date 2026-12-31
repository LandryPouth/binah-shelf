import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { PrismaService } from '../../src/prisma/prisma.service.js';
import { createWork } from './works.js';
import { TERMS_VERSION } from '../../src/identity/public/index.js';

/*
 * What the cart and order e2e files share (story 07-01): signed-in readers, shops and copies, all
 * under the file's own prefix, and their clean-up in the order the foreign keys ask (orders are
 * RESTRICT on their buyer and shop).
 */

export const READER_PASS = 'lecture8';

export function cookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown;
  const list = Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  return list.map((c) => c.split(';')[0]).join('; ');
}

export function cartWorld(prefix: string, app: () => INestApplication, prisma: () => PrismaService) {
  const http = () => request(app().getHttpServer());

  /** A new reader, signed in: their id and session cookie. */
  async function reader(label: string) {
    const email = `${prefix}${label}-${randomUUID().slice(0, 8)}@example.com`;
    const res = await http().post('/v1/auth/register').send({ name: `Aïcha ${label}`, email, password: READER_PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
    const user = await prisma().user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    return { id: user.id, cookie: cookieHeader(res) };
  }

  /**
   * A seed-like shop (no owner, APPROVED by default), open for pickup every day at any hour (story
   * 07-04: a pickup names one of its half-days), with no delivery zone.
   */
  async function shop(name: string, district = 'Bastos') {
    return prisma().store.create({
      data: {
        slug: `${prefix}${randomUUID().slice(0, 8)}`,
        name,
        district,
        address: `Rue de ${name}, ${district}`,
        pickupHours: { create: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, opensAt: 0, closesAt: 24 * 60 })) },
      },
    });
  }

  /**
   * `POST /v1/orders` for a pickup at the cart's shop on its first slot (story 07-04), as `/checkout`
   * sends it. An empty cart has no options: a slot key of the past, which the API never reaches.
   */
  function orderPickup(cookie: string, idempotencyKey: string = randomUUID()) {
    // The request is built once the checkout is read; it runs when awaited or `expect`ed (a
    // supertest Test is itself a thenable, so it is carried in an object, never resolved early).
    const ready = http()
      .get('/v1/checkout')
      .set('Cookie', cookie)
      .expect(200)
      .then((res) => {
        const slot = (res.body.options?.pickup.slots[0]?.key as string | undefined) ?? '2026-01-01-am';
        // The books total the page shows (review round 1 of 07-04: another total now is CART_CHANGED).
        const booksXaf = (res.body.cart?.booksXaf as number | undefined) ?? 0;
        // And the lines it lists (review round 2: another cart at the same total is CART_CHANGED too),
        // and the service fee it shows (story 08-03: another fee now is SERVICE_FEE_CHANGED).
        const serviceFeeXaf = (res.body.cart?.serviceFeeXaf as number | undefined) ?? 0;
        return { test: http().post('/v1/orders').set('Cookie', cookie).send(pickupBody(slot, idempotencyKey, booksXaf, cartKeyOfView(res.body.cart), serviceFeeXaf)) };
      });
    return {
      expect: (status: number): Promise<request.Response> => ready.then(({ test }) => test.expect(status)),
      then<A = request.Response, B = never>(onOk?: (res: request.Response) => A | PromiseLike<A>, onError?: (reason: unknown) => B | PromiseLike<B>): Promise<A | B> {
        return ready.then(({ test }) => test.then((res) => res)).then(onOk, onError);
      },
    };
  }

  /** A published copy of a new work at `storeId`, its printing in `language` (`fr`; null: not given). */
  async function copy(storeId: string, quantity: number, priceXaf: number, title = 'Les Impatientes', language: string | null = 'fr') {
    const book = await createWork(
      prisma(),
      { slug: `${prefix}${randomUUID().slice(0, 8)}`, title, author: 'Djaïli Amadou Amal', language },
      { publisher: 'Emmanuelle Collas', format: 'BROCHE', publishedYear: 2020 },
    );
    const listing = await prisma().listing.create({ data: { bookId: book.id, editionId: book.editionId, storeId, priceXaf, condition: 'VERY_GOOD', quantity } });
    return { id: listing.id, bookId: book.id, title };
  }

  /** Everything the file made: orders, carts, holds, copies, books, shops, sessions, readers (`deletedIds`: those anonymised, no longer under the prefix). */
  async function cleanUp(deletedIds: string[] = []) {
    const db = prisma();
    const users = await db.user.findMany({ where: { email: { startsWith: prefix, endsWith: '@example.com' } }, select: { id: true } });
    const userIds = [...users.map((u) => u.id), ...deletedIds];
    const stores = await db.store.findMany({ where: { slug: { startsWith: prefix } }, select: { id: true } });
    const storeIds = stores.map((s) => s.id);
    const books = await db.book.findMany({ where: { slug: { startsWith: prefix } }, select: { id: true } });
    await db.order.deleteMany({ where: { OR: [{ buyerId: { in: userIds } }, { storeId: { in: storeIds } }] } });
    await db.cart.deleteMany({ where: { OR: [{ userId: { in: userIds } }, { storeId: { in: storeIds } }] } });
    // Holds and movements go with their copies (cascade).
    await db.listing.deleteMany({ where: { storeId: { in: storeIds } } });
    await db.bookEdition.deleteMany({ where: { bookId: { in: books.map((b) => b.id) } } });
    await db.book.deleteMany({ where: { id: { in: books.map((b) => b.id) } } });
    await db.store.deleteMany({ where: { id: { in: storeIds } } });
    await db.session.deleteMany({ where: { userId: { in: userIds } } });
    await db.user.deleteMany({ where: { id: { in: userIds } } });
  }

  return { http, reader, shop, copy, orderPickup, cleanUp };
}

/** The body of a pickup order on `slot` (story 07-04), with the books total, the cart's lines and the service fee the page showed. */
export function pickupBody(slot: string, idempotencyKey: string = randomUUID(), booksXaf = 0, cartKey = '', serviceFeeXaf = 0) {
  return { idempotencyKey, mode: 'CUSTOMER_PICKUP', feeXaf: 0, booksXaf, serviceFeeXaf, cartKey, acceptTerms: true, pickupSlot: slot, recipient: { name: 'Aïcha N.', phone: '6 90 12 34 56' } };
}

/** `cartKey` of a cart as `GET /v1/cart` or `GET /v1/checkout` answers it, the way the page writes it (`-`: no language). */
export function cartKeyOfView(cart: { items?: Array<{ copy: { listingId: string; language?: string | null }; quantity: number }> } | null | undefined): string {
  return (cart?.items ?? [])
    .map((item) => `${item.copy.listingId}:${item.quantity}:${item.copy.language ?? '-'}`)
    .sort()
    .join(',');
}
