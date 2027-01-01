import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { SearchService } from '../src/catalog/search.service.js';
import { createAlias, removeAlias, setCopyOtherTitle } from '../src/catalog/title-aliases/title-aliases.js';
import { MailSender } from '../src/common/mail/mail-sender.js';
import { NotificationsService } from '../src/notifications/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { RequestSweeps } from '../src/requests/public/index.js';
import { cartWorld } from './fixtures/cart-world.js';
import { requestWorld } from './fixtures/request-world.js';
import { proveSecondFactor } from './fixtures/second-factor.js';
import { changedWhileKeyHeld, deadlockedOnRow } from './fixtures/forced-deadlock.js';
import { createWork } from './fixtures/works.js';

/*
 * Story 15-12: « Une vie de boy » (fr) and « Houseboy » (en) of one author are one book when the link
 * is sure; what a reader, a seller, an admin and the requests see of it, and of its undoing.
 * Each test makes its own author, so no pair of one meets another's.
 */
const PREFIX = 'e2e-two-titles-';
const PROOF = process.env.EDGE_PROXY_SECRET!;
class SilentMail extends MailSender {
  async send(): Promise<void> {}
}

let ipCount = 0;
const nextIp = () => `10.57.${Math.floor(++ipCount / 250)}.${ipCount % 250}`;
/** Letters only: a title's digits are compared (the volumes' rule). */
const letters = (length = 8) => randomUUID().replace(/-/g, '').slice(0, length).replace(/[0-9]/g, (d) => 'ghijklmnop'[Number(d)]!);
const isbn13 = () => {
  const digits = `978${String(randomInt(1e9)).padStart(9, '0')}`;
  const sum = [...digits].reduce((total, digit, i) => total + Number(digit) * (i % 2 ? 3 : 1), 0);
  return `${digits}${(10 - (sum % 10)) % 10}`;
};

type Card = { slug: string; title: string; titleLanguage: string | null; languages: string[]; shopsCount: number; minPriceXaf: number; matchedAlias: { title: string; language: string } | null };
type Page = {
  slug: string;
  title: string;
  addresses: { fr: string; en: string };
  offers: Array<{ listingId: string; priceXaf: number; language: string | null; title: string | null }>;
  otherTitles: Array<{ id: string; title: string; language: string; linkedSlug: string | null; fullWeight: boolean; separates: boolean }>;
};
type City = 'YAOUNDE' | 'DOUALA';

