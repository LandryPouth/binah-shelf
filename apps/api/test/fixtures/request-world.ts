import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { PrismaService } from '../../src/prisma/prisma.service.js';
import { cookieHeader, READER_PASS } from './cart-world.js';

/*
 * What the request and notification e2e files share (story 11-01): signed-in readers, approved
 * shops owned by signed-in sellers, all under the file's own prefix, and their clean-up.
 */
export function requestWorld(prefix: string, app: () => INestApplication, prisma: () => PrismaService) {
  const http = () => request(app().getHttpServer());

  /** A new reader, signed in: their id and session cookie. */
  async function reader(label: string) {
    const email = `${prefix}${label}-${randomUUID().slice(0, 8)}@example.com`;
    const res = await http().post('/v1/auth/register').send({ name: `Aïcha ${label}`, email, password: READER_PASS }).expect(201);
    const user = await prisma().user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    return { id: user.id, cookie: cookieHeader(res) };
  }

  /** A shop of `city` owned by a new signed-in seller: APPROVED unless `status` says otherwise. */
  async function sellerShop(label: string, name: string, city: 'YAOUNDE' | 'DOUALA', status: 'APPROVED' | 'PENDING' = 'APPROVED') {
    const owner = await reader(`owner-${label}`);
    await prisma().user.update({ where: { id: owner.id }, data: { role: 'SELLER', emailVerifiedAt: new Date() } });
    const shop = await prisma().store.create({
      data: { slug: `${prefix}${randomUUID().slice(0, 8)}`, name, district: 'Bastos', city, ownerId: owner.id, status, ...(status === 'APPROVED' ? { reviewedAt: new Date(), reviewedById: owner.id } : {}) },
    });
    return { owner, shop };
  }

  /** A verified WhatsApp number for `userId`, as epic 03's code leaves it. */
  async function verifiedNumber(userId: string, phoneE164: string) {
    const at = new Date();
    await prisma().phoneVerification.create({
      data: { userId, phoneE164, codeHash: 'a'.repeat(64), createdAt: at, expiresAt: at, consumedAt: at, verifiedAt: at },
    });
  }

  /**
   * A verified number the reader said yes for, every kind on (story 11-03), as « Ce qu'on vous
   * envoie » leaves it: what a reader needs to be sent anything.
   */
  async function consentedNumber(userId: string, phoneE164: string) {
    await verifiedNumber(userId, phoneE164);
    await prisma().notificationConsent.create({ data: { userId, phoneE164, consentedAt: new Date() } });
    await prisma().notificationPreference.createMany({
      data: (['ORDER_TRACKING', 'SHELF_PRICE_DROP', 'SHELF_BACK_IN_STOCK', 'REQUEST_ANSWERED'] as const).map((kind) => ({ userId, kind, enabled: true })),
    });
  }

  async function cleanUp(deletedIds: string[] = []) {
    const db = prisma();
    const users = await db.user.findMany({ where: { email: { startsWith: prefix, endsWith: '@example.com' } }, select: { id: true } });
    const userIds = [...users.map((u) => u.id), ...deletedIds];
    const stores = await db.store.findMany({ where: { slug: { startsWith: prefix } }, select: { id: true } });
    const storeIds = stores.map((s) => s.id);
    await db.notification.deleteMany({ where: { userId: { in: userIds } } });
    await db.requestAnswer.deleteMany({ where: { storeId: { in: storeIds } } });
    await db.bookRequest.deleteMany({ where: { userId: { in: userIds } } });
    await db.store.deleteMany({ where: { id: { in: storeIds } } });
    await db.phoneVerification.deleteMany({ where: { userId: { in: userIds } } });
    await db.session.deleteMany({ where: { userId: { in: userIds } } });
    await db.user.deleteMany({ where: { id: { in: userIds } } });
  }

  /**
   * Waits until another connection of this database waits on a row lock (a transaction the test
   * holds open blocks it), or `timeoutMs` passes: the code under test may also never wait.
   */
  async function lockWaitOrTimeout(timeoutMs: number): Promise<boolean> {
    const until = Date.now() + timeoutMs;
    while (Date.now() < until) {
      const [row] = await prisma().$queryRaw<Array<{ waiting: number }>>`
        SELECT count(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock' AND pid <> pg_backend_pid()`;
      if ((row?.waiting ?? 0) > 0) return true;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    return false;
  }

  return { http, reader, sellerShop, verifiedNumber, consentedNumber, lockWaitOrTimeout, cleanUp };
}

/** Polls `read` until `done` holds (a notification is delivered after the answer's response). */
export async function eventually<T>(read: () => Promise<T>, done: (value: T) => boolean, timeoutMs = 5_000): Promise<T> {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (done(value) || Date.now() > until) return value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}
