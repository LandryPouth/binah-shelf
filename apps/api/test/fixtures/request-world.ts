import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { BookCondition } from '../../src/generated/prisma/enums.js';
import { NotificationsService } from '../../src/notifications/public/index.js';
import type { PrismaService } from '../../src/prisma/prisma.service.js';
import { cookieHeader, READER_PASS } from './cart-world.js';
import { createWork } from './works.js';
import { TERMS_VERSION } from '../../src/identity/public/index.js';

/** A work and its edition, as `createWork` answers it. */
type Work = {
  id: string;
  slug: string;
  title: string;
  author: string | null;
  editionId: string;
};

/*
 * What the request and notification e2e files share (story 11-01): signed-in readers, approved
 * shops owned by signed-in sellers, all under the file's own prefix, and their clean-up.
 */
export function requestWorld(prefix: string, app: () => INestApplication, prisma: () => PrismaService) {
  const http = () => request(app().getHttpServer());

  /** A new reader, signed in: their id and session cookie. */
  async function reader(label: string) {
    const email = `${prefix}${label}-${randomUUID().slice(0, 8)}@example.com`;
    const res = await http().post('/v1/auth/register').send({ name: `Aïcha ${label}`, email, password: READER_PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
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

  /**
   * An answer as stories 11-01 and 11-05 wrote them (a price, no copy), with its `REQUEST_ANSWERED`
   * queued in the same transaction and delivered after the commit, as `POST …/answer` did. Since
   * story 11-09 nothing writes one any more, but the rows of before stay, and so do their queued
   * messages: the outbox's own tests start from one.
   */
  async function legacyAnswer(
    storeId: string,
    requestId: string,
    data: {
      priceXaf?: number;
      condition?: BookCondition;
      availability?: 'IN_SHOP' | 'ORDER_7_DAYS';
    } = {},
  ) {
    const notifications = app().get(NotificationsService);
    const queued = await prisma().$transaction(async (tx) => {
      const request = await tx.bookRequest.findUniqueOrThrow({
        where: { id: requestId },
        select: { userId: true },
      });
      const answer = await tx.requestAnswer.create({
        data: {
          requestId,
          storeId,
          priceXaf: data.priceXaf ?? 5500,
          condition: data.condition ?? 'NEW',
          availability: data.availability ?? 'IN_SHOP',
        },
      });
      return notifications.notify(tx, {
        userId: request.userId,
        kind: 'REQUEST_ANSWERED',
        ref: { type: 'RequestAnswer', id: answer.id },
      });
    });
    await queued.deliver();
  }

  /**
   * « Je l'ai » (story 11-09): the shop puts a copy of `book` (a new work of the prefix unless given)
   * on sale from the studio, on a draft that names the request, and publishes it. Answers the
   * publish's response (the copy; its status checked, 200 unless `copy.status` says otherwise) and the book.
   */
  async function answerByCopy(
    seller: { owner: { cookie: string }; shop: { id: string } },
    requestId: string,
    copy: {
      condition?: BookCondition;
      priceXaf?: number;
      book?: Work;
      byTitleOnly?: boolean;
      status?: number;
    } = {},
  ): Promise<{ published: request.Response; book: Work; draftId: string }> {
    const { draftId, book } = await readyDraft(seller, requestId, copy);
    const published = await publish(seller, draftId);
    if (published.status !== (copy.status ?? 200))
      throw new Error(
        `publish answered ${published.status}: ${JSON.stringify(published.body)}`,
      );
    return { published, book, draftId };
  }

  /** The studio's draft « Je l'ai » opens, filled and ready to publish (`answerByCopy` without the publish). */
  async function readyDraft(
    seller: { owner: { cookie: string }; shop: { id: string } },
    requestId: string,
    copy: { condition?: BookCondition; priceXaf?: number; book?: Work; byTitleOnly?: boolean; language?: string } = {},
  ) {
    // As « Je l'ai » prefills the studio: the book of the request's title (review 11-09 round 2: a
    // typed request is answered only by a copy of the title it asks for).
    const asked = await prisma().bookRequest.findUnique({ where: { id: requestId }, select: { title: true } });
    const book = copy.book ?? (await work(asked?.title ?? 'Le Monde s’effondre'));
    const upload = await prisma().photoUpload.create({
      data: {
        storeId: seller.shop.id,
        publicId: `${process.env.CLOUDINARY_FOLDER}/listings/${randomUUID()}`,
        status: 'READY',
        bytes: 1000,
        format: 'jpg',
        width: 1500,
        height: 2000,
        version: 1796411361n,
        readyAt: new Date(),
      },
    });
    const draft = (
      await http()
        .post('/v1/seller/drafts')
        .set('Cookie', seller.owner.cookie)
        .expect(201)
    ).body as { id: string; revision: number };
    await http()
      .patch(`/v1/seller/drafts/${draft.id}`)
      .set('Cookie', seller.owner.cookie)
      .send({
        revision: draft.revision,
        requestId,
        book: { title: book.title, author: book.author ?? 'Auteur e2e', ...(copy.language && { language: copy.language }) },
        // `byTitleOnly`: what the web's « Je l'ai » sends, the title and author alone, the studio resolving the work.
        ...(copy.byTitleOnly ? {} : { fromEditionId: book.editionId }),
        copy: {
          condition: copy.condition ?? 'GOOD',
          priceXaf: copy.priceXaf ?? 5500,
        },
        photoUploadIds: [upload.id],
      })
      .expect(200);
    return { draftId: draft.id, book };
  }

  /** « Publier » the draft `draftId`: the response, whatever its status. */
  async function publish(
    seller: { owner: { cookie: string } },
    draftId: string,
  ): Promise<request.Response> {
    return http()
      .post(`/v1/seller/drafts/${draftId}/publish`)
      .set('Cookie', seller.owner.cookie);
  }

  /** A work of the prefix (cleaned up with the rest). */
  async function work(title: string): Promise<Work> {
    return createWork(prisma(), {
      slug: `${prefix}${randomUUID().slice(0, 8)}`,
      title,
      author: 'Mongo Beti',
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
    // Story 11-09: the copies the shops published, their drafts, uploads, and the prefix's works.
    await db.listingDraft.deleteMany({ where: { storeId: { in: storeIds } } });
    await db.listing.deleteMany({ where: { storeId: { in: storeIds } } });
    await db.photoUpload.deleteMany({ where: { storeId: { in: storeIds } } });
    // The editions the shops proposed by publishing typed fields (`workOf`), then the prefix's works and
    // the works those publishes created, once no edition is left on them.
    const proposed = await db.bookEdition.findMany({ where: { proposedByStoreId: { in: storeIds } }, select: { bookId: true } });
    await db.bookEdition.deleteMany({ where: { proposedByStoreId: { in: storeIds } } });
    const books = await db.book.findMany({
      where: { OR: [{ slug: { startsWith: prefix } }, { id: { in: proposed.map((e) => e.bookId) }, editions: { none: {} } }] },
      select: { id: true },
    });
    await db.bookEdition.deleteMany({
      where: { bookId: { in: books.map((b) => b.id) } },
    });
    await db.book.deleteMany({ where: { id: { in: books.map((b) => b.id) } } });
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

  return {
    http,
    reader,
    sellerShop,
    verifiedNumber,
    consentedNumber,
    legacyAnswer,
    answerByCopy,
    readyDraft,
    publish,
    work,
    lockWaitOrTimeout,
    cleanUp,
  };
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