describe('one book, two titles (story 15-12)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const world = requestWorld(PREFIX, () => app, () => prisma);
  const carts = cartWorld(PREFIX, () => app, () => prisma);
  let ip = nextIp();
  const http = () => {
    const agent = request(app.getHttpServer());
    const at = <T extends request.Test>(test: T) => test.set('x-binah-client-ip', ip).set('x-binah-edge', PROOF);
    return {
      get: (url: string) => at(agent.get(url)),
      post: (url: string) => at(agent.post(url)),
      put: (url: string) => at(agent.put(url)),
      patch: (url: string) => at(agent.patch(url)),
      delete: (url: string) => at(agent.delete(url)),
    };
  };
  const bookIds: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(MailSender).useValue(new SilentMail()).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
  });

  beforeEach(() => {
    ip = nextIp();
  });

  afterAll(async () => {
    const stores = (await prisma.store.findMany({ where: { slug: { startsWith: PREFIX } }, select: { id: true } })).map((s) => s.id);
    const books = (await prisma.book.findMany({ where: { OR: [{ slug: { startsWith: PREFIX } }, { id: { in: bookIds } }] }, select: { id: true } })).map((b) => b.id);
    await prisma.listingDraft.deleteMany({ where: { storeId: { in: stores } } });
    await prisma.order.deleteMany({ where: { storeId: { in: stores } } });
    await prisma.cart.deleteMany({ where: { storeId: { in: stores } } });
    await prisma.listing.deleteMany({ where: { OR: [{ storeId: { in: stores } }, { bookId: { in: books } }] } });
    await prisma.photoUpload.deleteMany({ where: { storeId: { in: stores } } });
    const users = (await prisma.user.findMany({ where: { email: { startsWith: PREFIX, endsWith: '@example.com' } }, select: { id: true } })).map((u) => u.id);
    await prisma.auditEntry.deleteMany({ where: { actorId: { in: users } } });
    await world.cleanUp();
    await prisma.bookEdition.deleteMany({ where: { bookId: { in: books } } });
    await prisma.book.deleteMany({ where: { id: { in: books } } });
    await app.close();
  });

  async function book(title: string, language: string | null, author: string, edition: { isbn?: string } = {}) {
    const made = await createWork(prisma, { slug: `${PREFIX}${randomUUID().slice(0, 12)}`, title, author, language }, edition);
    bookIds.push(made.id);
    return made;
  }
  type Made = Awaited<ReturnType<typeof book>>;

  const shop = async (city: City = 'YAOUNDE') => {
    const made = await carts.shop(`Boutique ${letters(4)}`);
    return prisma.store.update({ where: { id: made.id }, data: { city } });
  };
  const copy = (of: Made, storeId: string, priceXaf: number) =>
    prisma.listing.create({ data: { bookId: of.id, editionId: of.editionId, storeId, priceXaf, condition: 'GOOD', quantity: 2 } });

  /** An open source gives `from` the other title `other`, as the title job writes it. */
  const source = (from: Made, other: { title: string }, language: string) =>
    prisma.$transaction((tx) => createAlias(tx, from.id, { title: other.title, language, source: 'OPEN_LIBRARY', sourceRef: '/books/OL1M', kind: 'TRANSLATION' }));

  /** The story's « pair »: the French title in two shops at 3 500 and 4 000, the English one in a third at 2 500; linked unless told not to. */
  async function pair({ linked = true, city = 'YAOUNDE' as City } = {}) {
    const tag = letters();
    const author = `Ferdinand Oyono ${tag}`;
    const fr = await book(`Une vie de boy ${tag}`, 'fr', author, { isbn: isbn13() });
    const englishIsbn = isbn13();
    const en = await book(`Houseboy ${tag}`, 'en', author, { isbn: englishIsbn });
    const [one, two, three] = [await shop(city), await shop(city), await shop(city)];
    const copies = { first: await copy(fr, one.id, 3500), second: await copy(fr, two.id, 4000), english: await copy(en, three.id, 2500) };
    if (linked) await source(fr, en, 'en');
    return { tag, author, fr, en, englishIsbn, shops: { one, two, three }, copies };
  }

  const search = async (q: string, lang: 'fr' | 'en', query: Record<string, string> = {}) =>
    (await http().get('/v1/search').query({ q, lang, ...query }).expect(200)).body as { items: Card[]; total: number };
  const suggest = async (q: string, lang: 'fr' | 'en') => (await http().get('/v1/search/suggest').query({ q, lang }).expect(200)).body as { items: Card[]; total: number };
  const page = async (slug: string, lang: 'fr' | 'en') => (await http().get(`/v1/books/${slug}`).set('Accept-Language', lang).expect(200)).body as Page;

  /** An admin with a proven second factor and a verified phone, as the desk wants them. */
  async function admin() {
    const who = await world.reader('admin');
    await prisma.user.update({ where: { id: who.id }, data: { role: 'ADMIN', emailVerifiedAt: new Date() } });
    await proveSecondFactor(prisma, who.id);
    await world.verifiedNumber(who.id, `+2376${String(randomInt(1e8)).padStart(8, '0')}`);
    return who;
  }
  const removeTitle = (id: string, cookie: string) => http().delete(`/v1/admin/title-aliases/${id}`).set('Cookie', cookie);
  /** « Retirer ce titre » from the page at `slug`, on its line for the book's other title. */
  async function separate(slug: string, lang: 'fr' | 'en' = 'fr') {
    const line = (await page(slug, lang)).otherTitles.find((title) => title.separates)!;
    await removeTitle(line.id, (await admin()).cookie).expect(204);
  }

  it('criteria 1 and 2: one result in either language, under the site’s title, saying why when what was typed is not shown', async () => {
    const { tag, fr, en, englishIsbn } = await pair({ linked: false });
    expect((await search(`houseboy ${tag}`, 'fr')).total).toBe(1);
    expect((await search(`ferdinand ${tag}`, 'fr')).total).toBe(2);
    await source(fr, en, 'en');

    for (const ask of [search, suggest]) {
      for (const q of [`houseboy ${tag}`, `une vie de boy ${tag}`, `ferdinand oyono ${tag}`]) {
        const found = await ask(q, 'fr');
        expect(found.total, q).toBe(1);
        expect(found.items[0]).toMatchObject({ slug: fr.slug, title: fr.title, titleLanguage: 'fr', languages: ['fr', 'en'], shopsCount: 3, minPriceXaf: 2500 });
        expect(found.items[0]!.matchedAlias, q).toEqual(q.startsWith('houseboy') ? { title: en.title, language: 'en' } : null);
      }
      for (const q of [`houseboy ${tag}`, `une vie de boy ${tag}`]) {
        const found = await ask(q, 'en');
        expect(found.total).toBe(1);
        expect(found.items[0]).toMatchObject({ slug: en.slug, title: en.title, titleLanguage: 'en', languages: ['en', 'fr'] });
        expect(found.items[0]!.matchedAlias, q).toEqual(q.startsWith('houseboy') ? null : { title: fr.title, language: 'fr' });
      }
    }
    // The English edition's ISBN finds the book, and says under which title it is.
    const byIsbn = await search(englishIsbn, 'fr');
    expect(byIsbn.items).toMatchObject([{ slug: fr.slug, matchedAlias: { title: en.title, language: 'en' } }]);
    expect((await search(englishIsbn, 'en')).items).toMatchObject([{ slug: en.slug, matchedAlias: null }]);
  });

  it('criteria 3 and 9: the page by either address holds every copy, the other title once; one language in stock, the card and the filters', async () => {
    const { tag, fr, en, copies } = await pair();
    // A title in a third language stays a title, with no separation to offer.
    await prisma.$transaction((tx) => createAlias(tx, fr.id, { title: `Flüchtling ${tag}`, language: 'de', source: 'OPEN_LIBRARY', sourceRef: '/books/OL2M' }));
    for (const slug of [fr.slug, en.slug]) {
      for (const [lang, shown, other] of [['fr', fr, en], ['en', en, fr]] as const) {
        const read = await page(slug, lang);
        expect(read).toMatchObject({ slug: shown.slug, title: shown.title, addresses: { fr: fr.slug, en: en.slug } });
        expect(read.offers.map((o) => [o.priceXaf, o.title])).toEqual(
          lang === 'fr' ? [[2500, en.title], [3500, null], [4000, null]] : [[2500, null], [3500, fr.title], [4000, fr.title]],
        );
        expect(read.otherTitles.map((t) => [t.title, t.language, t.linkedSlug, t.fullWeight, t.separates])).toEqual(
          expect.arrayContaining([[other.title, lang === 'fr' ? 'en' : 'fr', null, true, true], [`Flüchtling ${tag}`, 'de', null, true, false]]),
        );
        expect(read.otherTitles).toHaveLength(2);
      }
    }

    // Only the English copy in stock: the French card keeps the French title and says « Anglais ».
    await prisma.listing.deleteMany({ where: { id: { in: [copies.first.id, copies.second.id] } } });
    expect((await search(`houseboy ${tag}`, 'fr')).items).toMatchObject([{ title: fr.title, titleLanguage: 'fr', languages: ['en'], shopsCount: 1 }]);
    expect((await search(`houseboy ${tag}`, 'fr', { language: 'fr' })).total).toBe(0);
    expect((await search(`houseboy ${tag}`, 'fr', { language: 'en' })).items).toMatchObject([{ title: en.title, titleLanguage: 'en' }]);
    // The same answer from the stock summaries and from the copies, for the two languages and every sort.
    const service = app.get(SearchService);
    for (const sort of ['relevance', 'price-asc', 'price-desc', 'newest'] as const) {
      for (const language of ['fr', 'en', null] as const) {
        const answers = [];
        for (const fromSummary of [true, false]) {
          service.useStockSummary = fromSummary;
          const read = await http().get('/v1/search').query({ sort, lang: 'fr', city: 'YAOUNDE', ...(language && { language }) }).expect(200);
          answers.push({ total: read.body.total, items: read.body.items });
        }
        service.useStockSummary = true;
        expect(answers[0], `${sort} ${language}`).toEqual(answers[1]);
      }
    }
  });

  it('criterion 6: the removal makes two books at once, on both sides, and nothing joins them again; 404 to anyone but the admin', async () => {
    const { tag, author, fr, en, shops } = await pair();
    const line = (await page(en.slug, 'fr')).otherTitles.find((t) => t.separates)!;
    const reader = await world.reader('not-admin');
    const seller = await world.sellerShop('not-admin', 'Page 237', 'YAOUNDE');
    for (const who of [reader, seller.owner]) await removeTitle(line.id, who.cookie).expect(404);
    expect((await search(`houseboy ${tag}`, 'fr')).total).toBe(1);

    await separate(en.slug);
    const two = async (label: string) => {
      const found = await search(`ferdinand oyono ${tag}`, 'fr');
      expect(found.total, label).toBe(2);
      return found.items;
    };
    expect((await two('removed')).map((i) => [i.title, i.shopsCount, i.minPriceXaf]).sort()).toEqual([[en.title, 1, 2500], [fr.title, 2, 3500]].sort());
    for (const made of [fr, en]) {
      const read = await page(made.slug, 'fr');
      expect([read.title, read.addresses.fr, read.addresses.en, read.otherTitles]).toEqual([made.title, made.slug, made.slug, []]);
      expect(read.offers.every((o) => o.title === null)).toBe(true);
    }

    // An open source gives the link again, on either book.
    expect((await source(fr, en, 'en')).outcome).toBe('tombstoned');
    expect((await source(en, fr, 'fr')).outcome).toBe('tombstoned');
    await two('the source again');
    // Two shops type it, on either book.
    for (const [bookOf, other, language, store] of [[fr, en, 'en', shops.one], [en, fr, 'fr', shops.two], [fr, en, 'en', shops.three]] as const) {
      const typed = await copy(bookOf, store.id, 5000);
      await prisma.$transaction((tx) => setCopyOtherTitle(tx, bookOf.id, { listingId: typed.id, storeId: store.id }, { title: other.title, language }));
    }
    await two('shops again');
    // A new « Houseboy » printing.
    const again = await book(en.title, 'en', author);
    await copy(again, shops.one.id, 6000);
    await two('a new printing');
    // One of the two books deleted and made again (on a pair of its own each: with both gone, nothing remembers).
    for (const side of ['en', 'fr'] as const) {
      const fresh = await pair();
      await separate(fresh.fr.slug);
      const gone = fresh[side];
      await prisma.listing.deleteMany({ where: { bookId: gone.id } });
      await prisma.book.delete({ where: { id: gone.id } });
      const remade = await book(gone.title, side, fresh.author);
      await copy(remade, fresh.shops.two.id, 2000);
      const [kept, language] = side === 'en' ? ([fresh.fr, 'fr'] as const) : ([fresh.en, 'en'] as const);
      expect((await source(remade, kept, language)).outcome, side).toBe('tombstoned');
      await source(kept, remade, side);
      expect((await search(`ferdinand oyono ${fresh.tag}`, 'fr')).total, `${side} made again`).toBe(2);
    }

    // Only a title labelled German removed: the French and the English ones can still be joined.
    const other = await pair({ linked: false });
    await prisma.$transaction((tx) => createAlias(tx, other.fr.id, { title: other.en.title, language: 'de', source: 'OPEN_LIBRARY', sourceRef: '/books/OL3M' }));
    const german = (await page(other.fr.slug, 'fr')).otherTitles.find((t) => t.language === 'de')!;
    await removeTitle(german.id, (await admin()).cookie).expect(204);
    expect((await source(other.fr, other.en, 'en')).outcome).toBe('created');
    expect((await search(`ferdinand oyono ${other.tag}`, 'fr')).total).toBe(1);
  });

  /** A reader's request for the French book, by its page. */
  const ask = async (made: Made, city: City) => {
    const reader = await world.reader(`asks-${letters(4)}`);
    const id = (await http().post('/v1/requests').set('Cookie', reader.cookie).send({ title: made.title, bookSlug: made.slug, city }).expect(201)).body.id as string;
    return { id, cookie: reader.cookie, readerId: reader.id };
  };
  const stored = (id: string) =>
    prisma.bookRequest.findUniqueOrThrow({ where: { id }, select: { status: true, foundShops: true, foundPriceXaf: true, foundShopName: true, foundCondition: true, foundAt: true } });
  type Mine = { items: Array<{ id: string; status: string; found: { shops: number; priceXaf: number; shopName: string | null } | null; answers: Array<{ shopName: string }> }>; ownOpenIds: string[] };
  const mine = async (cookie: string) => (await http().get('/v1/requests/mine').set('Cookie', cookie).expect(200)).body as Mine;
  const found = () => app.get(RequestSweeps).markFound();

  it('criteria 7 and 15: a late link finds requests and changes no cart, hold or order; the removal opens again what only the other title answered', async () => {
    const { tag, fr, en, copies } = await pair({ linked: false });
    const douala = await shop('DOUALA');
    const doualaCopy = await copy(en, douala.id, 2500);
    const answering = await world.sellerShop(`answers-${tag}`, 'Feuillets', 'DOUALA');

    // Before the link: a cart, a held copy, a paid order, and requests for the French book.
    const buyer = await world.reader('buyer');
    await http().put(`/v1/cart/items/${copies.first.id}`).set('Cookie', buyer.cookie).send({ quantity: 1 }).expect(200);
    const payer = await world.reader('payer');
    await http().put(`/v1/cart/items/${copies.english.id}`).set('Cookie', payer.cookie).send({ quantity: 1 }).expect(200);
    const ordered = (await carts.orderPickup(payer.cookie).expect(201)).body.ref as string;
    const [onlyEnglish, withAnswer, late] = [await ask(fr, 'DOUALA'), await ask(fr, 'DOUALA'), await ask(fr, 'DOUALA')];
    const world_ = async () => ({
      listings: await prisma.listing.findMany({ where: { id: { in: [copies.first.id, copies.second.id, copies.english.id, doualaCopy.id] } }, orderBy: { id: 'asc' } }),
      carts: await prisma.cartItem.findMany({ where: { listingId: { in: [copies.first.id, copies.english.id] } }, orderBy: { listingId: 'asc' } }),
      order: await prisma.order.findUniqueOrThrow({ where: { ref: ordered }, include: { items: true } }),
    });
    // « Moi aussi », while the request is open.
    const supporter = await world.reader(`too-${letters(4)}`);
    await http().post(`/v1/requests/${withAnswer.id}/support`).set('Cookie', supporter.cookie).expect(200);
    const before = await world_();
    await found();
    expect((await stored(onlyEnglish.id)).status).toBe('OPEN');
    // In Yaoundé both titles are on sale: asked now, found once the link is there.
    const both = await ask(fr, 'YAOUNDE');

    // The link: a « Houseboy » copy that fits finds them; nothing else moves.
    await source(fr, en, 'en');
    await found();
    expect(await world_()).toEqual(before);
    for (const id of [onlyEnglish.id, withAnswer.id, late.id]) expect(await stored(id)).toMatchObject({ status: 'FOUND', foundShops: 1, foundPriceXaf: 2500 });
    expect(await stored(both.id)).toMatchObject({ status: 'FOUND', foundShops: 3, foundPriceXaf: 2500 });

    // The message names the copy at that price.
    const sweeps = app.get(RequestSweeps);
    expect((await sweeps.foundMessage(onlyEnglish.id, 'fr'))![0]).toBe(`${fr.title} (exemplaire en anglais : ${en.title})`);
    expect((await sweeps.foundMessage(onlyEnglish.id, 'en'))![0]).toBe(`${fr.title} (English copy: ${en.title})`);

    // A shop answers one with « Houseboy » too.
    await world.answerByCopy(answering, withAnswer.id, { book: { ...en, author: en.author }, priceXaf: 2500, byTitleOnly: false });
    expect((await mine(withAnswer.cookie)).items[0]!.answers).toHaveLength(1);
    await prisma.bookRequest.update({ where: { id: late.id }, data: { createdAt: new Date(Date.now() - 70 * 86_400_000), expiresAt: new Date(Date.now() - 10 * 86_400_000) } });
    // What the « moi aussi » reader sees of the answered one; a request the owner hid before the removal.
    const supported = async () =>
      ((await http().get('/v1/requests/mine').set('Cookie', supporter.cookie).expect(200)).body as { supported: Array<{ id: string; status: string; answers: unknown[] }> }).supported;
    expect(await supported()).toMatchObject([{ id: withAnswer.id, status: 'FOUND', answers: [{}] }]);
    const hidden = await ask(fr, 'DOUALA');
    await found();
    await prisma.bookRequest.update({ where: { id: hidden.id }, data: { hiddenAt: new Date() } });
    const hiddenBefore = await stored(hidden.id);
    const told = () => prisma.notification.count({ where: { userId: { in: [onlyEnglish.readerId, withAnswer.readerId, both.readerId, late.readerId, answering.owner.id] } } });
    const toldBefore = await told();

    const lateTile = async () => ((await http().get('/v1/me/home').set('Cookie', late.cookie).expect(200)).body as { tiles: { foundRequest: { shops: number; priceXaf: number } | null } }).tiles.foundRequest;
    // Two shops of Douala now (the answering one too): the tile says what « Mes demandes » says, not the facts recorded at 1.
    expect(await lateTile()).toMatchObject({ shops: 2, priceXaf: 2500 });
    expect((await mine(late.cookie)).items[0]!.found).toMatchObject({ shops: 2, priceXaf: 2500 });
    expect((await stored(late.id)).foundShops).toBe(1);

    await separate(fr.slug);
    expect(await told()).toBe(toldBefore);

    // Found or answered by « Houseboy » only: open again, with nothing of it.
    for (const request_ of [onlyEnglish, withAnswer]) {
      expect(await stored(request_.id)).toEqual({ status: 'OPEN', foundShops: null, foundPriceXaf: null, foundShopName: null, foundCondition: null, foundAt: null });
      const read = await mine(request_.cookie);
      expect(read.items).toMatchObject([{ status: 'OPEN', found: null, answers: [] }]);
      expect(read.ownOpenIds).toContain(request_.id);
    }
    expect(await sweeps.foundMessage(onlyEnglish.id, 'fr')).toBeNull();
    expect(await supported()).toMatchObject([{ id: withAnswer.id, status: 'OPEN', answers: [] }]);
    // A hidden request is left as it is.
    expect(await stored(hidden.id)).toEqual(hiddenBefore);
    // The answering shop sees it as not answered.
    const seen = (await http().get('/v1/seller/requests').set('Cookie', answering.owner.cookie).expect(200)).body as { items: Array<{ id: string; answeredByMe: boolean; myAnswer: unknown }> };
    expect(seen.items.find((item) => item.id === withAnswer.id)).toMatchObject({ answeredByMe: false, myAnswer: null });
    // A French copy fits too: stays found, with its shops and price only.
    expect(await stored(both.id)).toMatchObject({ status: 'FOUND', foundShops: 2, foundPriceXaf: 3500, foundShopName: null });
    expect((await mine(both.cookie)).items[0]!.found).toMatchObject({ shops: 2, priceXaf: 3500 });
    expect((await sweeps.foundMessage(both.id, 'fr'))![0]).toBe(fr.title);
    // Past its 60 days: stays found, with no shop.
    expect((await stored(late.id)).status).toBe('FOUND');
    expect((await mine(late.cookie)).items[0]!.found).toBeNull();
    // Nor does the home still say « Demande exaucée » of it.
    expect(await lateTile()).toBeNull();
  });

  /** Story 15-16: « Réunir avec un autre titre », by an admin. */
  const join = async (from: Made, other: Made) =>
    http().post('/v1/admin/title-links').set('Cookie', (await admin()).cookie).send({ slug: from.slug, otherSlug: other.slug }).expect(204);

  it('story 15-16 criterion 3: joined again, the hidden answers show and a request opened again is found once more, one message to each reader', async () => {
    const { tag, fr, en } = await pair({ linked: false });
    const douala = await shop('DOUALA');
    await copy(en, douala.id, 2500);
    const answering = await world.sellerShop(`rejoin-${tag}`, 'Feuillets', 'DOUALA');
    await join(fr, en);

    const [plain, answered] = [await ask(fr, 'DOUALA'), await ask(fr, 'DOUALA')];
    // « Moi aussi », while the request is open.
    const supporter = await world.reader(`rejoin-too-${letters(4)}`);
    await http().post(`/v1/requests/${answered.id}/support`).set('Cookie', supporter.cookie).expect(200);
    await world.answerByCopy(answering, answered.id, { book: { ...en, author: en.author }, priceXaf: 2600, byTitleOnly: false });
    await found();
    const readers = [plain.readerId, answered.readerId, supporter.id];
    const told = async () => {
      const rows = await prisma.notification.groupBy({ by: ['userId'], where: { userId: { in: readers }, kind: 'REQUEST_FOUND' }, _count: true });
      return readers.map((id) => rows.find((row) => row.userId === id)?._count ?? 0);
    };
    expect((await stored(plain.id)).status).toBe('FOUND');
    const before = await told();

    await separate(fr.slug);
    for (const request_ of [plain, answered]) expect((await stored(request_.id)).status).toBe('OPEN');
    expect((await mine(answered.cookie)).items[0]!.answers).toEqual([]);

    await join(en, fr);
    expect((await mine(answered.cookie)).items[0]!.answers).toMatchObject([{ priceXaf: 2600 }]);
    await found();
    await found();

    for (const request_ of [plain, answered]) expect((await stored(request_.id)).status).toBe('FOUND');
    expect((await told()).map((count, i) => count - before[i]!)).toEqual([1, 1, 1]);
  });

  it('story 15-16 criterion 3: a shop that answered again while the titles were apart shows its newer answer', async () => {
    const { tag, fr, en } = await pair({ linked: false });
    const answering = await world.sellerShop(`again-${tag}`, 'Feuillets', 'YAOUNDE');
    await join(fr, en);
    const asked = await ask(fr, 'YAOUNDE');
    await world.answerByCopy(answering, asked.id, { book: { ...en, author: en.author }, priceXaf: 2600, byTitleOnly: false });
    await separate(fr.slug);
    expect((await mine(asked.cookie)).items[0]!.answers).toEqual([]);
    await world.answerByCopy(answering, asked.id, { book: { ...fr, author: fr.author }, priceXaf: 3100, byTitleOnly: false });

    await join(fr, en);

    expect((await mine(asked.cookie)).items[0]!.answers).toMatchObject([{ priceXaf: 3100 }]);
    expect((await mine(asked.cookie)).items[0]!.answers).toHaveLength(1);
  });

  it('criterion 15: with the book’s own copy at the lowest price, the message names no other title', async () => {
    const made = await pair({ linked: false, city: 'DOUALA' });
    await copy(made.fr, (await shop('DOUALA')).id, 2000);
    const request_ = await ask(made.fr, 'DOUALA');
    await source(made.fr, made.en, 'en');
    await found();
    expect(await stored(request_.id)).toMatchObject({ status: 'FOUND', foundShops: 4, foundPriceXaf: 2000 });
    const sweeps = app.get(RequestSweeps);
    for (const language of ['fr', 'en'] as const) expect((await sweeps.foundMessage(request_.id, language))![0]).toBe(made.fr.title);
  });

  it('the sweep reads the copies again under the work’s key: two titles separated meanwhile find nothing', async () => {
    const { fr, en, author } = await pair({ linked: false });
    const douala = await shop('DOUALA');
    await copy(en, douala.id, 2500);
    const request_ = await ask(fr, 'DOUALA');
    await source(fr, en, 'en');
    const who = await admin();
    // The removal commits between the sweep's read of the offers and its write.
    const gone = { sql: `UPDATE "BookTitleAlias" SET "removedAt" = now(), "removedBy" = $2::uuid WHERE "removedAt" IS NULL AND "bookId" IN (SELECT "id" FROM "Book" WHERE "author" = $1)`, params: [author, who.id] };
    await changedWhileKeyHeld(fr.id, gone, () => found());
    expect((await stored(request_.id)).status).toBe('OPEN');
  });

  it('criterion 11: a shop typing « Houseboy » answers the request for « Une vie de boy », with no « un autre livre » warning', async () => {
    const { fr, en } = await pair();
    const seller = await world.sellerShop(`types-${letters(4)}`, 'Page 237', 'YAOUNDE');
    const reader = await ask(fr, 'YAOUNDE');
    const ready = await world.readyDraft(seller, reader.id, { book: en, byTitleOnly: true, language: 'en' });
    const draft = (await http().get(`/v1/seller/drafts/${ready.draftId}`).set('Cookie', seller.owner.cookie).expect(200)).body as { request: { mismatch: string | null } };
    expect(draft.request.mismatch).toBeNull();
    await world.publish(seller, ready.draftId).then((res) => expect(res.status).toBe(200));
    const answer = await prisma.requestAnswer.findFirstOrThrow({ where: { requestId: reader.id }, select: { copy: { select: { bookId: true } } } });
    expect(answer.copy!.bookId).toBe(en.id);
  });

  it('criterion 11: a title one shop typed alone is offered as the catalogue’s book, never as a title already given', async () => {
    const tag = letters();
    const fr = await book(`Une vie de boy ${tag}`, 'fr', `Ferdinand Oyono ${tag}`);
    const en = await book(`Houseboy ${tag}`, 'en', `Oyono, Ferdinand ${tag}`);
    const seller = await world.sellerShop(`suggests-${letters(4)}`, 'Page 237', 'YAOUNDE');
    const typed = await copy(fr, seller.shop.id, 3000);
    const suggestions = async () =>
      (await http().get(`/v1/seller/editions/${fr.editionId}/title-suggestions`).query({ language: 'en' }).set('Cookie', seller.owner.cookie).expect(200)).body as {
        items: Array<{ title: string; kind: string }>;
      };
    await prisma.$transaction((tx) => setCopyOtherTitle(tx, fr.id, { listingId: typed.id, storeId: seller.shop.id }, { title: en.title, language: 'en' }));
    expect((await suggestions()).items).toEqual([{ title: en.title, language: 'en', kind: 'CATALOGUE' }]);
  });

  it('review P1-2: removing a title labelled German, on a book that also has a German printing, refuses no French and English pair', async () => {
    const german = async (from: Made, title: string) => {
      await prisma.$transaction((tx) => createAlias(tx, from.id, { title, language: 'de', source: 'OPEN_LIBRARY', sourceRef: '/books/OL4M' }));
      const line = (await page(from.slug, 'fr')).otherTitles.find((t) => t.language === 'de')!;
      await removeTitle(line.id, (await admin()).cookie).expect(204);
    };
    for (const linked of [true, false]) {
      const made = await pair({ linked });
      const printing = await book(made.en.title, 'de', made.author);
      await copy(printing, made.shops.one.id, 7000);
      await german(made.fr, made.en.title);
      // The German side of the link was really removed, on both books.
      expect(await prisma.bookTitleAlias.count({ where: { bookId: { in: [made.fr.id, printing.id] }, removedAt: { not: null } } }), `${linked}`).toBe(2);
      if (!linked) await source(made.fr, made.en, 'en');
      // The German printing has the English title: it is in that book (15-11), and the pair holds all three.
      const found = await search(`ferdinand oyono ${made.tag}`, 'fr');
      expect(found.items.map((i) => [i.slug, i.shopsCount]), linked ? 'the pair stays' : 'a later link joins').toEqual([[made.fr.slug, 3]]);
      expect((await page(made.fr.slug, 'fr')).offers).toHaveLength(4);
    }
  });

  it('review P2-5: a removal holds with « Oyono, Ferdinand » on one side and the French book deleted and made again', async () => {
    const tag = letters();
    const fr = await book(`Une vie de boy ${tag}`, 'fr', `Ferdinand Oyono ${tag}`);
    const en = await book(`Houseboy ${tag}`, 'en', `Oyono, Ferdinand ${tag}`);
    const [one, two] = [await shop(), await shop()];
    await copy(fr, one.id, 3000);
    await copy(en, two.id, 2500);
    await source(fr, en, 'en');
    await separate(fr.slug);
    await prisma.listing.deleteMany({ where: { bookId: fr.id } });
    await prisma.book.delete({ where: { id: fr.id } });
    const remade = await book(fr.title, 'fr', `Ferdinand Oyono ${tag}`);
    await copy(remade, one.id, 3000);
    expect((await source(remade, en, 'en')).outcome).toBe('tombstoned');
    expect((await source(en, remade, 'fr')).outcome).toBe('tombstoned');
    expect((await search(`ferdinand oyono ${tag}`, 'fr')).total).toBe(2);
  });

  it('review P2-3: a pair ended without the admin opens again what was found through it, never for a copy sold, never past 60 days', async () => {
    const made = await pair({ linked: false });
    const douala = await shop('DOUALA');
    const english = await copy(made.en, douala.id, 2500);
    const [moved, sold, late] = [await ask(made.fr, 'DOUALA'), await ask(made.fr, 'DOUALA'), await ask(made.fr, 'DOUALA')];
    await source(made.fr, made.en, 'en');
    await found();
    for (const id of [moved.id, sold.id, late.id]) expect((await stored(id)).status).toBe('FOUND');

    // The copy is sold: the pair holds, the requests stay found.
    await prisma.listing.update({ where: { id: english.id }, data: { quantity: 0 } });
    await found();
    for (const id of [moved.id, sold.id, late.id]) expect((await stored(id)).status, 'sold').toBe('FOUND');
    await prisma.bookRequest.update({ where: { id: sold.id }, data: { hiddenAt: new Date() } });
    await prisma.listing.update({ where: { id: english.id }, data: { quantity: 1 } });
    await prisma.bookRequest.update({ where: { id: late.id }, data: { createdAt: new Date(Date.now() - 70 * 86_400_000), expiresAt: new Date(Date.now() - 10 * 86_400_000) } });

    // The English title corrected: the pair ends, without the admin.
    await prisma.book.update({ where: { id: made.en.id }, data: { title: `Another ${made.tag}` } });
    await found();
    expect(await stored(moved.id)).toEqual({ status: 'OPEN', foundShops: null, foundPriceXaf: null, foundShopName: null, foundCondition: null, foundAt: null });
    expect((await stored(late.id)).status).toBe('FOUND');
    expect((await stored(sold.id)).status, 'hidden').toBe('FOUND');
    // Found again by its own book, then sold: found it stays.
    const french = await copy(made.fr, douala.id, 3000);
    await found();
    expect(await stored(moved.id)).toMatchObject({ status: 'FOUND', foundShops: 1, foundPriceXaf: 3000 });
    await prisma.listing.update({ where: { id: french.id }, data: { quantity: 0 } });
    await found();
    expect((await stored(moved.id)).status).toBe('FOUND');
  });

  it('review P2-3: an open source taking a title’s place keeps the found request whose own book still has a copy, with its shops only', async () => {
    const made = await pair({ linked: false });
    const boy = await book(`Boy ${made.tag}`, 'en', made.author);
    const [one, two] = [await shop('DOUALA'), await shop('DOUALA')];
    await copy(boy, one.id, 1500);
    await copy(made.fr, two.id, 3000);
    // Two shops pair « Boy », then a source gives « Houseboy », which takes its place.
    for (const store of [made.shops.one, made.shops.two]) {
      const typed = await copy(made.fr, store.id, 9000);
      await prisma.$transaction((tx) => setCopyOtherTitle(tx, made.fr.id, { listingId: typed.id, storeId: store.id }, { title: boy.title, language: 'en' }));
    }
    const request_ = await ask(made.fr, 'DOUALA');
    await found();
    expect(await stored(request_.id)).toMatchObject({ status: 'FOUND', foundShops: 2, foundPriceXaf: 1500 });
    await source(made.fr, made.en, 'en');
    await found();
    expect(await stored(request_.id)).toMatchObject({ status: 'FOUND', foundShops: 1, foundPriceXaf: 3000 });
  });

  it('review P2-5: after a removal, a request whose own answer is sold out stays found, with that answer’s price', async () => {
    const made = await pair({ linked: false });
    const douala = await shop('DOUALA');
    await copy(made.en, douala.id, 2500);
    const answering = await world.sellerShop(`own-${made.tag}`, 'Feuillets', 'DOUALA');
    const request_ = await ask(made.fr, 'DOUALA');
    await source(made.fr, made.en, 'en');
    await found();
    await world.answerByCopy(answering, request_.id, { book: { ...made.fr, author: made.author }, priceXaf: 4000, byTitleOnly: false });
    await prisma.listing.updateMany({ where: { storeId: answering.shop.id }, data: { quantity: 0 } });
    await separate(made.fr.slug);
    expect(await stored(request_.id)).toMatchObject({ status: 'FOUND', foundShops: 1, foundPriceXaf: 4000 });
  });

  it('review P2-5: the admin’s removal that loses a deadlock against a request is run again', async () => {
    const made = await pair({ linked: false });
    const douala = await shop('DOUALA');
    await copy(made.en, douala.id, 2500);
    const request_ = await ask(made.fr, 'DOUALA');
    await source(made.fr, made.en, 'en');
    await found();
    const line = (await page(made.fr.slug, 'fr')).otherTitles.find((t) => t.separates)!;
    const who = await admin();
    const held = { sql: 'SELECT 1 FROM "BookRequest" WHERE "id" = $1 FOR UPDATE', params: [request_.id] };
    const res = await deadlockedOnRow(made.fr.id, held, () => removeTitle(line.id, who.cookie).then((answer) => answer));
    expect(res.status).toBe(204);
    expect((await stored(request_.id)).status).toBe('OPEN');
  });

  it('review P2-5: every open request of the reader is listed, however many a removal opened again', async () => {
    const reader = await world.reader(`many-${letters(4)}`);
    await prisma.bookRequest.createMany({
      data: Array.from({ length: 12 }, (_, i) => ({ userId: reader.id, title: `Livre ${i}`, city: 'DOUALA' as const, expiresAt: new Date(Date.now() + 86_400_000) })),
    });
    expect((await mine(reader.cookie)).ownOpenIds).toHaveLength(12);
  });

  it('review P3-2: the words the author matches leave the « why » line: « houseboy oyono » says it', async () => {
    const { tag, en } = await pair();
    // The tag in both: other tests' pairs have these words too.
    for (const q of [`houseboy oyono ${tag}`, `houseboy ferdinand ${tag}`]) {
      for (const ask_ of [search, suggest]) {
        const item = (await ask_(q, 'fr')).items.find((i) => i.title.endsWith(tag))!;
        expect(item.matchedAlias, q).toEqual({ title: en.title, language: 'en' });
      }
    }
    expect((await search(`oyono ${tag}`, 'fr')).items[0]!.matchedAlias).toBeNull();
    expect((await search(`vie oyono ${tag}`, 'fr')).items[0]!.matchedAlias).toBeNull();
  });

  it('review P3-5: one request that cannot be turned found does not stop the sweep', async () => {
    const made = await pair();
    const [first, second] = [await ask(made.fr, 'YAOUNDE'), await ask(made.fr, 'YAOUNDE')];
    const notifications = app.get(NotificationsService);
    const notify = notifications.notify.bind(notifications);
    const spy = vi.spyOn(notifications, 'notify').mockImplementation((tx, what) => (what.userId === first.readerId ? Promise.reject(new Error('refused')) : notify(tx, what)));
    try {
      await found();
    } finally {
      spy.mockRestore();
    }
    expect((await stored(first.id)).status).toBe('OPEN');
    expect((await stored(second.id)).status).toBe('FOUND');
  });

  /** The messages the request's reader was sent. */
  const toldTo = (request_: { readerId: string }) => prisma.notification.count({ where: { userId: request_.readerId } });
  const soldOut = (of: { id: string }) => prisma.listing.updateMany({ where: { bookId: of.id }, data: { quantity: 0 } });

  it('review 2 P2-1: removing a link leaves found what the request’s own book had answered, its copy sold since, with no second message', async () => {
    const made = await pair({ linked: false });
    const douala = await shop('DOUALA');
    await copy(made.fr, douala.id, 3000);
    const request_ = await ask(made.fr, 'DOUALA');
    await found();
    await source(made.fr, made.en, 'en');
    await soldOut(made.fr);
    const before = { stored: await stored(request_.id), told: await toldTo(request_) };
    await separate(made.fr.slug);
    expect(await stored(request_.id)).toEqual(before.stored);
    // Another copy of the book arrives: the reader was told once already.
    await copy(made.fr, (await shop('DOUALA')).id, 3200);
    await found();
    expect(await stored(request_.id)).toEqual(before.stored);
    expect(await toldTo(request_)).toBe(before.told);
  });

  it.each(['the admin’s removal', 'a title corrected'] as const)('review 2 P3-1: found with both titles, the right copy sold, then the pair ends by %s: stays found', async (how) => {
    const made = await pair();
    const request_ = await ask(made.fr, 'YAOUNDE');
    await found();
    expect(await stored(request_.id)).toMatchObject({ status: 'FOUND', foundShops: 3, foundPriceXaf: 2500 });
    await soldOut(made.fr);
    const told = await toldTo(request_);
    if (how === 'the admin’s removal') await separate(made.fr.slug);
    else await prisma.book.update({ where: { id: made.en.id }, data: { title: `Another ${made.tag}` } });
    await found();
    expect((await stored(request_.id)).status).toBe('FOUND');
    // Looked at once: only its own printing is recorded, so the next sweeps leave it.
    expect((await prisma.bookRequest.findUniqueOrThrow({ where: { id: request_.id } })).foundBookIds).toEqual([made.fr.id]);
    await copy(made.fr, (await shop()).id, 3200);
    await found();
    expect(await toldTo(request_)).toBe(told);
  });

  it('review 2 P3-3: the home shows the latest found request that still has a copy, not only the latest one', async () => {
    const [older, newer] = [await pair(), await pair()];
    const reader = await world.reader(`tile-${letters(4)}`);
    const asked = async (made: Made) =>
      (await http().post('/v1/requests').set('Cookie', reader.cookie).send({ title: made.title, bookSlug: made.slug, city: 'YAOUNDE' }).expect(201)).body.id as string;
    await asked(older.fr);
    await found();
    await asked(newer.fr);
    await found();
    const tile = async () => ((await http().get('/v1/me/home').set('Cookie', reader.cookie).expect(200)).body as { tiles: { foundRequest: { bookSlug: string } | null } }).tiles.foundRequest;
    expect((await tile())?.bookSlug).toBe(newer.fr.slug);
    await soldOut(newer.fr);
    await soldOut(newer.en);
    expect((await tile())?.bookSlug).toBe(older.fr.slug);
    await soldOut(older.fr);
    await soldOut(older.en);
    expect(await tile()).toBeNull();
  });

  it('review 3 P3-3: the home reads the twenty latest found requests, no further', async () => {
    const made = await pair();
    const gone = await book(`Sold out ${made.tag}`, 'fr', made.author);
    const reader = await world.reader(`bound-${letters(4)}`);
    const day = 86_400_000;
    const foundAgo = (of: Made, minutes: number) =>
      prisma.bookRequest.create({
        data: {
          userId: reader.id,
          title: of.title,
          city: 'YAOUNDE',
          bookId: of.id,
          status: 'FOUND',
          foundAt: new Date(Date.now() - minutes * 60_000),
          foundShops: 2,
          foundPriceXaf: 2500,
          foundBookIds: [of.id],
          expiresAt: new Date(Date.now() + 30 * day),
        },
      });
    const tile = async () => ((await http().get('/v1/me/home').set('Cookie', reader.cookie).expect(200)).body as { tiles: { foundRequest: { bookSlug: string } | null } }).tiles.foundRequest;
    await foundAgo(made.fr, 100);
    for (let minutes = 1; minutes <= 19; minutes++) await foundAgo(gone, minutes);
    expect((await tile())?.bookSlug).toBe(made.fr.slug);
    await foundAgo(gone, 20);
    expect(await tile()).toBeNull();
  });

  it('review 2 P3-6: a title removed in a third language announces no separation, the two titles staying one book', async () => {
    const made = await pair();
    const german = await book(made.en.title, 'de', made.author);
    await copy(german, made.shops.one.id, 7000);
    await prisma.$transaction((tx) => createAlias(tx, made.fr.id, { title: made.en.title, language: 'de', source: 'OPEN_LIBRARY', sourceRef: '/books/OL4M' }));
    const alias = await prisma.bookTitleAlias.findFirstOrThrow({ where: { bookId: made.fr.id, language: 'de', removedAt: null }, select: { id: true } });
    const who = await admin();
    const removed = await prisma.$transaction((tx) => removeAlias(tx, alias.id, who.id));
    expect(removed!.separated).toEqual([]);
    expect((await search(`ferdinand oyono ${made.tag}`, 'fr')).total).toBe(1);
  });

  it('review 2 P3-6: the sweep reopens under the work’s keys, and asks again under them: what changed meanwhile is left as it is', async () => {
    const made = await pair({ linked: false });
    const douala = await shop('DOUALA');
    await copy(made.en, douala.id, 2500);
    const request_ = await ask(made.fr, 'DOUALA');
    await source(made.fr, made.en, 'en');
    await found();
    await copy(made.fr, douala.id, 3000);
    await prisma.book.update({ where: { id: made.en.id }, data: { title: `Another ${made.tag}` } });
    // While the sweep waits for the key, the request is found again by its own printing: nothing left to do.
    const own = { sql: 'UPDATE "BookRequest" SET "foundBookIds" = ARRAY[$2]::uuid[] WHERE "id" = $1', params: [request_.id, made.fr.id] };
    await changedWhileKeyHeld(made.fr.id, own, () => found());
    expect(await stored(request_.id)).toMatchObject({ status: 'FOUND', foundShops: 1, foundPriceXaf: 2500 });
  });
});
