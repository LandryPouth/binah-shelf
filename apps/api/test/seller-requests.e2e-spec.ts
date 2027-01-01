import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { type MailMessage, MailSender } from '../src/common/mail/mail-sender.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { requestWorld } from './fixtures/request-world.js';
import { createWork } from './fixtures/works.js';
import { pairWorld } from './fixtures/pair.js';

const PREFIX = 'seller-req-';

/** 8 random letters for a title: all-digit hex beside « 1 » reads as a phone number, and the API refuses it. */
const letters = () => randomUUID().slice(0, 8).replace(/\d/g, (d) => 'ghijklmnop'[Number(d)]!);

class SilentMail extends MailSender {
  send(_message: MailMessage): Promise<void> {
    return Promise.resolve();
  }
}

type Row = { id: string; onMyShelves: boolean; suggestedPriceXaf: number | null; readers: number; myAnswer: unknown; book: unknown };

describe('/v1/seller/requests (story 11-05): tabs, green dot, the full answer, the count, « Signaler », the table of contents', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const world = requestWorld(PREFIX, () => app, () => prisma);
  const http = () => world.http();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(MailSender).useValue(new SilentMail()).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    const stores = (await prisma.store.findMany({ where: { slug: { startsWith: PREFIX } }, select: { id: true } })).map((s) => s.id);
    const books = (await prisma.book.findMany({ where: { slug: { startsWith: PREFIX } }, select: { id: true } })).map((b) => b.id);
    await prisma.listingDraft.deleteMany({ where: { storeId: { in: stores } } });
    await prisma.listing.deleteMany({ where: { OR: [{ storeId: { in: stores } }, { bookId: { in: books } }] } });
    await prisma.photoUpload.deleteMany({ where: { storeId: { in: stores } } });
    await world.cleanUp();
    await prisma.bookEdition.deleteMany({ where: { bookId: { in: books } } });
    await prisma.book.deleteMany({ where: { id: { in: books } } });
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
  const tab = (cookie: string, name?: string) =>
    http()
      .get(`/v1/seller/requests${name ? `?tab=${name}` : ''}`)
      .set('Cookie', cookie);
  const rows = async (cookie: string, name?: string) =>
    (await tab(cookie, name).expect(200)).body as {
      items: Row[];
      counts: Record<string, number>;
    };
  /** « Je l'ai » (story 11-09): a copy published from a draft naming the request; the publish's response. */
  const byCopy = async (
    seller: Parameters<typeof world.answerByCopy>[0],
    id: string,
    copy: Parameters<typeof world.answerByCopy>[2] = {},
  ) => (await world.answerByCopy(seller, id, copy)).published;
  const book = (title: string, author = 'Cheikh Hamidou Kane') =>
    createWork(prisma, {
      slug: `${PREFIX}${randomUUID().slice(0, 8)}`,
      title,
      author,
    });
  /** A copy of `work` at `storeId`: published (in stock unless `quantity` 0), or a draft never published. */
  const listed = (storeId: string, work: { id: string; editionId: string }, priceXaf: number, extra: { quantity?: number; draft?: boolean } = {}) =>
    prisma.listing.create({
      data: {
        storeId,
        bookId: work.id,
        editionId: work.editionId,
        priceXaf,
        condition: 'GOOD',
        quantity: extra.quantity ?? 1,
        ...(extra.draft ? { status: 'DRAFT', publishedAt: null } : {}),
      },
    });
  const readyUpload = (storeId: string) =>
    prisma.photoUpload.create({
      data: {
        storeId,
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

  it('mine-shelves lists books the shop had', async () => {
    const reader = await world.reader('shelves');
    const page = await world.sellerShop('page', 'Page 237', 'YAOUNDE');
    const feuillets = await world.sellerShop('feuillets', 'Feuillets', 'YAOUNDE');
    const other = await world.sellerShop('other', 'Autre', 'YAOUNDE');
    const monde = await book('Le Monde s’effondre', 'Chinua Achebe');
    // Page 237 had it once (sold out since); Feuillets only drafted it, never published.
    await listed(page.shop.id, monde, 5000, { quantity: 0 });
    await listed(feuillets.shop.id, monde, 5000, { draft: true });
    // Two copies in stock elsewhere: the suggestion is their median, rounded down to 100 F.
    await listed(other.shop.id, monde, 4000);
    await listed(other.shop.id, monde, 5050);
    const linked = await ask(reader.cookie, {
      title: 'Le Monde s’effondre',
      bookSlug: (
        await prisma.book.findUniqueOrThrow({ where: { id: monde.id } })
      ).slug,
    });
    const school = await ask(reader.cookie, {
      title: 'Ville cruelle',
      school: true,
    });
    const bare = await ask(reader.cookie, { title: 'Mission terminée' });

    const pageShelves = await rows(page.owner.cookie, 'mine-shelves');
    expect(pageShelves.items.map((r) => r.id)).toContain(linked);
    expect(pageShelves.items.find((r) => r.id === linked)).toMatchObject({
      onMyShelves: true,
      suggestedPriceXaf: 4500,
      readers: 1,
    });
    expect(pageShelves.items.map((r) => r.id)).not.toContain(school);
    expect(
      (await rows(feuillets.owner.cookie, 'mine-shelves')).items.map(
        (r) => r.id,
      ),
    ).not.toContain(linked);
    // Feuillets sees it among the most wanted, without the dot: never another shop's history.
    const feuilletsAll = await rows(feuillets.owner.cookie);
    expect(feuilletsAll.items.find((r) => r.id === linked)).toMatchObject({
      onMyShelves: false,
      suggestedPriceXaf: 4500,
    });
    // No offer of its book, no budget any more (11-09): no suggestion.
    expect(feuilletsAll.items.find((r) => r.id === school)).toMatchObject({
      suggestedPriceXaf: null,
    });
    expect(feuilletsAll.items.find((r) => r.id === bare)).toMatchObject({
      suggestedPriceXaf: null,
    });

    // « Scolaire », « Mes réponses », and the counts.
    expect(
      (await rows(page.owner.cookie, 'school')).items.map((r) => r.id),
    ).toEqual(expect.arrayContaining([school]));
    expect(
      (await rows(page.owner.cookie, 'school')).items.map((r) => r.id),
    ).not.toContain(linked);
    const copy = (await byCopy(page, bare, { priceXaf: 3800 })).body as {
      id: string;
    };
    const answered = await rows(page.owner.cookie, 'answered');
    expect(answered.items.map((r) => r.id)).toEqual([bare]);
    expect(answered.items[0]!.myAnswer).toEqual({
      priceXaf: 3800,
      condition: 'GOOD',
      availability: null,
      answeredAt: expect.any(String),
      copyId: copy.id,
    });
    // The copy linked `bare` to its book, now on Page 237's shelves too (11-09).
    expect(answered.counts).toMatchObject({ mineShelves: 2, answered: 1 });
    expect(answered.counts.school).toBeGreaterThanOrEqual(1);
    expect(answered.counts.popular).toBeGreaterThanOrEqual(3);
    // « Demandé N fois » (11-09): a « moi aussi » counts, and puts a request first among the most wanted.
    const fan = await world.reader('fan');
    await http()
      .post(`/v1/requests/${school}/support`)
      .set('Cookie', fan.cookie)
      .expect((res) => expect([200, 201, 204]).toContain(res.status));
    const popular = await rows(page.owner.cookie, 'popular');
    expect(popular.items[0]).toMatchObject({ id: school, readers: 2 });
    await tab(page.owner.cookie, 'everything').expect(400);
  });

  it('story 15-14, criterion 13: a request for the other title of a book the shop published is among its books, counted, with the green dot', async () => {
    const pairs = pairWorld(`${PREFIX}pair-`, () => prisma);
    const reader = await world.reader('pair');
    const admin = await world.reader('pair-admin');
    const had = await world.sellerShop('pair-had', 'Houseboy et Cie', 'DOUALA');
    const other = await world.sellerShop('pair-other', 'Ailleurs', 'DOUALA');
    const tag = randomUUID().slice(0, 8);
    const fr = await pairs.printing(`Une vie de boy ${tag}`, `Ferdinand Oyono ${tag}`, 'fr', { cover: false });
    const en = await pairs.printing(`Houseboy ${tag}`, `Ferdinand Oyono ${tag}`, 'en', { cover: false });
    // Published once, withdrawn since: still a book the shop has had.
    const copy = await pairs.copy(en, had.shop.id, 2500);
    await prisma.listing.update({ where: { id: copy.id }, data: { status: 'WITHDRAWN' } });
    const aliasId = await pairs.join(fr, en);
    const id = await ask(reader.cookie, { title: fr.title, bookSlug: fr.slug, city: 'DOUALA' });
    try {
      const mine = await rows(had.owner.cookie, 'mine-shelves');
      expect(mine.items.map((row) => [row.id, row.onMyShelves])).toEqual([[id, true]]);
      expect(mine.counts.mineShelves).toBe(1);
      expect((await rows(had.owner.cookie)).items.find((row) => row.id === id)!.onMyShelves).toBe(true);
      const theirs = await rows(other.owner.cookie, 'mine-shelves');
      expect(theirs.items).toEqual([]);
      expect(theirs.counts.mineShelves).toBe(0);
      // « Retirer ce titre »: two books again.
      await pairs.separate(aliasId, admin.id);
      const after = await rows(had.owner.cookie, 'mine-shelves');
      expect(after.items).toEqual([]);
      expect(after.counts.mineShelves).toBe(0);
    } finally {
      await prisma.bookRequest.deleteMany({ where: { id } });
      await pairs.cleanUp();
    }
  });

  it('condition must be accepted: a copy the request refuses answers nothing, and is published alone (review 11-09)', async () => {
    const reader = await world.reader('condition');
    const page = await world.sellerShop('page-cond', 'Page 237', 'YAOUNDE');
    const newOnly = await ask(reader.cookie, {
      title: 'Une si longue lettre',
      acceptedCondition: 'NEW_ONLY',
    });
    const used = await ask(reader.cookie, {
      title: 'Le Vieux Nègre et la Médaille',
      acceptedCondition: 'USED',
    });

    const refusedNew = (await byCopy(page, newOnly, { condition: 'GOOD' })).body as { id: string };
    const refusedUsed = (await byCopy(page, used, { condition: 'NEW' })).body as { id: string };
    expect(
      await prisma.requestAnswer.count({
        where: { requestId: { in: [newOnly, used] } },
      }),
    ).toBe(0);
    // Both copies on sale, the requests still open, no draft left to fix.
    expect(
      await prisma.listing.count({ where: { id: { in: [refusedNew.id, refusedUsed.id] }, status: 'PUBLISHED' } }),
    ).toBe(2);
    expect(
      await prisma.bookRequest.count({ where: { id: { in: [newOnly, used] }, status: 'OPEN' } }),
    ).toBe(2);

    const created = (
      await byCopy(page, newOnly, { condition: 'NEW', priceXaf: 5500 })
    ).body as { id: string };
    const second = (
      await byCopy(page, used, { condition: 'VERY_GOOD', priceXaf: 3000 })
    ).body as { id: string };
    const mine = (
      await http()
        .get('/v1/requests/mine')
        .set('Cookie', reader.cookie)
        .expect(200)
    ).body.items as Array<{ id: string; answers: unknown[] }>;
    // « Page 237 · Neuf · 5 500 F · Voir le livre ».
    expect(mine.find((r) => r.id === newOnly)?.answers).toEqual([
      {
        shopName: 'Page 237',
        condition: 'NEW',
        priceXaf: 5500,
        availability: null,
        byCopy: true,
        answeredAt: expect.any(String),
        copy: expect.objectContaining({
          listingId: created.id,
          condition: 'NEW',
          priceXaf: 5500,
          inStock: true,
        }),
      },
    ]);
    expect(mine.find((r) => r.id === used)?.answers).toEqual([
      {
        shopName: 'Page 237',
        condition: 'VERY_GOOD',
        priceXaf: 3000,
        availability: null,
        byCopy: true,
        answeredAt: expect.any(String),
        copy: expect.objectContaining({ listingId: second.id }),
      },
    ]);
  });

  it('a copy links an unlinked request to its book, and finds it at once (11-09)', async () => {
    const reader = await world.reader('link');
    const page = await world.sellerShop('page-link', 'Page 237', 'YAOUNDE');
    const feuillets = await world.sellerShop('feuillets-link', 'Feuillets', 'YAOUNDE');
    const aventure = await book('L’Aventure ambiguë');
    const other = await book('Les Bouts de bois de Dieu', 'Ousmane Sembène');
    const slugOf = async (id: string) => (await prisma.book.findUniqueOrThrow({ where: { id } })).slug;
    const id = await ask(reader.cookie, { title: 'L’aventure ambigue' });

    await byCopy(page, id, { book: aventure, priceXaf: 5000 });
    const linked = await prisma.bookRequest.findUniqueOrThrow({
      where: { id },
    });
    expect(linked).toMatchObject({
      bookId: aventure.id,
      status: 'FOUND',
      foundShops: 1,
      foundPriceXaf: 5000,
      foundShopName: 'Page 237',
    });
    expect(
      (
        await prisma.requestAnswer.findFirstOrThrow({
          where: { requestId: id, storeId: page.shop.id },
        })
      ).bookId,
    ).toBe(aventure.id);
    // A later copy of another book never relinks it.
    await byCopy(feuillets, id, { book: other });
    expect(
      (await prisma.bookRequest.findUniqueOrThrow({ where: { id } })).bookId,
    ).toBe(aventure.id);
    const row = (await rows(page.owner.cookie, 'answered')).items.find(
      (r) => r.id === id,
    );
    expect(row?.book).toEqual({
      slug: await slugOf(aventure.id),
      title: 'L’Aventure ambiguë',
      author: 'Cheikh Hamidou Kane',
    });
  });

  it('story 15-11 (criterion 12): a request linked to one printing is answered and found by a copy of the other; « Newport, Cal » is the same book', async () => {
    const reader = await world.reader('works');
    const page = await world.sellerShop('page-works', 'Page 237', 'YAOUNDE');
    const printing = (title: string, author: string, language: string) => createWork(prisma, { slug: `${PREFIX}${randomUUID().slice(0, 8)}`, title, author, language });
    const tag = letters();
    for (const [asked, offered, i] of [['en', 'fr', 1], ['fr', 'en', 2]] as const) {
      const linkedTo = await printing(`Profondeur ${tag} ${i}`, 'Cal Témoin', asked);
      const other = await printing(`Profondeur ${tag} ${i}`, 'Témoin, Cal', offered);
      const id = await ask(reader.cookie, { title: linkedTo.title, bookSlug: linkedTo.slug });

      // The draft typed « Newport, Cal » for a request typed « Cal Newport »: no « un autre livre ».
      // Its language typed (story 15-13): the copy joins that printing.
      const ready = await world.readyDraft(page, id, { book: { ...other, author: 'Témoin, Cal' }, byTitleOnly: true, language: offered });
      const draft = (await http().get(`/v1/seller/drafts/${ready.draftId}`).set('Cookie', page.owner.cookie).expect(200)).body as { request: { mismatch: string | null } };
      expect(draft.request.mismatch).toBeNull();
      await world.publish(page, ready.draftId).then((res) => expect(res.status).toBe(200));

      const request = await prisma.bookRequest.findUniqueOrThrow({ where: { id } });
      expect(request).toMatchObject({ status: 'FOUND', bookId: linkedTo.id, foundShops: 1 });
      expect((await prisma.requestAnswer.findFirstOrThrow({ where: { requestId: id, storeId: page.shop.id } })).bookId).toBe(other.id);
    }

    // No language typed and two printings (story 15-13): never a guess, a third printing with none, which answers too.
    const fr = await printing(`Profondeur ${tag} 3`, 'Cal Témoin', 'fr');
    const en = await printing(`Profondeur ${tag} 3`, 'Cal Témoin', 'en');
    const id = await ask(reader.cookie, { title: fr.title, bookSlug: fr.slug });
    const ready = await world.readyDraft(page, id, { book: fr, byTitleOnly: true });
    expect((await http().get(`/v1/seller/drafts/${ready.draftId}`).set('Cookie', page.owner.cookie).expect(200)).body.request.mismatch).toBeNull();
    await world.publish(page, ready.draftId).then((res) => expect(res.status).toBe(200));
    expect(await prisma.bookRequest.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'FOUND', bookId: fr.id });
    const { bookId } = await prisma.requestAnswer.findFirstOrThrow({ where: { requestId: id, storeId: page.shop.id } });
    expect([fr.id, en.id]).not.toContain(bookId);
    expect((await prisma.book.findUniqueOrThrow({ where: { id: bookId! } })).language).toBeNull();
  });

  it('story 15-11: a « Collectif » book groups with nothing: it is compared exactly, and only its own copy answers', async () => {
    const reader = await world.reader('collectif');
    const page = await world.sellerShop('page-collectif', 'Page 237', 'YAOUNDE');
    const title = `Mathématiques ${letters()}`;
    const printing = (language: string) => createWork(prisma, { slug: `${PREFIX}${randomUUID().slice(0, 8)}`, title, author: 'Collectif', language });
    const asked = await printing('fr');
    const other = await printing('en');
    const id = await ask(reader.cookie, { title, bookSlug: asked.slug });

    // Another author typed: another book, though « Auteurs divers » names nobody either.
    const wrong = await world.readyDraft(page, id, { book: { ...other, author: 'Auteurs divers' }, byTitleOnly: true });
    const draft = (await http().get(`/v1/seller/drafts/${wrong.draftId}`).set('Cookie', page.owner.cookie).expect(200)).body as { request: { mismatch: string | null } };
    expect(draft.request.mismatch).toBe('BOOK');

    // The other language's « Mathématiques » is another book: it answers nothing.
    await byCopy(page, id, { book: other });
    expect(await prisma.requestAnswer.count({ where: { requestId: id } })).toBe(0);
    expect((await prisma.bookRequest.findUniqueOrThrow({ where: { id } })).status).toBe('OPEN');

    // Its own copy answers it.
    await byCopy(page, id, { book: asked });
    expect((await prisma.bookRequest.findUniqueOrThrow({ where: { id } })).status).toBe('FOUND');
  });

  it('story 15-11: a « Collectif » title that would join another printing is warned about; what is not warned about answers', async () => {
    const reader = await world.reader('collectif-join');
    const page = await world.sellerShop('page-collectif-join', 'Page 237', 'YAOUNDE');
    const title = `Sciences ${letters()}`;
    const printing = (language: string) => createWork(prisma, { slug: `${PREFIX}${randomUUID().slice(0, 8)}`, title, author: 'Collectif', language });
    // The same title and author typed join the oldest: not the printing asked for.
    const oldest = await printing('fr');
    const asked = await printing('en');
    const id = await ask(reader.cookie, { title, bookSlug: asked.slug });
    const draftOf = async (draftId: string) =>
      (await http().get(`/v1/seller/drafts/${draftId}`).set('Cookie', page.owner.cookie).expect(200)).body as { revision: number; request: { mismatch: string | null } };
    const publishAnswers = async (draftId: string) => {
      await world.publish(page, draftId).then((res) => expect(res.status).toBe(200));
      expect((await prisma.requestAnswer.findFirstOrThrow({ where: { requestId: id, storeId: page.shop.id } })).bookId).toBe(asked.id);
    };

    const typed = await world.readyDraft(page, id, { book: asked, byTitleOnly: true });
    expect((await draftOf(typed.draftId)).request.mismatch).toBe('BOOK');
    // The oldest printing tapped as a suggestion: warned.
    const wrong = await world.readyDraft(page, id, { book: oldest });
    expect((await draftOf(wrong.draftId)).request.mismatch).toBe('BOOK');
    // The asked printing's own suggestion: no warning, and the publish answers.
    const tapped = await world.readyDraft(page, id, { book: asked });
    expect((await draftOf(tapped.draftId)).request.mismatch).toBeNull();
    await publishAnswers(tapped.draftId);

    // The asked printing's ISBN typed: the publish would join it too, and answers.
    const body = `978${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
    const isbn = `${body}${(10 - ([...body].reduce((total, digit, i) => total + Number(digit) * (i % 2 === 0 ? 1 : 3), 0) % 10)) % 10}`;
    await prisma.bookEdition.update({ where: { id: asked.editionId }, data: { isbn } });
    await http()
      .patch(`/v1/seller/drafts/${typed.draftId}`)
      .set('Cookie', page.owner.cookie)
      .send({ revision: (await draftOf(typed.draftId)).revision, book: { title, author: 'Collectif', isbn } })
      .expect(200);
    expect((await draftOf(typed.draftId)).request.mismatch).toBeNull();
    await publishAnswers(typed.draftId);
  });

  /** A request on the French « Collectif » printing of a new title, beside those of `others`; a draft's warning. */
  async function askedInFrench(label: string, ...others: string[]) {
    const reader = await world.reader(label);
    const page = await world.sellerShop(`page-${label}`, 'Page 237', 'YAOUNDE');
    const title = `Physique ${letters()}`;
    const printing = (language: string) => createWork(prisma, { slug: `${PREFIX}${randomUUID().slice(0, 8)}`, title, author: 'Collectif', language });
    const asked = await printing('fr');
    for (const language of others) await printing(language);
    const id = await ask(reader.cookie, { title, bookSlug: asked.slug });
    const mismatchOf = async (draftId: string) =>
      ((await http().get(`/v1/seller/drafts/${draftId}`).set('Cookie', page.owner.cookie).expect(200)).body as { request: { mismatch: string | null } }).request.mismatch;
    return { page, asked, id, mismatchOf };
  }

  it('story 15-13 (review P2-2): French only, a draft typed in English is warned about: its publish makes another book, which answers nothing', async () => {
    const { page, asked, id, mismatchOf } = await askedInFrench('langue-autre');
    const ready = await world.readyDraft(page, id, { book: asked, byTitleOnly: true, language: 'en' });
    expect(await mismatchOf(ready.draftId)).toBe('BOOK');
    await world.publish(page, ready.draftId).then((res) => expect(res.status).toBe(200));
    expect((await prisma.bookRequest.findUniqueOrThrow({ where: { id } })).status).toBe('OPEN');
  });

  it('story 15-13 (review P2-2): French and English, a draft typed in French is not warned about: its publish answers', async () => {
    const { page, asked, id, mismatchOf } = await askedInFrench('langue-demandee', 'en');
    const ready = await world.readyDraft(page, id, { book: asked, byTitleOnly: true, language: 'fr' });
    expect(await mismatchOf(ready.draftId)).toBeNull();
    await world.publish(page, ready.draftId).then((res) => expect(res.status).toBe(200));
    expect((await prisma.requestAnswer.findFirstOrThrow({ where: { requestId: id, storeId: page.shop.id } })).bookId).toBe(asked.id);
  });

  it('story 15-11: spaces left around a tapped suggestion are not another book: the publish tidies them, so does the warning', async () => {
    const reader = await world.reader('collectif-tidy');
    const page = await world.sellerShop('page-collectif-tidy', 'Page 237', 'YAOUNDE');
    const title = `Histoire ${letters()}`;
    const printing = (language: string, publisher?: string) =>
      createWork(prisma, { slug: `${PREFIX}${randomUUID().slice(0, 8)}`, title, author: 'Collectif', language }, { publisher });
    // Not the oldest: only the suggestion left as it was joins the printing asked for.
    await printing('fr');
    const asked = await printing('en', 'Nathan');
    const id = await ask(reader.cookie, { title, bookSlug: asked.slug });

    const ready = await world.readyDraft(page, id, { book: asked });
    const draftOf = async () =>
      (await http().get(`/v1/seller/drafts/${ready.draftId}`).set('Cookie', page.owner.cookie).expect(200)).body as { revision: number; request: { mismatch: string | null } };
    await http()
      .patch(`/v1/seller/drafts/${ready.draftId}`)
      .set('Cookie', page.owner.cookie)
      .send({ revision: (await draftOf()).revision, fromEditionId: asked.editionId, book: { title: `${title} `, author: ' Collectif', publisher: 'Nathan ' } })
      .expect(200);
    expect((await draftOf()).request.mismatch).toBeNull();
    await world.publish(page, ready.draftId).then((res) => expect(res.status).toBe(200));
    expect((await prisma.requestAnswer.findFirstOrThrow({ where: { requestId: id, storeId: page.shop.id } })).bookId).toBe(asked.id);
  });

  it('roles and other city', async () => {
    const reader = await world.reader('roles');
    const id = await ask(reader.cookie, { title: 'Les Soleils des indépendances' });
    const pending = await world.sellerShop('pending', 'En attente', 'YAOUNDE', 'PENDING');
    const douala = await world.sellerShop('douala', 'Feuillets Douala', 'DOUALA');
    const page = await world.sellerShop('page-roles', 'Page 237', 'YAOUNDE');

    for (const call of [
      () => tab(reader.cookie),
      () =>
        http().get('/v1/seller/requests/count').set('Cookie', reader.cookie),
      () =>
        http()
          .post(`/v1/seller/requests/${id}/report`)
          .set('Cookie', reader.cookie),
    ])
      expect((await call().expect(403)).body.error.code).toBe('FORBIDDEN');
    for (const call of [
      () => tab(pending.owner.cookie, 'mine-shelves'),
      () =>
        http()
          .get('/v1/seller/requests/count')
          .set('Cookie', pending.owner.cookie),
      () =>
        http()
          .post(`/v1/seller/requests/${id}/report`)
          .set('Cookie', pending.owner.cookie),
    ])
      expect((await call().expect(403)).body.error.code).toBe(
        'SHOP_NOT_APPROVED',
      );
    // A Douala copy is published alone.
    await byCopy(douala, id);
    expect(
      (
        await http()
          .post(`/v1/seller/requests/${id}/report`)
          .set('Cookie', douala.owner.cookie)
          .expect(404)
      ).body.error.code,
    ).toBe('REQUEST_NOT_FOUND');
    for (const name of ['popular', 'mine-shelves', 'school', 'answered'])
      expect(
        (await rows(douala.owner.cookie, name)).items.map((r) => r.id),
      ).not.toContain(id);
    // Hidden by the owner: 404 to a shop too.
    await prisma.bookRequest.update({
      where: { id },
      data: { hiddenAt: new Date() },
    });
    await byCopy(page, id);
    expect(await prisma.requestAnswer.count({ where: { requestId: id } })).toBe(
      0,
    );
  });

  it('navigation count and report', async () => {
    const reader = await world.reader('count');
    const page = await world.sellerShop('page-count', 'Page 237', 'YAOUNDE');
    const count = async () => (await http().get('/v1/seller/requests/count').set('Cookie', page.owner.cookie).expect(200)).body.fresh as number;
    await rows(page.owner.cookie);
    expect(await count()).toBe(0);
    const first = await ask(reader.cookie, { title: 'Trois prétendants, un mari' });
    const second = await ask(reader.cookie, { title: 'Le Pauvre Christ de Bomba' });
    expect(await count()).toBe(2);
    // The ones it answered are left out; another tab visited starts the count again.
    await byCopy(page, first);
    expect(await count()).toBe(1);
    await rows(page.owner.cookie, 'school');
    expect(await count()).toBe(0);

    // « Signaler »: one journal line however often, and the request stays.
    await http().post(`/v1/seller/requests/${second}/report`).set('Cookie', page.owner.cookie).expect(204);
    await http().post(`/v1/seller/requests/${second}/report`).set('Cookie', page.owner.cookie).expect(204);
    const lines = await prisma.auditEntry.findMany({ where: { action: 'REQUEST_REPORTED', subjectId: second } });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ actorId: page.owner.id, subjectType: 'BookRequest', after: { title: 'Le Pauvre Christ de Bomba', shopId: page.shop.id, shopName: 'Page 237' } });
    expect((await prisma.bookRequest.findUniqueOrThrow({ where: { id: second } })).hiddenAt).toBeNull();
    expect((await rows(page.owner.cookie)).items.map((r) => r.id)).toContain(second);
    // The list says which requests the shop reported (« Signalée » after a reload); not another shop's.
    const reportedOf = async (cookie: string) => new Map((await rows(cookie)).items.map((r) => [r.id, (r as { reportedByMe?: boolean }).reportedByMe]));
    expect((await reportedOf(page.owner.cookie)).get(second)).toBe(true);
    expect((await reportedOf(page.owner.cookie)).get(first)).toBe(false);
    await prisma.auditEntry.deleteMany({ where: { action: 'REQUEST_REPORTED', subjectId: second } });
  });

  describe('the add-book form’s table of contents (owner decision 5)', () => {
    const typed = { title: 'Le Ventre de l’Atlantique', author: 'Fatou Diome' };
    const create = (cookie: string, body: Record<string, unknown>) =>
      http().post('/v1/seller/listings').set('Cookie', cookie).send({ book: typed, condition: 'GOOD', priceXaf: 2500, publish: true, ...body });

    it('table of contents photo is optional and marked', async () => {
      const page = await world.sellerShop('page-toc', 'Page 237', 'YAOUNDE');
      const photo = await readyUpload(page.shop.id);
      const toc = await readyUpload(page.shop.id);
      const created = await create(page.owner.cookie, { photoUploadIds: [photo.id], tableOfContentsUploadId: toc.id }).expect(201);
      const photos = await prisma.listingPhoto.findMany({ where: { listingId: created.body.id }, orderBy: { position: 'asc' } });
      expect(photos.map((p) => [p.uploadId, p.kind, p.isMain])).toEqual([
        [photo.id, 'PHOTO', false],
        [toc.id, 'TABLE_OF_CONTENTS', false],
      ]);
      expect((await prisma.listing.findUniqueOrThrow({ where: { id: created.body.id } })).photoUrl).toBe(photos[0]!.url);
      // The book page shows it apart, last; never among the copy's photos.
      const offer = ((await http().get(`/v1/books/${created.body.book.slug}`).expect(200)).body.offers as Array<{ listingId: string; photos: string[]; tableOfContentsUrl: string | null }>).find(
        (o) => o.listingId === created.body.id,
      );
      expect(offer?.photos).toEqual([photos[0]!.url]);
      expect(offer?.tableOfContentsUrl).toBe(photos[1]!.url);
      // « Mes livres » marks it.
      const mine = (await http().get(`/v1/seller/listings/${created.body.id}`).set('Cookie', page.owner.cookie).expect(200)).body as { photos: Array<{ id: string; tableOfContents: boolean }> };
      expect(mine.photos.map((p) => [p.id, p.tableOfContents])).toEqual([
        [photo.id, false],
        [toc.id, true],
      ]);

      // Without it, as before; with it alone, the photo is still required.
      await create(page.owner.cookie, { photoUploadIds: [(await readyUpload(page.shop.id)).id] }).expect(201);
      expect((await create(page.owner.cookie, { tableOfContentsUploadId: (await readyUpload(page.shop.id)).id }).expect(400)).body.error.code).toBe('PHOTO_REQUIRED');
    });

    it('no 7th picture', async () => {
      const page = await world.sellerShop('page-seven', 'Page 237', 'YAOUNDE');
      const six = await Promise.all(Array.from({ length: 6 }, () => readyUpload(page.shop.id)));
      const toc = await readyUpload(page.shop.id);
      const refused = await create(page.owner.cookie, { photoUploadIds: six.map((u) => u.id), tableOfContentsUploadId: toc.id }).expect(400);
      expect(refused.body.error).toMatchObject({ code: 'VALIDATION_FAILED', details: [{ field: 'photoUploadIds', rules: ['picturesWithCover'] }] });
      await create(page.owner.cookie, { photoUploadIds: six.slice(0, 5).map((u) => u.id), tableOfContentsUploadId: toc.id }).expect(201);
    });

    // 15-06's studio replaced the form: its draft holds the table of contents, published marked.
    it('studio draft keeps table of contents', async () => {
      const page = await world.sellerShop('page-draft-toc', 'Page 237', 'YAOUNDE');
      const cookie = page.owner.cookie;
      const photo = await readyUpload(page.shop.id);
      const toc = await readyUpload(page.shop.id);
      const draft = (await http().post('/v1/seller/drafts').set('Cookie', cookie).expect(201)).body as { id: string; revision: number };
      const save = (revision: number, body: Record<string, unknown>) => http().patch(`/v1/seller/drafts/${draft.id}`).set('Cookie', cookie).send({ revision, ...body });

      // Never one of the photos, never the photo a public copy needs.
      const among = await save(1, { photoUploadIds: [toc.id], tableOfContentsUploadId: toc.id }).expect(400);
      expect(among.body.error).toMatchObject({ code: 'VALIDATION_FAILED', details: [{ field: 'tableOfContentsUploadId', rules: ['notAmongPhotos'] }] });
      const alone = (await save(1, { book: typed, copy: { condition: 'GOOD', priceXaf: 2500 }, tableOfContentsUploadId: toc.id }).expect(200)).body;
      expect(alone.tableOfContents).toMatchObject({ id: toc.id });
      expect(alone.photos).toEqual([]);
      expect(alone.missing).toEqual(['PICTURES']);
      // Held among the draft's uploads, the last: the photo cleanup keeps it.
      const saved = (await save(2, { photoUploadIds: [photo.id] }).expect(200)).body;
      expect(saved.missing).toEqual([]);
      expect(saved.photos.map((p: { id: string }) => p.id)).toEqual([photo.id]);
      expect((await prisma.listingDraft.findUniqueOrThrow({ where: { id: draft.id } })).photoUploadIds).toEqual([photo.id, toc.id]);

      const published = (await http().post(`/v1/seller/drafts/${draft.id}/publish`).set('Cookie', cookie).expect(200)).body as { id: string };
      const photos = await prisma.listingPhoto.findMany({ where: { listingId: published.id }, orderBy: { position: 'asc' } });
      expect(photos.map((p) => [p.uploadId, p.kind])).toEqual([
        [photo.id, 'PHOTO'],
        [toc.id, 'TABLE_OF_CONTENTS'],
      ]);
      expect((await prisma.listing.findUniqueOrThrow({ where: { id: published.id } })).photoUrl).toBe(photos[0]!.url);

      // « Modifier » opens a draft with the copy's own; it can be kept or dropped, never replaced by a new one.
      const change = (await http().post(`/v1/seller/listings/${published.id}/draft`).set('Cookie', cookie).expect(200)).body as { id: string; revision: number; tableOfContents: { id: string } | null };
      expect(change.tableOfContents?.id).toBe(toc.id);
      const other = await readyUpload(page.shop.id);
      const edit = (body: Record<string, unknown>) => http().patch(`/v1/seller/drafts/${change.id}`).set('Cookie', cookie).send({ revision: change.revision, ...body });
      const added = await edit({ tableOfContentsUploadId: other.id }).expect(400);
      expect(added.body.error).toMatchObject({ details: [{ field: 'tableOfContentsUploadId', rules: ['newCopyOnly'] }] });
      // The copy's own table of contents never moves among a change's photos (it would count as the required one).
      const moved = await edit({ tableOfContentsUploadId: null, photoUploadIds: [photo.id, toc.id] }).expect(400);
      expect(moved.body.error).toMatchObject({ code: 'VALIDATION_FAILED', details: [{ field: 'tableOfContentsUploadId', rules: ['notAmongPhotos'] }] });
      expect((await edit({ tableOfContentsUploadId: null }).expect(200)).body.tableOfContents).toBeNull();
      await http().post(`/v1/seller/drafts/${change.id}/publish`).set('Cookie', cookie).expect(200);
      expect((await prisma.listingPhoto.findMany({ where: { listingId: published.id } })).map((p) => p.uploadId)).toEqual([photo.id]);
    });

    it('studio table of contents: another shop’s or another draft’s upload refused', async () => {
      const page = await world.sellerShop('page-toc-own', 'Page 237', 'YAOUNDE');
      const elsewhere = await world.sellerShop('elsewhere-toc', 'Ailleurs', 'YAOUNDE');
      const cookie = page.owner.cookie;
      const open = async () => (await http().post('/v1/seller/drafts').set('Cookie', cookie).expect(201)).body as { id: string };
      const save = (id: string, body: Record<string, unknown>) => http().patch(`/v1/seller/drafts/${id}`).set('Cookie', cookie).send({ revision: 1, ...body });
      const first = await open();
      const held = await readyUpload(page.shop.id);
      await save(first.id, { tableOfContentsUploadId: held.id }).expect(200);
      // The first draft is touched, so « Ajouter un livre » opens a second one.
      const second = await open();
      expect(second.id).not.toBe(first.id);

      const theirs = await readyUpload(elsewhere.shop.id);
      expect((await save(second.id, { tableOfContentsUploadId: theirs.id }).expect(400)).body.error.code).toBe('PHOTO_NOT_AVAILABLE');
      expect((await save(second.id, { tableOfContentsUploadId: held.id }).expect(400)).body.error.code).toBe('PHOTO_NOT_AVAILABLE');
    });

    it('a thrown-away table of contents neither counts nor blocks publishing', async () => {
      const page = await world.sellerShop('page-toc-gone', 'Page 237', 'YAOUNDE');
      const cookie = page.owner.cookie;
      const photo = await readyUpload(page.shop.id);
      const toc = await readyUpload(page.shop.id);
      const draft = (await http().post('/v1/seller/drafts').set('Cookie', cookie).expect(201)).body as { id: string };
      await http()
        .patch(`/v1/seller/drafts/${draft.id}`)
        .set('Cookie', cookie)
        .send({ revision: 1, book: typed, copy: { condition: 'GOOD', priceXaf: 2500 }, photoUploadIds: [photo.id], tableOfContentsUploadId: toc.id })
        .expect(200);
      // The studio discarded it, and the seller left before the save that drops it landed.
      await prisma.photoUpload.update({ where: { id: toc.id }, data: { status: 'DISCARDED', discardedAt: new Date() } });

      const read = (await http().get(`/v1/seller/drafts/${draft.id}`).set('Cookie', cookie).expect(200)).body;
      expect(read.tableOfContents).toBeNull();
      expect(read.missing).toEqual([]);
      const published = (await http().post(`/v1/seller/drafts/${draft.id}/publish`).set('Cookie', cookie).expect(200)).body as { id: string };
      expect((await prisma.listingPhoto.findMany({ where: { listingId: published.id } })).map((p) => [p.uploadId, p.kind])).toEqual([[photo.id, 'PHOTO']]);
    });
  });
});
