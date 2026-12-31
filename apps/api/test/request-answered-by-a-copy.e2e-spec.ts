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
  byCopy: boolean;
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
    // The studio names it (review 11-09): « Pour la demande « … » · 1 lecteur », nothing typed yet.
    expect(saved.body.request).toEqual({ id, title: 'Le Monde s’effondre', acceptedCondition: 'ANY', readers: 1, mismatch: null });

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
    // A title of its own: the earlier tests' copies of « Le Monde s’effondre » are the same book (story 15-11).
    const id = await ask(aicha.cookie, {
      title: 'Le Malaise',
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
    expect(mine?.answers.every((a) => a.byCopy)).toBe(true);
    // A « moi aussi » sees the same copies under « Demandes que vous soutenez » (review 11-09).
    const supported = (await http().get('/v1/requests/mine').set('Cookie', paul.cookie).expect(200)).body.supported as Array<{ id: string; answers: MineAnswer[] }>;
    expect(
      supported
        .find((r) => r.id === id)
        ?.answers.map((a) => a.copy?.listingId)
        .sort(),
    ).toEqual([copy.id, kiosqueCopy.id].sort());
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
    // « Trouvé chez Page 237 · 5 500 F » follows the copy (review 11-09): withdrawn, nobody reads it on sale, here or on « Trouvés ».
    expect((after as { found?: unknown } | undefined)?.found).toBeNull();
    const foundTab = (await http().get('/v1/requests?tab=found&city=YAOUNDE').expect(200)).body.items as Array<{ id: string; found: unknown }>;
    expect(foundTab.find((r) => r.id === id)?.found ?? null).toBeNull();
    expect(after?.answers[0]).toMatchObject({
      shopName: 'Page 237',
      copy: { listingId: copy.id, inStock: false, withdrawn: true },
    });
    // Deleted outright, the answer stays, without its copy, and still a copy's (« Plus disponible », never « Prix proposé »).
    await prisma.listingPhoto.deleteMany({ where: { listingId: copy.id } });
    await prisma.listing.delete({ where: { id: copy.id } });
    expect((await answersOf(aicha.cookie, id))?.answers[0]).toMatchObject({
      shopName: 'Page 237',
      priceXaf: 5500,
      byCopy: true,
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

  it('review 11-09 P1: a copy of another book than the request names is published alone: no answer, no « found », nobody told', async () => {
    const aicha = await world.reader('other-book');
    const page = await world.sellerShop('other-book', 'Page 237', 'YAOUNDE');
    const asked = await world.work('L’Aventure ambiguë');
    const id = await ask(aicha.cookie, { title: 'L’Aventure ambiguë', bookSlug: asked.slug });
    const other = await world.work('Les Bouts de bois de Dieu');

    // The studio says it before « Publier »: the title typed is another book's.
    const { draftId } = await world.readyDraft(page, id, { book: other });
    const draft = (await http().get(`/v1/seller/drafts/${draftId}`).set('Cookie', page.owner.cookie).expect(200)).body as { request: { mismatch: string | null; title: string } };
    expect(draft.request).toMatchObject({ title: 'L’Aventure ambiguë', mismatch: 'BOOK' });

    const published = await world.publish(page, draftId);
    expect(published.status).toBe(200);
    const copy = published.body as { id: string };
    expect(await prisma.listing.findUniqueOrThrow({ where: { id: copy.id }, select: { status: true, bookId: true } })).toEqual({ status: 'PUBLISHED', bookId: other.id });
    expect(await prisma.requestAnswer.count({ where: { requestId: id } })).toBe(0);
    expect(await prisma.bookRequest.findUniqueOrThrow({ where: { id }, select: { status: true, bookId: true } })).toEqual({ status: 'OPEN', bookId: asked.id });
    expect(await prisma.notification.count({ where: { refId: id } })).toBe(0);

    // The same book answers it.
    await world.answerByCopy(page, id, { book: asked });
    expect(await prisma.bookRequest.findUniqueOrThrow({ where: { id }, select: { status: true } })).toEqual({ status: 'FOUND' });
  });

  it('review 11-09 round 2 (P2): a typed request (no catalogue pick) is answered only by a copy of its title; another title is published alone, said beforehand', async () => {
    const aicha = await world.reader('typed');
    const page = await world.sellerShop('typed-page', 'Page 237', 'YAOUNDE');
    const id = await ask(aicha.cookie, { title: 'Une vie de boy' });
    const other = await world.work('Le Pauvre Christ de Bomba');

    // The shop changed the title « Je l'ai » prefilled: the studio says the copy will not answer.
    const { draftId } = await world.readyDraft(page, id, { book: other });
    const draft = (await http().get(`/v1/seller/drafts/${draftId}`).set('Cookie', page.owner.cookie).expect(200)).body as { request: { mismatch: string | null } };
    expect(draft.request.mismatch).toBe('BOOK');
    expect((await world.publish(page, draftId)).status).toBe(200);
    expect(await prisma.requestAnswer.count({ where: { requestId: id } })).toBe(0);
    expect(await prisma.bookRequest.findUniqueOrThrow({ where: { id }, select: { status: true, bookId: true } })).toEqual({ status: 'OPEN', bookId: null });
    expect(await prisma.notification.count({ where: { refId: id } })).toBe(0);

    // The title asked for (folded: case and accents aside) answers it and names its book.
    const right = await world.work('UNE VIE DE BOY');
    const second = await world.readyDraft(page, id, { book: right });
    const ready = (await http().get(`/v1/seller/drafts/${second.draftId}`).set('Cookie', page.owner.cookie).expect(200)).body as { request: { mismatch: string | null } };
    expect(ready.request.mismatch).toBeNull();
    expect((await world.publish(page, second.draftId)).status).toBe(200);
    expect(await prisma.bookRequest.findUniqueOrThrow({ where: { id }, select: { status: true, bookId: true } })).toEqual({ status: 'FOUND', bookId: right.id });
  });

  it('review 11-09 round 2 (P3): the studio checks the author as the publish resolves the work: an author changed is another book', async () => {
    const aicha = await world.reader('author');
    const page = await world.sellerShop('author-page', 'Page 237', 'YAOUNDE');
    const asked = await world.work('Ville cruelle');
    const id = await ask(aicha.cookie, { title: 'Ville cruelle', bookSlug: asked.slug });

    const { draftId } = await world.readyDraft(page, id, { book: { ...asked, author: 'Beti' }, byTitleOnly: true });
    const draft = (await http().get(`/v1/seller/drafts/${draftId}`).set('Cookie', page.owner.cookie).expect(200)).body as { request: { mismatch: string | null } };
    expect(draft.request.mismatch).toBe('BOOK');
    const published = await world.publish(page, draftId);
    expect(published.status).toBe(200);
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: (published.body as { id: string }).id }, select: { bookId: true } })).bookId).not.toBe(asked.id);
    expect(await prisma.requestAnswer.count({ where: { requestId: id } })).toBe(0);
  });

  it('review 11-09 round 2 (P3): « Je l\'ai » as the web sends it, the title and author alone, resolves the request\'s book and answers it', async () => {
    const aicha = await world.reader('prefill');
    const page = await world.sellerShop('prefill-page', 'Page 237', 'YAOUNDE');
    // A title no other work of the file has: `workOf` takes the oldest work of a title and author.
    const asked = await world.work('Le Lys et le Flamboyant');
    const id = await ask(aicha.cookie, { title: 'Le Lys et le Flamboyant', bookSlug: asked.slug });

    const { draftId } = await world.readyDraft(page, id, { book: asked, byTitleOnly: true });
    const draft = (await http().get(`/v1/seller/drafts/${draftId}`).set('Cookie', page.owner.cookie).expect(200)).body as { request: { mismatch: string | null } };
    expect(draft.request.mismatch).toBeNull();
    const published = await world.publish(page, draftId);
    expect(published.status).toBe(200);
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: (published.body as { id: string }).id }, select: { bookId: true } })).bookId).toBe(asked.id);
    expect(await prisma.bookRequest.findUniqueOrThrow({ where: { id }, select: { status: true } })).toEqual({ status: 'FOUND' });
  });

  it('review 11-09 P2: a found request reads « found » to the shops and is no new demand in the navigation', async () => {
    const aicha = await world.reader('fresh');
    const page = await world.sellerShop('fresh-page', 'Page 237', 'YAOUNDE');
    const kiosque = await world.sellerShop('fresh-kiosque', 'Kiosque Mokolo', 'YAOUNDE');
    const count = async () => (await http().get('/v1/seller/requests/count').set('Cookie', kiosque.owner.cookie).expect(200)).body.fresh as number;
    const before = await count();
    const id = await ask(aicha.cookie, { title: 'Ville cruelle' });
    expect(await count()).toBe(before + 1);
    await world.answerByCopy(page, id);
    expect(await count()).toBe(before);
    const rows = (await http().get('/v1/seller/requests?tab=popular').set('Cookie', kiosque.owner.cookie).expect(200)).body.items as Array<{ id: string; found: boolean }>;
    expect(rows.find((r) => r.id === id)).toMatchObject({ found: true });
  });

  it('review 11-09 P2: a condition the reader refuses publishes the copy alone, said beforehand; « Ne plus lier » drops the request', async () => {
    const aicha = await world.reader('cond');
    const page = await world.sellerShop('cond-page', 'Page 237', 'YAOUNDE');
    const id = await ask(aicha.cookie, { title: 'Une si longue lettre', acceptedCondition: 'NEW_ONLY' });

    const { draftId } = await world.readyDraft(page, id, { condition: 'GOOD' });
    const draft = (await http().get(`/v1/seller/drafts/${draftId}`).set('Cookie', page.owner.cookie).expect(200)).body as { revision: number; request: { mismatch: string | null } };
    expect(draft.request.mismatch).toBe('CONDITION');
    const published = await world.publish(page, draftId);
    expect(published.status).toBe(200);
    expect(await prisma.requestAnswer.count({ where: { requestId: id } })).toBe(0);
    expect((await prisma.bookRequest.findUniqueOrThrow({ where: { id } })).status).toBe('OPEN');

    // « Ne plus lier »: the draft no longer names it, and its publish answers nothing even in a condition it accepts.
    const second = await world.readyDraft(page, id, { condition: 'NEW' });
    const kept = (await http().get(`/v1/seller/drafts/${second.draftId}`).set('Cookie', page.owner.cookie).expect(200)).body as { revision: number; request: { mismatch: string | null } };
    expect(kept.request.mismatch).toBeNull();
    const unlinked = await http().patch(`/v1/seller/drafts/${second.draftId}`).set('Cookie', page.owner.cookie).send({ revision: kept.revision, requestId: null }).expect(200);
    expect(unlinked.body).toMatchObject({ requestId: null, request: null });
    expect((await world.publish(page, second.draftId)).status).toBe(200);
    expect(await prisma.requestAnswer.count({ where: { requestId: id } })).toBe(0);
  });
});
