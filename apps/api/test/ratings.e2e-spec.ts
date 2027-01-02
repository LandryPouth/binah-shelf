import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import pg from 'pg';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { READER_PASS } from './fixtures/cart-world.js';
import { DAY, ratingWorld } from './fixtures/rating-world.js';
import { proveSecondFactor } from './fixtures/second-factor.js';

// One address reads many pages in a minute; the global throttler (120) would answer 429.
const throttleLimit = process.env.THROTTLE_LIMIT;
process.env.THROTTLE_LIMIT = '1000000';
const { AppModule } = await import('../src/app.module.js');
if (throttleLimit === undefined) delete process.env.THROTTLE_LIMIT;
else process.env.THROTTLE_LIMIT = throttleLimit;

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'ratings-e2e-';
const MINUTE = 60_000;

/**
 * Story 18-04, the blind ratings after a handover: each side rates once within 7 days, neither sees
 * the other's before publication, a shop's stars show from 3 readers and a reader's tags from 3
 * shops, and only the buyer and the shop of an order may rate it.
 */
describe('ratings (story 18-04)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const world = ratingWorld(PREFIX, () => app, () => prisma);
  const { http } = world;
  const deletedIds: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await world.cleanUp(deletedIds);
    await app.close();
  });

  const reader = (cookie: string) => ({
    view: (ref: string) => http().get(`/v1/orders/${ref}/rating`).set('Cookie', cookie),
    rate: (ref: string, body: object = { stars: 4, tags: [] }) => http().post(`/v1/orders/${ref}/rating`).set('Cookie', cookie).send(body),
    received: () => http().get('/v1/me/ratings/received').set('Cookie', cookie),
  });
  const seller = (cookie: string) => ({
    view: (ref: string) => http().get(`/v1/seller/orders/${ref}/rating`).set('Cookie', cookie),
    rate: (ref: string, body: object = { tags: ['ON_TIME'] }) => http().post(`/v1/seller/orders/${ref}/rating`).set('Cookie', cookie).send(body),
    list: (cursor?: string) => http().get('/v1/seller/ratings').query(cursor ? { cursor } : {}).set('Cookie', cookie),
    reply: (id: string, text: string) => http().post(`/v1/seller/ratings/${id}/reply`).set('Cookie', cookie).send({ text }),
  });
  const publicRatings = (slug: string, cursor?: string) => http().get(`/v1/stores/${slug}/ratings`).query(cursor ? { cursor } : {});

  const rowsOf = (orderId: string) => prisma.rating.findMany({ where: { orderId }, orderBy: { side: 'asc' } });
  /** « 7 days pass »: the ratings of the order are public from a second ago. */
  const publish = (orderId: string) => prisma.rating.updateMany({ where: { orderId }, data: { publishAt: new Date(Date.now() - 1000) } });

  /** A new reader who has received one order from the shop and rated it (published when `at` says so). */
  async function rated(storeId: string, body: object, { published = true, label = 'rater' } = {}) {
    const who = await world.reader(label);
    const order = await world.order(storeId, who.id);
    await reader(who.cookie).rate(order.ref, body).expect(201);
    if (published) await publish(order.id);
    return { who, order };
  }

  async function admin() {
    const who = await world.reader('admin');
    await prisma.user.update({ where: { id: who.id }, data: { role: 'ADMIN', emailVerifiedAt: new Date() } });
    const hide = (id: string, reason = 'Propos injurieux.') => http().post(`/v1/admin/ratings/${id}/hide`).set('Cookie', who.cookie).send({ reason });
    return { ...who, hide };
  }

  describe('AC 1: blind until both have rated, or the 7 days are over', () => {
    it('only the reader: nothing is public nor told to the shop', async () => {
      const { owner, shop } = await world.sellerShop('blind-reader');
      const aicha = await world.reader('blind-reader');
      const order = await world.order(shop.id, aicha.id);

      const before = await seller(owner.cookie).view(order.ref).expect(200);
      expect(before.body).toMatchObject({ open: true, mine: null });
      const page = await publicRatings(shop.slug).expect(200);
      const list = await seller(owner.cookie).list().expect(200);

      const sent = await reader(aicha.cookie).rate(order.ref, { stars: 5, tags: ['ON_TIME'], comment: 'Très bien emballé.' }).expect(201);
      expect(sent.body).toMatchObject({ open: false, mine: { stars: 5, tags: ['ON_TIME'], comment: 'Très bien emballé.', published: false, hidden: false, reply: null } });
      // 7 days and 5 minutes after the handover, whatever the other side does.
      expect(new Date(sent.body.mine.publishAt).getTime()).toBe(order.handedOverAt!.getTime() + 7 * DAY + 5 * MINUTE);

      // Every answer the shop can read is the one it read before.
      expect((await seller(owner.cookie).view(order.ref).expect(200)).body).toEqual(before.body);
      expect((await publicRatings(shop.slug).expect(200)).body).toEqual(page.body);
      expect((await seller(owner.cookie).list().expect(200)).body).toEqual(list.body);
      expect(page.body).toEqual({ summary: null, tags: [], items: [], next: null });
    });

    it('only the shop: nothing is told to the reader', async () => {
      const { owner, shop } = await world.sellerShop('blind-shop');
      const aicha = await world.reader('blind-shop');
      const order = await world.order(shop.id, aicha.id);

      const before = await reader(aicha.cookie).view(order.ref).expect(200);
      expect(before.body).toMatchObject({ open: true, mine: null, signature: 'Aïcha B.' });
      expect(new Date(before.body.until).getTime()).toBe(order.handedOverAt!.getTime() + 7 * DAY);
      const tags = await reader(aicha.cookie).received().expect(200);

      const sent = await seller(owner.cookie).rate(order.ref, { tags: ['COURTEOUS', 'ON_TIME'] }).expect(201);
      expect(sent.body).toMatchObject({ open: false, mine: { stars: null, comment: null, published: false } });

      expect((await reader(aicha.cookie).view(order.ref).expect(200)).body).toEqual(before.body);
      expect((await reader(aicha.cookie).received().expect(200)).body).toEqual(tags.body);
      expect((await publicRatings(shop.slug).expect(200)).body).toEqual({ summary: null, tags: [], items: [], next: null });
    });

    it('when the second rates, both are published at once', async () => {
      const { owner, shop } = await world.sellerShop('both');
      const aicha = await world.reader('both');
      const order = await world.order(shop.id, aicha.id);
      await reader(aicha.cookie).rate(order.ref, { stars: 5, tags: [], comment: 'Parfait.' }).expect(201);
      const answer = await seller(owner.cookie).rate(order.ref).expect(201);
      expect(answer.body.mine.published).toBe(true);
      expect((await reader(aicha.cookie).view(order.ref).expect(200)).body.mine.published).toBe(true);
      const rows = await rowsOf(order.id);
      expect(rows).toHaveLength(2);
      for (const row of rows) expect(row.publishAt.getTime()).toBeLessThanOrEqual(Date.now());
      expect(rows[0]!.publishAt).toEqual(rows[1]!.publishAt);
      expect((await publicRatings(shop.slug).expect(200)).body.items).toMatchObject([{ comment: 'Parfait.', author: 'Aïcha B.' }]);
    });

    it('when the 7 days are over, a lone rating is public', async () => {
      const { owner, shop } = await world.sellerShop('alone');
      const { order } = await rated(shop.id, { stars: 3, tags: [], comment: 'Correct.' }, { published: false });
      expect((await publicRatings(shop.slug).expect(200)).body.items).toEqual([]);
      await publish(order.id);
      expect((await publicRatings(shop.slug).expect(200)).body.items).toMatchObject([{ comment: 'Correct.' }]);
      expect((await seller(owner.cookie).list().expect(200)).body.items).toMatchObject([{ comment: 'Correct.', orderRef: order.ref }]);
    });
  });

  it('AC 2: no stars for 2 readers; from 3, the smoothed mean (5, 5 and 2 read 4)', async () => {
    const { shop } = await world.sellerShop('mean');
    await rated(shop.id, { stars: 5, tags: ['WELL_PACKED'], comment: 'Un.' });
    await rated(shop.id, { stars: 5, tags: ['WELL_PACKED', 'ON_TIME'] });
    const two = await publicRatings(shop.slug).expect(200);
    expect(two.body.summary).toBeNull();
    expect(two.body.tags).toEqual([]);
    expect(two.body.items).toMatchObject([{ comment: 'Un.', stars: null }]);

    await rated(shop.id, { stars: 2, tags: [], comment: 'Trois.' });
    const three = await publicRatings(shop.slug).expect(200);
    expect(three.body.summary).toEqual({ mean: 4, raters: 3 });
    expect(three.body.tags).toEqual([
      { tag: 'WELL_PACKED', count: 2 },
      { tag: 'ON_TIME', count: 1 },
    ]);
    // Newest first; a rating with no comment is in the numbers, not in the list.
    expect(three.body.items.map((item: { comment: string; stars: number }) => [item.comment, item.stars])).toEqual([
      ['Trois.', 2],
      ['Un.', 5],
    ]);
    expect(Object.keys(three.body.items[0]).sort()).toEqual(['at', 'author', 'authorDeleted', 'comment', 'id', 'refundGranted', 'reply', 'stars']);
    expect(three.body.items[0].at).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('the list holds 10 comments a page; the next page starts after the last', async () => {
    const { shop } = await world.sellerShop('paged');
    const base = Date.now() - DAY;
    for (let i = 1; i <= 11; i++) {
      const { order } = await rated(shop.id, { stars: 4, tags: [], comment: `Avis ${i}.` }, { published: false });
      await prisma.rating.updateMany({ where: { orderId: order.id }, data: { publishAt: new Date(base + i * MINUTE) } });
    }
    const first = await publicRatings(shop.slug).expect(200);
    expect(first.body.items.map((item: { comment: string }) => item.comment)).toEqual([11, 10, 9, 8, 7, 6, 5, 4, 3, 2].map((i) => `Avis ${i}.`));
    expect(first.body.summary).toEqual({ mean: 4, raters: 11 });
    const second = await publicRatings(shop.slug, first.body.next).expect(200);
    expect(second.body.items.map((item: { comment: string }) => item.comment)).toEqual(['Avis 1.']);
    expect(second.body.next).toBeNull();
    expect(second.body.summary).toEqual({ mean: 4, raters: 11 });
    const bad = await publicRatings(shop.slug, 'pas-un-curseur').expect(400);
    expect(bad.body.error.code).toBe('VALIDATION_FAILED');
  });

  it('AC 3: a comment or an answer with a phone number, a link, an email, HTML or a hidden character is refused, nothing written', async () => {
    const { owner, shop } = await world.sellerShop('guard');
    const aicha = await world.reader('guard');
    const order = await world.order(shop.id, aicha.id);
    const refused = [
      ['Appelez le 6 90 12 34 56.', 'TEXT_CONTAINS_PHONE'],
      ['Voyez www.exemple.cm pour la suite.', 'TEXT_CONTAINS_LINK'],
      ['Écrivez à moi@exemple.cm.', 'TEXT_CONTAINS_EMAIL'],
      ['Très <b>bien</b>.', 'TEXT_CONTAINS_HTML'],
      ['Très\u200Bbien.', 'matches'],
      ['x'.repeat(501), 'charLength'],
    ] as const;
    for (const [comment, rule] of refused) {
      const res = await reader(aicha.cookie).rate(order.ref, { stars: 4, tags: [], comment }).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
      expect(res.body.error.details.find((d: { field: string }) => d.field === 'comment').rules).toContain(rule);
    }
    expect(await rowsOf(order.id)).toEqual([]);
    for (const body of [
      { stars: 0, tags: [] },
      { stars: 6, tags: [] },
      { stars: 4.5, tags: [] },
      { tags: [] },
      { stars: 4 },
      { stars: 4, tags: ['COURTEOUS'] },
      { stars: 4, tags: ['ON_TIME', 'ON_TIME'] },
      { stars: 4, tags: [], published: true },
    ])
      await reader(aicha.cookie).rate(order.ref, body).expect(400);
    for (const body of [{ tags: [] }, { tags: ['WELL_PACKED'] }, { tags: ['ON_TIME'], comment: 'Bien.' }, { tags: ['ON_TIME'], stars: 5 }])
      await seller(owner.cookie).rate(order.ref, body).expect(400);
    expect(await rowsOf(order.id)).toEqual([]);

    // An empty comment is none; spaces are tidied.
    await reader(aicha.cookie).rate(order.ref, { stars: 4, tags: [], comment: '   ' }).expect(201);
    expect((await rowsOf(order.id))[0]!.comment).toBeNull();

    const spoken = await rated(shop.id, { stars: 4, tags: [], comment: '  Très   bien.  ' });
    const [row] = await rowsOf(spoken.order.id);
    expect(row!.comment).toBe('Très bien.');
    for (const [text, rule] of refused) {
      const res = await seller(owner.cookie).reply(row!.id, text).expect(400);
      expect(res.body.error.details.find((d: { field: string }) => d.field === 'text').rules).toContain(rule);
    }
    await seller(owner.cookie).reply(row!.id, '   ').expect(400);
    expect((await rowsOf(spoken.order.id))[0]).toMatchObject({ reply: null, repliedAt: null });
  });

  it('a name that cannot be published signs nothing: a link, HTML, or the email’s local part (review 1 P2-1)', async () => {
    const { shop } = await world.sellerShop('signature');
    const who = await world.reader('signature');
    const order = await world.order(shop.id, who.id);
    await reader(who.cookie).rate(order.ref, { stars: 5, tags: [], comment: 'Parfait.' }).expect(201);
    await publish(order.id);
    const { email } = await prisma.user.findUniqueOrThrow({ where: { id: who.id }, select: { email: true } });
    for (const name of ['wa.me/237699123456', '<b>x</b>', email.split('@')[0]!]) {
      await prisma.user.update({ where: { id: who.id }, data: { name } });
      expect((await reader(who.cookie).view(order.ref).expect(200)).body.signature).toBeNull();
      expect((await publicRatings(shop.slug).expect(200)).body.items).toMatchObject([{ author: null, authorDeleted: false }]);
    }
  });

  describe('AC 4: once, within 7 days of the handover', () => {
    it('after the 7 days, or before the handover, is 409 RATING_WINDOW_CLOSED; just inside is taken', async () => {
      const { owner, shop } = await world.sellerShop('window');
      const aicha = await world.reader('window');
      const late = await world.order(shop.id, aicha.id, { ago: 7 * DAY + 1000 });
      const notYet = await world.order(shop.id, aicha.id, { status: 'ACCEPTED' });
      for (const order of [late, notYet]) {
        expect((await reader(aicha.cookie).rate(order.ref).expect(409)).body.error.code).toBe('RATING_WINDOW_CLOSED');
        expect((await seller(owner.cookie).rate(order.ref).expect(409)).body.error.code).toBe('RATING_WINDOW_CLOSED');
        expect((await reader(aicha.cookie).view(order.ref).expect(200)).body).toMatchObject({ open: false, mine: null });
        expect((await seller(owner.cookie).view(order.ref).expect(200)).body).toMatchObject({ open: false, mine: null });
        expect(await rowsOf(order.id)).toEqual([]);
      }
      expect((await reader(aicha.cookie).view(notYet.ref).expect(200)).body.until).toBeNull();

      const inside = await world.order(shop.id, aicha.id, { ago: 7 * DAY - MINUTE });
      await reader(aicha.cookie).rate(inside.ref).expect(201);
      await seller(owner.cookie).rate(inside.ref).expect(201);
    });

    it('a second rating of the same side, replayed or from another tab, is 409 RATING_ALREADY_SENT and the first unchanged', async () => {
      const { owner, shop } = await world.sellerShop('twice');
      const aicha = await world.reader('twice');
      const order = await world.order(shop.id, aicha.id);
      await reader(aicha.cookie).rate(order.ref, { stars: 5, tags: [], comment: 'Premier.' }).expect(201);
      expect((await reader(aicha.cookie).rate(order.ref, { stars: 1, tags: [] }).expect(409)).body.error.code).toBe('RATING_ALREADY_SENT');
      await seller(owner.cookie).rate(order.ref, { tags: ['COURTEOUS'] }).expect(201);
      expect((await seller(owner.cookie).rate(order.ref, { tags: ['ON_TIME'] }).expect(409)).body.error.code).toBe('RATING_ALREADY_SENT');
      expect((await rowsOf(order.id)).map((row) => [row.side, row.stars, row.tags])).toEqual([
        ['READER', 5, []],
        ['SHOP', null, ['COURTEOUS']],
      ]);

      const tabs = await world.order(shop.id, aicha.id);
      const answers = await Promise.all([1, 2, 3, 4].map((stars) => reader(aicha.cookie).rate(tabs.ref, { stars, tags: [] })));
      expect(answers.map((res) => res.status).sort((a, b) => a - b)).toEqual([201, 409, 409, 409]);
      for (const res of answers.filter((res) => res.status === 409)) expect(res.body.error.code).toBe('RATING_ALREADY_SENT');
      expect(await rowsOf(tabs.id)).toHaveLength(1);
    });
  });

  it('AC 5: both sides rating at the same instant are both kept and published', async () => {
    const { owner, shop } = await world.sellerShop('instant');
    const aicha = await world.reader('instant');
    const order = await world.order(shop.id, aicha.id);
    // The reader's transaction is held open after its insert: a trigger waits for a lock this test holds.
    const gate = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await gate.connect();
    const waiting = async () =>
      Number((await gate.query(`SELECT count(*) AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event = 'advisory'`)).rows[0].n);
    const until = async (done: () => Promise<boolean>) => {
      for (let i = 0; i < 200 && !(await done()); i++) await new Promise((resolve) => setTimeout(resolve, 25));
    };
    try {
      await gate.query(`CREATE FUNCTION ratings_e2e_gate() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_advisory_xact_lock(1804, 5); RETURN NEW; END $$`);
      await gate.query(
        `CREATE TRIGGER ratings_e2e_gate AFTER INSERT ON "Rating" FOR EACH ROW WHEN (NEW."side" = 'READER' AND NEW."orderId" = '${order.id}') EXECUTE FUNCTION ratings_e2e_gate()`,
      );
      await gate.query(`SELECT pg_advisory_lock(1804, 5)`);
      const first = reader(aicha.cookie).rate(order.ref, { stars: 4, tags: [] }).then((res) => res);
      await until(async () => (await waiting()) === 1);
      expect(await waiting()).toBe(1);
      let answered = false;
      const second = seller(owner.cookie)
        .rate(order.ref)
        .then((res) => {
          answered = true;
          return res;
        });
      // The shop's rating waits behind the reader's.
      await until(async () => answered || (await waiting()) === 2);
      await gate.query(`SELECT pg_advisory_unlock(1804, 5)`);
      expect((await first).status).toBe(201);
      expect((await second).status).toBe(201);
    } finally {
      await gate.query(`SELECT pg_advisory_unlock_all()`);
      await gate.query(`DROP TRIGGER IF EXISTS ratings_e2e_gate ON "Rating"`);
      await gate.query(`DROP FUNCTION IF EXISTS ratings_e2e_gate()`);
      await gate.end();
    }
    const rows = await rowsOf(order.id);
    expect(rows.map((row) => row.side)).toEqual(['READER', 'SHOP']);
    for (const row of rows) expect(row.publishAt.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it('AC 6: a reader with 4 orders at one shop counts once, with the latest', async () => {
    const { shop } = await world.sellerShop('latest');
    const loyal = await world.reader('latest');
    for (const [stars, tags, comment] of [
      [1, ['WELL_PACKED'], 'Première fois.'],
      [1, ['WELL_PACKED'], 'Deuxième fois.'],
      [1, ['WELL_PACKED'], 'Troisième fois.'],
      [5, ['ON_TIME'], 'Quatrième fois.'],
    ] as const) {
      const order = await world.order(shop.id, loyal.id);
      await reader(loyal.cookie).rate(order.ref, { stars, tags, comment }).expect(201);
      await publish(order.id);
    }
    await rated(shop.id, { stars: 5, tags: [] });
    await rated(shop.id, { stars: 2, tags: [] });
    const page = await publicRatings(shop.slug).expect(200);
    expect(page.body.summary).toEqual({ mean: 4, raters: 3 });
    expect(page.body.tags).toEqual([{ tag: 'ON_TIME', count: 1 }]);
    expect(page.body.items).toMatchObject([{ comment: 'Quatrième fois.', stars: 5 }]);
    expect(page.body.items).toHaveLength(1);
  });

  it('AC 7: a reader sees the tags of 3 shops or more, each shop once; no one else can read them', async () => {
    const aicha = await world.reader('tags');
    const shops: Array<Awaited<ReturnType<typeof world.sellerShop>>> = [];
    const rateAicha = async (shop: (typeof shops)[number], tags: string[]) => {
      const order = await world.order(shop.shop.id, aicha.id);
      await seller(shop.owner.cookie).rate(order.ref, { tags }).expect(201);
      await publish(order.id);
    };
    for (const label of ['tags-a', 'tags-b', 'tags-c']) shops.push(await world.sellerShop(label));
    await rateAicha(shops[0]!, ['COURTEOUS']);
    await rateAicha(shops[0]!, ['ON_TIME']);
    await rateAicha(shops[1]!, ['ON_TIME', 'COURTEOUS']);
    expect((await reader(aicha.cookie).received().expect(200)).body).toEqual({ tags: null });
    await rateAicha(shops[2]!, ['COURTEOUS']);
    // The first shop's latest counts, not both of its ratings.
    expect((await reader(aicha.cookie).received().expect(200)).body).toEqual({
      tags: [
        { tag: 'ON_TIME', count: 2 },
        { tag: 'COURTEOUS', count: 2 },
      ],
    });
    // No route names another account: anyone reads their own.
    const other = await world.reader('tags-other');
    expect((await reader(other.cookie).received().expect(200)).body).toEqual({ tags: null });
    await http().get('/v1/me/ratings/received').expect(401);
  });

  describe('AC 8: only the order’s buyer and its shop', () => {
    it('another reader’s order, another shop’s, an unpaid or unknown ref: the same 404', async () => {
      const mine = await world.sellerShop('owns');
      const other = await world.sellerShop('other');
      const aicha = await world.reader('owns');
      const stranger = await world.reader('stranger');
      const order = await world.order(mine.shop.id, aicha.id);
      const unpaid = await world.order(mine.shop.id, aicha.id, { status: 'PENDING_PAYMENT' });
      const answers = [
        await reader(stranger.cookie).view(order.ref),
        await reader(stranger.cookie).rate(order.ref),
        await reader(aicha.cookie).view('BNH-0000-0000'),
        await reader(aicha.cookie).rate('BNH-0000-0000'),
        await reader(aicha.cookie).view(unpaid.ref),
        await reader(aicha.cookie).rate(unpaid.ref),
        await seller(other.owner.cookie).view(order.ref),
        await seller(other.owner.cookie).rate(order.ref),
        await seller(mine.owner.cookie).view(unpaid.ref),
        await seller(mine.owner.cookie).rate(unpaid.ref),
      ];
      const { requestId: _first, ...expected } = answers[0]!.body.error;
      for (const res of answers) {
        const { requestId: _id, ...error } = res.body.error;
        expect([res.status, error]).toEqual([404, expected]);
      }
      expect(expected.code).toBe('ORDER_NOT_FOUND');
      expect(await rowsOf(order.id)).toEqual([]);
      await http().get(`/v1/orders/${order.ref}/rating`).expect(401);
      await http().post(`/v1/orders/${order.ref}/rating`).send({ stars: 4, tags: [] }).expect(401);
      // A reader is no seller.
      await seller(aicha.cookie).rate(order.ref).expect(403);
      await seller(aicha.cookie).list().expect(403);
    });

    it('a suspended shop reads and does not write: 403', async () => {
      const { owner, shop } = await world.sellerShop('suspended');
      const aicha = await world.reader('suspended');
      const order = await world.order(shop.id, aicha.id);
      await prisma.store.update({ where: { id: shop.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } });
      await seller(owner.cookie).view(order.ref).expect(200);
      expect((await seller(owner.cookie).rate(order.ref).expect(403)).body.error.code).toBe('SHOP_NOT_APPROVED');
      await seller(owner.cookie).reply(randomUUID(), 'Merci.').expect(403);
      expect((await publicRatings(shop.slug).expect(404)).body.error.code).toBe('STORE_NOT_FOUND');
      expect(await rowsOf(order.id)).toEqual([]);
    });

    it('the shop’s owner who bought from it cannot rate: 409 RATING_OWN_SHOP', async () => {
      const { owner, shop } = await world.sellerShop('own');
      const order = await world.order(shop.id, owner.id);
      expect((await reader(owner.cookie).view(order.ref).expect(200)).body).toMatchObject({ open: false });
      expect((await reader(owner.cookie).rate(order.ref).expect(409)).body.error.code).toBe('RATING_OWN_SHOP');
      expect((await seller(owner.cookie).view(order.ref).expect(200)).body).toMatchObject({ open: false });
      expect((await seller(owner.cookie).rate(order.ref).expect(409)).body.error.code).toBe('RATING_OWN_SHOP');
      expect(await rowsOf(order.id)).toEqual([]);
    });
  });

  it('AC 9: the shop answers a published comment once; not published, hidden, another shop’s or unknown is 404', async () => {
    const mine = await world.sellerShop('reply');
    const other = await world.sellerShop('reply-other');
    const waiting = await rated(mine.shop.id, { stars: 4, tags: [], comment: 'Pas encore public.' }, { published: false });
    const [unpublished] = await rowsOf(waiting.order.id);
    const spoken = await rated(mine.shop.id, { stars: 4, tags: [], comment: 'Public.' });
    const [comment] = await rowsOf(spoken.order.id);
    const silent = await rated(mine.shop.id, { stars: 4, tags: [] });
    const [noComment] = await rowsOf(silent.order.id);

    for (const id of [unpublished!.id, noComment!.id, randomUUID(), 'abc'])
      expect((await seller(mine.owner.cookie).reply(id, 'Merci.').expect(404)).body.error.code).toBe('RATING_NOT_FOUND');
    expect((await seller(other.owner.cookie).reply(comment!.id, 'Merci.').expect(404)).body.error.code).toBe('RATING_NOT_FOUND');
    expect((await rowsOf(spoken.order.id))[0]!.reply).toBeNull();

    const both = await Promise.all(['Merci à vous.', 'Merci encore.'].map((text) => seller(mine.owner.cookie).reply(comment!.id, text)));
    expect(both.map((res) => res.status).sort((a, b) => a - b)).toEqual([201, 409]);
    const won = both.find((res) => res.status === 201)!;
    expect(both.find((res) => res.status === 409)!.body.error.code).toBe('RATING_ALREADY_ANSWERED');
    expect(won.body).toMatchObject({ id: comment!.id, orderRef: spoken.order.ref, comment: 'Public.' });
    expect((await seller(mine.owner.cookie).reply(comment!.id, 'Encore.').expect(409)).body.error.code).toBe('RATING_ALREADY_ANSWERED');
    expect((await publicRatings(mine.shop.slug).expect(200)).body.items).toMatchObject([{ comment: 'Public.', reply: won.body.reply }]);
    expect((await reader(spoken.who.cookie).view(spoken.order.ref).expect(200)).body.mine.reply).toBe(won.body.reply);
  });

  it('AC 10: the owner hides a comment: text and answer leave every page, the stars stay, one journal line', async () => {
    const { owner, shop } = await world.sellerShop('hide');
    const loyal = await world.reader('hide');
    const older = await world.order(shop.id, loyal.id);
    await reader(loyal.cookie).rate(older.ref, { stars: 5, tags: [], comment: 'Ancien avis.' }).expect(201);
    await publish(older.id);
    const newer = await world.order(shop.id, loyal.id);
    await reader(loyal.cookie).rate(newer.ref, { stars: 2, tags: ['ON_TIME'], comment: 'Avis à masquer.' }).expect(201);
    await publish(newer.id);
    await rated(shop.id, { stars: 5, tags: [] });
    await rated(shop.id, { stars: 5, tags: [] });
    const [target] = await rowsOf(newer.id);
    await seller(owner.cookie).reply(target!.id, 'Désolé.').expect(201);
    const before = await publicRatings(shop.slug).expect(200);
    expect(before.body.summary).toEqual({ mean: 4, raters: 3 });
    expect(before.body.items).toMatchObject([{ comment: 'Avis à masquer.', reply: 'Désolé.' }]);

    const boss = await admin();
    await boss.hide(target!.id).expect(403);
    await proveSecondFactor(prisma, boss.id);
    // Nobody else: the route does not exist for them.
    for (const cookie of [loyal.cookie, owner.cookie]) await http().post(`/v1/admin/ratings/${target!.id}/hide`).set('Cookie', cookie).send({ reason: 'Je le demande.' }).expect(404);
    await http().post(`/v1/admin/ratings/${target!.id}/hide`).send({ reason: 'Je le demande.' }).expect(404);
    await boss.hide(target!.id, 'no').expect(400);
    await boss.hide(target!.id, 'x'.repeat(301)).expect(400);
    expect((await boss.hide(randomUUID()).expect(404)).body.error.code).toBe('RATING_NOT_FOUND');
    expect((await rowsOf(newer.id))[0]!.hiddenAt).toBeNull();

    await boss.hide(target!.id).expect(200);
    await boss.hide(target!.id, 'Une deuxième fois.').expect(200);
    const after = await publicRatings(shop.slug).expect(200);
    // The older comment does not come back in its place; the stars and tags do not move.
    expect(after.body.items).toEqual([]);
    expect(after.body.summary).toEqual(before.body.summary);
    expect(after.body.tags).toEqual(before.body.tags);
    expect((await seller(owner.cookie).list().expect(200)).body.items).toEqual([]);
    expect((await reader(loyal.cookie).view(newer.ref).expect(200)).body.mine).toMatchObject({ stars: 2, hidden: true, reply: null });
    await seller(owner.cookie).reply(target!.id, 'Encore.').expect(404);
    const lines = await prisma.auditEntry.findMany({ where: { action: 'RATING_HIDDEN', subjectId: shop.id } });
    expect(lines).toMatchObject([{ actorId: boss.id, subjectType: 'Store', reason: 'Propos injurieux.' }]);
  });

  it('AC 11: a deleted account takes its unpublished ratings and the tags it received; published ones stay, unsigned', async () => {
    const { owner, shop } = await world.sellerShop('gone');
    const leaver = await world.reader('gone');
    const published = await world.order(shop.id, leaver.id);
    await reader(leaver.cookie).rate(published.ref, { stars: 4, tags: [], comment: 'Reste.' }).expect(201);
    await seller(owner.cookie).rate(published.ref).expect(201);
    const unpublished = await world.order(shop.id, leaver.id);
    await reader(leaver.cookie).rate(unpublished.ref, { stars: 1, tags: [], comment: 'Disparaît.' }).expect(201);
    const onlyShop = await world.order(shop.id, leaver.id);
    await seller(owner.cookie).rate(onlyShop.ref).expect(201);
    const unrated = await world.order(shop.id, leaver.id);
    // Story 18-01 erases its faults at the same deletion: both hooks of `reputation` run in it.
    await prisma.reliabilityFault.create({
      data: { party: 'READER', userId: leaver.id, kind: 'DISPUTE_LOST', halfPoints: 2, originKind: 'DISPUTE', originId: randomUUID(), at: new Date(), expiresAt: new Date(Date.now() + DAY) },
    });

    await http().delete('/v1/me').set('Cookie', leaver.cookie).send({ confirmation: 'SUPPRIMER', current: READER_PASS }).expect(204);
    deletedIds.push(leaver.id);

    expect((await rowsOf(published.id)).map((row) => row.side)).toEqual(['READER']);
    expect(await rowsOf(unpublished.id)).toEqual([]);
    expect(await rowsOf(onlyShop.id)).toEqual([]);
    expect(await prisma.reliabilityFault.count({ where: { userId: leaver.id } })).toBe(0);
    expect((await publicRatings(shop.slug).expect(200)).body.items).toMatchObject([{ comment: 'Reste.', author: null, authorDeleted: true }]);
    // The shop cannot rate a reader who is gone.
    expect((await seller(owner.cookie).view(unrated.ref).expect(200)).body).toMatchObject({ open: false });
    expect((await seller(owner.cookie).rate(unrated.ref).expect(409)).body.error.code).toBe('RATING_WINDOW_CLOSED');
    expect(await rowsOf(unrated.id)).toEqual([]);
  });

  it('AC 12: a rating of an order wholly refunded by a dispute stays, counts and says so', async () => {
    const { shop } = await world.sellerShop('refund');
    const whole = await rated(shop.id, { stars: 1, tags: [], comment: 'Tout remboursé.' });
    const part = await rated(shop.id, { stars: 5, tags: [], comment: 'En partie.' });
    await rated(shop.id, { stars: 5, tags: [] });
    for (const [order, outcome] of [
      [whole.order, 'REFUND_ALL'],
      [part.order, 'REFUND_ITEMS'],
    ] as const)
      await prisma.dispute.create({
        data: { orderId: order.id, reason: 'NOT_HANDED_OVER', itemIds: order.itemIds, refundItemIds: order.itemIds, status: 'RESOLVED', outcome, outcomeBy: 'SHOP', resolvedAt: new Date() },
      });
    const page = await publicRatings(shop.slug).expect(200);
    expect(page.body.summary).toEqual({ mean: 3.9, raters: 3 });
    expect(page.body.items.map((item: { comment: string; refundGranted: boolean }) => [item.comment, item.refundGranted])).toEqual([
      ['En partie.', false],
      ['Tout remboursé.', true],
    ]);
  });
});
