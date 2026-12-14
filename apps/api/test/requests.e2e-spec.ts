import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { type MailMessage, MailSender } from '../src/common/mail/mail-sender.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { READER_PASS } from './fixtures/cart-world.js';
import { requestWorld } from './fixtures/request-world.js';

const PREFIX = 'requests-';
const DAY_MS = 24 * 3600_000;

class SilentMail extends MailSender {
  send(_message: MailMessage): Promise<void> {
    return Promise.resolve();
  }
}

/** The `rules` the 400 names for `field` (`details: [{ field, rules }]`). */
const rulesOf = (body: { error?: { details?: { field: string; rules: string[] }[] } }, field: string) =>
  (body.error?.details ?? []).filter((d) => d.field === field).flatMap((d) => d.rules);

describe('/v1/requests and /v1/seller/requests (stories 11-01, 11-09): ask, answer with a copy, see it', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const world = requestWorld(PREFIX, () => app, () => prisma);
  const http = () => world.http();
  const deletedIds: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(MailSender).useValue(new SilentMail()).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await world.cleanUp(deletedIds);
    await app.close();
  });

  const post = (cookie: string, body: object) =>
    http().post('/v1/requests').set('Cookie', cookie).send(body);
  const mine = async (cookie: string) =>
    (await http().get('/v1/requests/mine').set('Cookie', cookie).expect(200))
      .body.items as Array<Record<string, unknown>>;
  const shopList = (cookie: string) =>
    http().get('/v1/seller/requests').set('Cookie', cookie);
  /** « Je l'ai » (story 11-09): the shop publishes a copy from a draft naming the request; the publish's response. */
  const byCopy = async (
    seller: Parameters<typeof world.answerByCopy>[0],
    id: string,
    priceXaf = 5500,
  ) => (await world.answerByCopy(seller, id, { priceXaf })).published;

  it('reader posts and reads own request', async () => {
    const aicha = await world.reader('aicha');
    const created = await post(aicha.cookie, { title: '  Le Monde   s’effondre ', city: 'YAOUNDE' }).expect(201);
    expect(created.body).toMatchObject({ title: 'Le Monde s’effondre', city: 'YAOUNDE', status: 'OPEN', answers: [] });
    const items = await mine(aicha.cookie);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ id: created.body.id, title: 'Le Monde s’effondre', city: 'YAOUNDE', status: 'OPEN', answers: [] });
    const { createdAt, expiresAt } = items[0] as { createdAt: string; expiresAt: string };
    expect(Date.parse(expiresAt) - Date.parse(createdAt)).toBe(60 * DAY_MS);
    // Another reader sees none of it.
    const other = await world.reader('other');
    expect(await mine(other.cookie)).toEqual([]);
    // Signed out: 401.
    await http().get('/v1/requests/mine').expect(401);
    await http().post('/v1/requests').send({ title: 'Le Monde s’effondre', city: 'YAOUNDE' }).expect(401);
  });

  it('shops see their city only, never the reader', async () => {
    const aicha = await world.reader('aicha-city');
    const { body } = await post(aicha.cookie, { title: 'Les Soleils des indépendances', city: 'YAOUNDE' }).expect(201);
    const page = await world.sellerShop('page', 'Page 237 e2e', 'YAOUNDE');
    const feuillets = await world.sellerShop('feuillets', 'Feuillets e2e', 'DOUALA');

    const seen = (await shopList(page.owner.cookie).expect(200)).body.items as Array<Record<string, unknown>>;
    const row = seen.find((item) => item.id === body.id);
    expect(row).toEqual({
      id: body.id,
      title: 'Les Soleils des indépendances',
      author: null,
      details: null,
      city: 'YAOUNDE',
      createdAt: expect.any(String),
      readers: 1,
      acceptedCondition: 'ANY',
      school: false,
      found: false,
      onMyShelves: false,
      suggestedPriceXaf: null,
      book: null,
      answeredByMe: false,
      reportedByMe: false,
      myPriceXaf: null,
      myAnswer: null,
    });
    // Never the reader: no id, no name, anywhere in the answer.
    const raw = JSON.stringify(seen);
    expect(raw).not.toContain(aicha.id);
    expect(raw).not.toContain('Aïcha');

    const elsewhere = (await shopList(feuillets.owner.cookie).expect(200)).body.items as Array<{ id: string }>;
    expect(elsewhere.map((item) => item.id)).not.toContain(body.id);

    // A reader, and a shop awaiting approval: 403.
    expect((await shopList(aicha.cookie).expect(403)).body.error.code).toBe(
      'FORBIDDEN',
    );
    const pending = await world.sellerShop(
      'pending',
      'En attente e2e',
      'YAOUNDE',
      'PENDING',
    );
    expect(
      (await shopList(pending.owner.cookie).expect(403)).body.error.code,
    ).toBe('SHOP_NOT_APPROVED');
  });

  it('a copy published for the request answers it, once per shop; a shop of another city, or no request, publishes alone (11-09)', async () => {
    const aicha = await world.reader('aicha-answer');
    const { body } = await post(aicha.cookie, { title: 'Le Monde s’effondre', city: 'YAOUNDE' }).expect(201);
    const page = await world.sellerShop('page-a', 'Page 237', 'YAOUNDE');
    const feuillets = await world.sellerShop('feuillets-a', 'Feuillets', 'DOUALA');

    const first = await world.answerByCopy(page, body.id, { priceXaf: 5500 });
    const copy = first.published.body as { id: string };
    expect(
      await prisma.requestAnswer.findMany({
        where: { requestId: body.id },
        select: {
          copyId: true,
          priceXaf: true,
          condition: true,
          availability: true,
        },
      }),
    ).toEqual([
      {
        copyId: copy.id,
        priceXaf: 5500,
        condition: 'GOOD',
        availability: null,
      },
    ]);
    const [request] = await mine(aicha.cookie);
    expect(request).toMatchObject({
      status: 'FOUND',
      answers: [
        {
          shopName: 'Page 237',
          priceXaf: 5500,
          condition: 'GOOD',
          availability: null,
          copy: { listingId: copy.id, inStock: true },
        },
      ],
    });

    // A second copy of the same shop, of the book found: still one answer, now naming the last copy.
    const again = (await world.answerByCopy(page, body.id, { priceXaf: 5000, book: first.book })).published.body as { id: string };
    expect(
      await prisma.requestAnswer.findMany({
        where: { requestId: body.id },
        select: { copyId: true, priceXaf: true },
      }),
    ).toEqual([{ copyId: again.id, priceXaf: 5000 }]);
    // Douala never sees a Yaoundé request: its copy is published, nothing answered.
    const elsewhere = (await byCopy(feuillets, body.id)).body as { id: string };
    expect(await prisma.listing.count({ where: { id: elsewhere.id } })).toBe(1);
    // No such request: the copy is published alone.
    await byCopy(page, '00000000-0000-4000-8000-000000000000');
    expect(
      await prisma.requestAnswer.count({ where: { requestId: body.id } }),
    ).toBe(1);
  });

  it('a request no longer open, or past its 60 days, is 404 to a shop and out of its list', async () => {
    const aicha = await world.reader('aicha-closed');
    const page = await world.sellerShop('page-c', 'Page 237 c', 'YAOUNDE');
    const closed = (await post(aicha.cookie, { title: 'Ville cruelle', city: 'YAOUNDE' }).expect(201)).body.id as string;
    const expired = (await post(aicha.cookie, { title: 'Mission terminée', city: 'YAOUNDE' }).expect(201)).body.id as string;
    await prisma.bookRequest.update({ where: { id: closed }, data: { status: 'CLOSED' } });
    await prisma.bookRequest.update({ where: { id: expired }, data: { createdAt: new Date(Date.now() - 61 * DAY_MS), expiresAt: new Date(Date.now() - DAY_MS) } });
    const ids = ((await shopList(page.owner.cookie).expect(200)).body.items as Array<{ id: string }>).map((item) => item.id);
    expect(ids).not.toContain(closed);
    expect(ids).not.toContain(expired);
    // A copy published for either is published alone.
    await byCopy(page, closed);
    await byCopy(page, expired);
    expect(
      await prisma.requestAnswer.count({
        where: { requestId: { in: [closed, expired] } },
      }),
    ).toBe(0);
  });

  it('copies published at once for one request: one answer per shop, one REQUEST_FOUND (11-09)', async () => {
    const aicha = await world.reader('aicha-race');
    const { body } = await post(aicha.cookie, { title: 'Une vie de boy', city: 'YAOUNDE' }).expect(201);
    const page = await world.sellerShop('page-r', 'Page 237 r', 'YAOUNDE');
    const other = await world.sellerShop('other-r', 'Autre r', 'YAOUNDE');
    // The drafts are ready one after the other, all of one book; the three « Publier » land at once.
    const book = await world.work('Une vie de boy');
    const drafts = [
      await world.readyDraft(page, body.id, { priceXaf: 4000, book }),
      await world.readyDraft(page, body.id, { priceXaf: 4100, book }),
      await world.readyDraft(other, body.id, { priceXaf: 3900, book }),
    ];
    const results = await Promise.all([
      world.publish(page, drafts[0]!.draftId),
      world.publish(page, drafts[1]!.draftId),
      world.publish(other, drafts[2]!.draftId),
    ]);
    const statuses = results.map((r) => r.status);
    expect(statuses, JSON.stringify(results.map((r) => r.body))).toEqual([
      200, 200, 200,
    ]);
    expect(
      await prisma.requestAnswer.count({ where: { requestId: body.id } }),
    ).toBe(2);
    expect(
      await prisma.notification.count({
        where: { kind: 'REQUEST_FOUND', userId: aicha.id },
      }),
    ).toBe(1);
  });

  it('a title with only spaces, over 120 characters, or holding contact details is refused, and nothing is written', async () => {
    const aicha = await world.reader('aicha-guard');
    const cases: Array<[object, string, string]> = [
      [{ title: '    ', city: 'YAOUNDE' }, 'title', 'VALIDATION_FAILED'],
      [{ title: 'x'.repeat(121), city: 'YAOUNDE' }, 'title', 'VALIDATION_FAILED'],
      [{ title: 'Le Monde s’effondre', city: 'PARIS' }, 'city', 'VALIDATION_FAILED'],
      [{ title: 'Le Monde s’effondre', city: 'YAOUNDE', userId: aicha.id }, 'userId', 'VALIDATION_FAILED'],
    ];
    for (const [sent, field] of cases) {
      const res = await post(aicha.cookie, sent).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
      expect(res.body.error.details.map((d: { field: string }) => d.field)).toContain(field);
    }
    expect(rulesOf((await post(aicha.cookie, { title: 'Appelez le 6 77 12 34 56', city: 'YAOUNDE' }).expect(400)).body, 'title')).toEqual(['TEXT_CONTAINS_PHONE']);
    expect(rulesOf((await post(aicha.cookie, { title: 'Voir https://exemple.cm/livre', city: 'YAOUNDE' }).expect(400)).body, 'title')).toEqual(['TEXT_CONTAINS_LINK']);
    // Years and tome numbers stay allowed.
    await post(aicha.cookie, { title: 'Astérix tome 12 (1971)', city: 'YAOUNDE' }).expect(201);
    expect(await prisma.bookRequest.count({ where: { userId: aicha.id } })).toBe(1);
  });

  it('a deleted reader’s requests leave the shops’ list at once, answers and notifications included', async () => {
    const aicha = await world.reader('aicha-gone');
    const { body } = await post(aicha.cookie, { title: 'Le Vieux Nègre et la Médaille', city: 'YAOUNDE' }).expect(201);
    const page = await world.sellerShop('page-g', 'Page 237 g', 'YAOUNDE');
    await byCopy(page, body.id, 3000);
    await http()
      .delete('/v1/me')
      .set('Cookie', aicha.cookie)
      .send({ confirmation: 'SUPPRIMER', current: READER_PASS })
      .expect(204);
    deletedIds.push(aicha.id);
    const ids = ((await shopList(page.owner.cookie).expect(200)).body.items as Array<{ id: string }>).map((item) => item.id);
    expect(ids).not.toContain(body.id);
    expect(await prisma.bookRequest.count({ where: { userId: aicha.id } })).toBe(0);
    expect(await prisma.requestAnswer.count({ where: { requestId: body.id } })).toBe(0);
    expect(await prisma.notification.count({ where: { userId: aicha.id } })).toBe(0);
  });

  it('a copy published while the reader’s account is being deleted is published alone, and no notification is left (review 11-01 round 2, 11-09)', async () => {
    const aicha = await world.reader('aicha-deleting');
    const { body } = await post(aicha.cookie, { title: 'Ville cruelle', city: 'YAOUNDE' }).expect(201);
    const page = await world.sellerShop('page-d', 'Page 237 d', 'YAOUNDE');
    // The draft is ready before the deletion starts (review 11-09 round 2): only « Publier » meets it,
    // and it must wait on the reader's account the deletion holds.
    const { draftId } = await world.readyDraft(page, body.id, { priceXaf: 2500 });
    let answering!: Promise<{ status: number }>;
    await prisma.$transaction(
      async (tx) => {
        // The deletion's first step, the account row; its hooks follow in the same transaction.
        await tx.user.update({
          where: { id: aicha.id },
          data: { deletedAt: new Date(), name: 'Compte supprimé' },
        });
        answering = world.publish(page, draftId).then((res) => res);
        expect(await world.lockWaitOrTimeout(5_000)).toBe(true);
        await tx.notification.deleteMany({ where: { userId: aicha.id } });
        await tx.bookRequest.deleteMany({ where: { userId: aicha.id } });
      },
      { timeout: 10_000 },
    );
    expect((await answering).status).toBe(200);
    expect(
      await prisma.notification.count({ where: { userId: aicha.id } }),
    ).toBe(0);
    expect(
      await prisma.requestAnswer.count({ where: { requestId: body.id } }),
    ).toBe(0);
  });

  it('after a reload, the shop’s row still shows its price (myPriceXaf)', async () => {
    const aicha = await world.reader('aicha-price');
    const { body } = await post(aicha.cookie, { title: 'Mission terminée', city: 'YAOUNDE' }).expect(201);
    const page = await world.sellerShop('page-p', 'Page 237 p', 'YAOUNDE');
    const before = (await shopList(page.owner.cookie).expect(200)).body
      .items as Array<{
      id: string;
      answeredByMe: boolean;
      myPriceXaf: number | null;
    }>;
    expect(before.find((item) => item.id === body.id)).toMatchObject({
      answeredByMe: false,
      myPriceXaf: null,
    });
    await byCopy(page, body.id, 4200);
    const after = (await shopList(page.owner.cookie).expect(200)).body
      .items as Array<{
      id: string;
      answeredByMe: boolean;
      myPriceXaf: number | null;
    }>;
    expect(after.find((item) => item.id === body.id)).toMatchObject({
      answeredByMe: true,
      myPriceXaf: 4200,
    });
  });
});
