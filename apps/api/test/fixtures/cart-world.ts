import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { PrismaService } from '../../src/prisma/prisma.service.js';
import { createWork } from './works.js';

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
    const res = await http().post('/v1/auth/register').send({ name: `Aïcha ${label}`, email, password: READER_PASS }).expect(201);
    const user = await prisma().user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    return { id: user.id, cookie: cookieHeader(res) };
  }

  /** A seed-like shop (no owner, APPROVED by default). */
  async function shop(name: string, district = 'Bastos') {
    return prisma().store.create({ data: { slug: `${prefix}${randomUUID().slice(0, 8)}`, name, district, address: `Rue de ${name}, ${district}` } });
  }

  /** A published copy of a new work at `storeId`. */
  async function copy(storeId: string, quantity: number, priceXaf: number, title = 'Les Impatientes') {
    const book = await createWork(
      prisma(),
      { slug: `${prefix}${randomUUID().slice(0, 8)}`, title, author: 'Djaïli Amadou Amal' },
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

  return { http, reader, shop, copy, cleanUp };
}
