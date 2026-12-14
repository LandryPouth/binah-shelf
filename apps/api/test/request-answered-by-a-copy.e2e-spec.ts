import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import {
  type MailMessage,
  MailSender,
} from '../src/common/mail/mail-sender.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { eventually, requestWorld } from './fixtures/request-world.js';

const PREFIX = 'request-copy-';

class SilentMail extends MailSender {
  send(_message: MailMessage): Promise<void> {
    return Promise.resolve();
  }
}

type MineAnswer = {
  shopName: string;
  priceXaf: number;
  condition: string | null;
  copy: {
    listingId: string;
    book: { slug: string };
    inStock: boolean;
    withdrawn: boolean;
  } | null;
};

/**
 * Story 11-09: « Je l'ai » is a copy on sale. The studio's draft names the request; publishing it
 * records the answer with its copy, finds the request, and tells every waiting reader once, with
 * the book's link; « Mes demandes » shows the copy as it is now.
 */
describe('a request answered by a copy (story 11-09)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const world = requestWorld(
    PREFIX,
    () => app,
    () => prisma,
  );
  const http = () => world.http();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailSender)
      .useValue(new SilentMail())
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await world.cleanUp();
    await app.close();
  });

  const ask = async (cookie: string, body: Record<string, unknown>) =>
    (
      await http()
        .post('/v1/requests')
        .set('Cookie', cookie)
        .send({ city: 'YAOUNDE', ...body })
        .expect(201)
    ).body.id as string;
  const answersOf = async (cookie: string, id: string) =>
    (
      (await http().get('/v1/requests/mine').set('Cookie', cookie).expect(200))
        .body.items as Array<{
        id: string;
        status: string;
        answers: MineAnswer[];
      }>
    ).find((r) => r.id === id);

  it('criterion 1: a budget is refused as an unknown field, and never stored', async () => {
    const aicha = await world.reader('budget');
    const refused = await http()
      .post('/v1/requests')
      .set('Cookie', aicha.cookie)
      .send({ title: 'Ville cruelle', city: 'YAOUNDE', budgetXaf: 5000 })
      .expect(400);
    expect(refused.body.error.code).toBe('VALIDATION_FAILED');
    expect(
      refused.body.error.details.map((d: { field: string }) => d.field),
    ).toContain('budgetXaf');
    expect(
      await prisma.bookRequest.count({ where: { userId: aicha.id } }),
    ).toBe(0);
    const created = await http()
      .post('/v1/requests')
      .set('Cookie', aicha.cookie)
      .send({ title: 'Ville cruelle', city: 'YAOUNDE' })
      .expect(201);
    expect(created.body).not.toHaveProperty('budgetXaf');
  });

  it('criterion 3: the draft keeps the request it was opened for; a change of a copy never takes one', async () => {
    const aicha = await world.reader('draft');
    const page = await world.sellerShop('draft', 'Page 237', 'YAOUNDE');
    const id = await ask(aicha.cookie, { title: 'Le Monde s’effondre' });
    const draft = (
      await http()
        .post('/v1/seller/drafts')
        .set('Cookie', page.owner.cookie)
        .expect(201)
    ).body as { id: string; revision: number };
    expect(
      (
        await http()
          .patch(`/v1/seller/drafts/${draft.id}`)
          .set('Cookie', page.owner.cookie)
          .send({ revision: draft.revision, requestId: 'not-a-uuid' })
          .expect(400)
      ).body.error.code,
    ).toBe('VALIDATION_FAILED');
    const saved = await http()
      .patch(`/v1/seller/drafts/${draft.id}`)
      .set('Cookie', page.owner.cookie)
      .send({ revision: draft.revision, requestId: id })
      .expect(200);
    expect(saved.body.requestId).toBe(id);

    // A change of a published copy: the request is not taken, the publish answers nothing.
    const { published } = await world.answerByCopy(page, id);
    const copy = published.body as { id: string };
    const other = await ask(aicha.cookie, { title: 'Mission terminée' });
    const change = (
      await http()
        .post(`/v1/seller/listings/${copy.id}/draft`)
        .set('Cookie', page.owner.cookie)
        .expect(200)
    ).body as { id: string; revision: number };
    const changed = await http()
      .patch(`/v1/seller/drafts/${change.id}`)
      .set('Cookie', page.owner.cookie)
      .send({ revision: change.revision, requestId: other })
      .expect(200);
    expect(changed.body.requestId).toBeNull();
    expect(
      await prisma.requestAnswer.count({ where: { requestId: other } }),
    ).toBe(0);
  });

  it('criteria 3–4: publishing answers with the copy, finds the request, and tells each waiting reader once; a second shop adds itself, no second message', async () => {
    const aicha = await world.reader('found');
    const paul = await world.reader('found-paul');
    const awa = await world.reader('found-awa');
    const id = await ask(aicha.cookie, {
      title: 'Le Monde s’effondre',
      acceptedCondition: 'USED',
    });
    for (const fan of [paul, awa])
      await http()
        .post(`/v1/requests/${id}/support`)
        .set('Cookie', fan.cookie)
        .expect(200);
    const page = await world.sellerShop('found-page', 'Page 237', 'YAOUNDE');
    const kiosque = await world.sellerShop(
      'found-kiosque',
      'Kiosque Mokolo',
      'YAOUNDE',
    );

    const { published, book } = await world.answerByCopy(page, id, {
      condition: 'GOOD',
      priceXaf: 5500,
    });
    const copy = published.body as { id: string };
    expect(
      await prisma.requestAnswer.findFirstOrThrow({
        where: { requestId: id },
        select: { copyId: true, storeId: true, bookId: true },
      }),
    ).toEqual({
      copyId: copy.id,
      storeId: page.shop.id,
      bookId: book.id,
    });
    expect(
      await prisma.bookRequest.findUniqueOrThrow({
        where: { id },
        select: {
          status: true,
          bookId: true,
          foundShopName: true,
          foundPriceXaf: true,
        },
      }),
    ).toEqual({
      status: 'FOUND',
      bookId: book.id,
      foundShopName: 'Page 237',
      foundPriceXaf: 5500,
    });
    // One REQUEST_FOUND each: the reader and both « moi aussi ».
    const found = await eventually(
      () =>
        prisma.notification.findMany({
          where: { kind: 'REQUEST_FOUND', refId: id },
          select: { userId: true, status: true },
        }),
      (rows) =>
        rows.length === 3 &&
        rows.every(
          (row) => row.status !== 'QUEUED' && row.status !== 'SENDING',
        ),
    );
    expect(found.map((row) => row.userId).sort()).toEqual(
      [aicha.id, paul.id, awa.id].sort(),
    );

    // Another shop publishes the same book: it joins the answers, nobody is told again.
    const second = (
      await world.answerByCopy(kiosque, id, {
        condition: 'VERY_GOOD',
        priceXaf: 4800,
        book,
      })
    ).published;
    const kiosqueCopy = second.body as { id: string };
    expect(
      await prisma.notification.count({
        where: { kind: 'REQUEST_FOUND', refId: id },
      }),
    ).toBe(3);
    const mine = await answersOf(aicha.cookie, id);
    expect(mine?.status).toBe('FOUND');
    expect(
      mine?.answers
        .map((a) => [
          a.shopName,
          a.condition,
          a.priceXaf,
          a.copy?.listingId,
          a.copy?.book.slug,
        ])
        .sort((x, y) => String(x[0]).localeCompare(String(y[0]))),
    ).toEqual([
      ['Kiosque Mokolo', 'VERY_GOOD', 4800, kiosqueCopy.id, book.slug],
      ['Page 237', 'GOOD', 5500, copy.id, book.slug],
    ]);
  });

  it('criterion 5: a copy withdrawn or sold out reads « Plus disponible », and the request stays found', async () => {
    const aicha = await world.reader('gone');
    const id = await ask(aicha.cookie, { title: 'Une vie de boy' });
    const page = await world.sellerShop('gone-page', 'Page 237', 'YAOUNDE');
    const copy = (await world.answerByCopy(page, id)).published.body as {
      id: string;
    };
    expect((await answersOf(aicha.cookie, id))?.answers[0]?.copy).toMatchObject(
      { listingId: copy.id, inStock: true, withdrawn: false },
    );

    await http()
      .post(`/v1/seller/listings/${copy.id}/withdraw`)
      .set('Cookie', page.owner.cookie)
      .expect(200);
    const after = await answersOf(aicha.cookie, id);
    expect(after?.status).toBe('FOUND');
    expect(after?.answers[0]).toMatchObject({
      shopName: 'Page 237',
      copy: { listingId: copy.id, inStock: false, withdrawn: true },
    });
    // Deleted outright, the answer stays, without its copy (« Prix proposé »).
    await prisma.listingPhoto.deleteMany({ where: { listingId: copy.id } });
    await prisma.listing.delete({ where: { id: copy.id } });
    expect((await answersOf(aicha.cookie, id))?.answers[0]).toMatchObject({
      shopName: 'Page 237',
      priceXaf: 5500,
      copy: null,
    });
  });

  it('criterion 6: each row says how many readers wait for it, and « Les plus demandés » is ordered by it', async () => {
    const aicha = await world.reader('demand');
    const page = await world.sellerShop('demand-page', 'Page 237', 'YAOUNDE');
    const once = await ask(aicha.cookie, {
      title: 'Trois prétendants, un mari',
    });
    const thrice = await ask(aicha.cookie, {
      title: 'Le Pauvre Christ de Bomba',
    });
    for (const label of ['demand-1', 'demand-2']) {
      const fan = await world.reader(label);
      await http()
        .post(`/v1/requests/${thrice}/support`)
        .set('Cookie', fan.cookie)
        .expect(200);
    }
    const items = (
      await http()
        .get('/v1/seller/requests?tab=popular')
        .set('Cookie', page.owner.cookie)
        .expect(200)
    ).body.items as Array<{ id: string; readers: number }>;
    const ours = items.filter((item) => item.id === once || item.id === thrice);
    expect(ours).toEqual([
      expect.objectContaining({ id: thrice, readers: 3 }),
      expect.objectContaining({ id: once, readers: 1 }),
    ]);
    const readers = items.map((item) => item.readers);
    expect(readers).toEqual([...readers].sort((a, b) => b - a));
  });
});
