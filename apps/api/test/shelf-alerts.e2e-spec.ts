import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { type MailMessage, MailSender } from '../src/common/mail/mail-sender.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SHELF_ALERTS_JOB, ShelfAlertsSweep } from '../src/shelf/shelf-alerts.sweep.js';
import { eventually, requestWorld } from './fixtures/request-world.js';
import { createWork } from './fixtures/works.js';

const PREFIX = 'shelf-alerts-';
const DAY_MS = 24 * 3600_000;
/** « 7 500 F » with the narrow no-break space the French price uses. */
const fr = (digits: string) => expect.stringMatching(new RegExp(`^${digits.replace(' ', '\\s?')}\\sF$`, 'u'));

class SilentMail extends MailSender {
  send(_message: MailMessage): Promise<void> {
    return Promise.resolve();
  }
}

/** A test that waits for a job's lock: held up to 30 s by another run, tried again for 40 s (the default limit is 20 s). */
const LOCK_WAIT_MS = 60_000;

describe('shelf alerts (story 11-06): price drop once a week, back in stock each time', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let alerts: ShelfAlertsSweep;
  const world = requestWorld(PREFIX, () => app, () => prisma);
  const http = () => world.http();
  const bookIds: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(MailSender).useValue(new SilentMail()).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    alerts = app.get(ShelfAlertsSweep);
    // This app's own quarter-hour run would take the lock in the middle of a test (and sweep the
    // tests' copies at its own time): the tests run the sweep themselves.
    await app.get(SchedulerRegistry).getCronJob(SHELF_ALERTS_JOB).stop();
  });

  afterAll(async () => {
    await prisma.listing.deleteMany({ where: { bookId: { in: bookIds } } });
    await world.cleanUp();
    await prisma.book.deleteMany({ where: { id: { in: bookIds } } });
    await app.close();
  });

  /** A copy of a new book at `shopId`, `quantity` on hand. */
  async function copy(shopId: string, title: string, priceXaf: number, quantity = 1) {
    const work = await createWork(prisma, { slug: `${PREFIX}${randomUUID().slice(0, 8)}`, title, author: 'Chimamanda Ngozi Adichie' });
    bookIds.push(work.id);
    return prisma.listing.create({ data: { bookId: work.id, editionId: work.editionId, storeId: shopId, priceXaf, condition: 'GOOD', quantity } });
  }

  const keep = (cookie: string, listingId: string) => http().put(`/v1/shelf/${listingId}`).set('Cookie', cookie).expect(201);
  const rows = (userId: string, kind: 'SHELF_PRICE_DROP' | 'SHELF_BACK_IN_STOCK') =>
    prisma.notification.findMany({ where: { userId, kind }, orderBy: { createdAt: 'asc' }, select: { id: true, refId: true, status: true, skipReason: true } });
  const settled = (userId: string, kind: 'SHELF_PRICE_DROP' | 'SHELF_BACK_IN_STOCK', count: number) =>
    eventually(
      () => rows(userId, kind),
      (found) => found.length === count && found.every((row) => row.status !== 'QUEUED' && row.status !== 'SENDING'),
    );
  const item = (userId: string, listingId: string) => prisma.shelfItem.findUniqueOrThrow({ where: { userId_listingId: { userId, listingId } } });

  it('price drop once a week', async () => {
    const aicha = await world.reader('aicha');
    await world.consentedNumber(aicha.id, '+237677110601');
    const { shop } = await world.sellerShop('page', 'Page 237', 'YAOUNDE');
    const americanah = await copy(shop.id, 'Americanah', 9000);
    const other = await copy(shop.id, 'Purple Hibiscus', 6000);
    await keep(aicha.cookie, other.id);
    await keep(aicha.cookie, americanah.id);
    // The baselines: the price and the stock when kept.
    expect(await item(aicha.id, americanah.id)).toMatchObject({ seenPriceXaf: 9000, seenInStock: true, priceDropNotifiedAt: null });

    // Page 237 lowers Americanah to 7 500 F and the other to 5 000 F: one message for both.
    const t0 = new Date();
    await prisma.listing.update({ where: { id: americanah.id }, data: { priceXaf: 7500 } });
    await prisma.listing.update({ where: { id: other.id }, data: { priceXaf: 5000 } });
    await alerts.sweep(t0);
    const [first] = await settled(aicha.id, 'SHELF_PRICE_DROP', 1);
    expect(first).toMatchObject({ refId: aicha.id, status: 'SENT' });
    // « Americanah baisse à 7 500 F, et 1 autre »: the latest kept copy, its new price, and how many dropped.
    expect(await alerts.priceDropMessage(aicha.id, 'fr')).toEqual(['Americanah', fr('7 500'), '2']);
    expect(await item(aicha.id, americanah.id)).toMatchObject({ seenPriceXaf: 7500, droppedFromXaf: 9000 });

    // Another drop two days later: nothing until 7 days have passed since the first.
    await prisma.listing.update({ where: { id: americanah.id }, data: { priceXaf: 6500 } });
    await alerts.sweep(new Date(t0.getTime() + 2 * DAY_MS));
    await alerts.sweep(new Date(t0.getTime() + 7 * DAY_MS - 1));
    expect(await rows(aicha.id, 'SHELF_PRICE_DROP')).toHaveLength(1);
    expect((await item(aicha.id, americanah.id)).seenPriceXaf).toBe(7500);
    await alerts.sweep(new Date(t0.getTime() + 7 * DAY_MS));
    await settled(aicha.id, 'SHELF_PRICE_DROP', 2);
    expect(await alerts.priceDropMessage(aicha.id, 'fr')).toEqual(['Americanah', fr('6 500'), '1']);
    // The copy is French: an English message says so (story 15-15).
    expect(await alerts.priceDropMessage(aicha.id, 'en')).toEqual(['Americanah (French)', expect.stringMatching(/^6,500\sFCFA$/u), '1']);
    // The struck price is the highest she has not seen: 9 000 F, not the 7 500 F told in between.
    expect(await item(aicha.id, americanah.id)).toMatchObject({ seenPriceXaf: 6500, droppedFromXaf: 9000 });
    // A drop on a copy since sold out is not what the message names.
    await prisma.listing.update({ where: { id: americanah.id }, data: { quantity: 0 } });
    expect(await alerts.priceDropMessage(aicha.id, 'fr')).toBeNull();
  });

  it('the week holds after the copy told about leaves the shelf', async () => {
    const aicha = await world.reader('week');
    await world.consentedNumber(aicha.id, '+237677110607');
    const { shop } = await world.sellerShop('week', 'Page 237', 'YAOUNDE');
    const first = await copy(shop.id, 'Americanah', 9000);
    const second = await copy(shop.id, 'Purple Hibiscus', 6000);
    await keep(aicha.cookie, first.id);
    await keep(aicha.cookie, second.id);
    const t0 = new Date();
    await prisma.listing.update({ where: { id: first.id }, data: { priceXaf: 7500 } });
    await alerts.sweep(t0);
    await settled(aicha.id, 'SHELF_PRICE_DROP', 1);

    // She takes the copy told about off her shelf; the other drops two days later: still the same week.
    await http().delete(`/v1/shelf/${first.id}`).set('Cookie', aicha.cookie).expect(204);
    await prisma.listing.update({ where: { id: second.id }, data: { priceXaf: 5000 } });
    await alerts.sweep(new Date(t0.getTime() + 2 * DAY_MS));
    expect(await rows(aicha.id, 'SHELF_PRICE_DROP')).toHaveLength(1);
    await alerts.sweep(new Date(t0.getTime() + 7 * DAY_MS));
    await settled(aicha.id, 'SHELF_PRICE_DROP', 2);
    expect(await alerts.priceDropMessage(aicha.id, 'fr')).toEqual(['Purple Hibiscus', fr('5 000'), '1']);
  });

  it('a copy kept by code from before the story starts silently from the copy as it is', async () => {
    const aicha = await world.reader('unknown');
    await world.consentedNumber(aicha.id, '+237677110608');
    const { shop } = await world.sellerShop('unknown', 'Page 237', 'YAOUNDE');
    const listing = await copy(shop.id, 'Americanah', 9000);
    // As the code before 11-06 kept it (a deploy window, a revert): no baselines.
    await prisma.shelfItem.create({ data: { userId: aicha.id, listingId: listing.id } });
    await prisma.listing.update({ where: { id: listing.id }, data: { priceXaf: 7000 } });
    await alerts.sweep();
    expect(await rows(aicha.id, 'SHELF_PRICE_DROP')).toHaveLength(0);
    expect(await item(aicha.id, listing.id)).toMatchObject({ seenPriceXaf: 7000, seenInStock: true });
    // From there, a drop is told.
    await prisma.listing.update({ where: { id: listing.id }, data: { priceXaf: 6000 } });
    await alerts.sweep();
    await settled(aicha.id, 'SHELF_PRICE_DROP', 1);
  });

  it('a copy of a suspended shop kept by code from before the story is not « back » when the shop is reinstated', async () => {
    const aicha = await world.reader('unknown-suspended');
    await world.consentedNumber(aicha.id, '+237677110611');
    const { shop } = await world.sellerShop('unknown-suspended', 'Page 237', 'YAOUNDE');
    const listing = await copy(shop.id, 'Americanah', 9000);
    await prisma.shelfItem.create({ data: { userId: aicha.id, listingId: listing.id } });
    await prisma.store.update({ where: { id: shop.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } });
    await alerts.sweep();
    // Started as a copy in stock, as one kept in stock before the suspension stays.
    expect(await item(aicha.id, listing.id)).toMatchObject({ seenPriceXaf: 9000, seenInStock: true });
    await prisma.store.update({ where: { id: shop.id }, data: { status: 'APPROVED', suspendedAt: null } });
    await alerts.sweep();
    expect(await rows(aicha.id, 'SHELF_BACK_IN_STOCK')).toHaveLength(0);
  });

  it('small drop and rise then fall are silent', async () => {
    const paul = await world.reader('paul');
    await world.consentedNumber(paul.id, '+237677110602');
    const { shop } = await world.sellerShop('small', 'Feuillets', 'YAOUNDE');
    const listing = await copy(shop.id, 'Americanah', 9000);
    await keep(paul.cookie, listing.id);
    const at = new Date();
    for (const priceXaf of [8900, 10_000, 9500]) {
      await prisma.listing.update({ where: { id: listing.id }, data: { priceXaf } });
      await alerts.sweep(at);
    }
    expect(await rows(paul.id, 'SHELF_PRICE_DROP')).toHaveLength(0);
    expect((await item(paul.id, listing.id)).seenPriceXaf).toBe(9000);
  });

  it('back in stock each time', async () => {
    const aicha = await world.reader('back');
    await world.consentedNumber(aicha.id, '+237677110603');
    const { shop } = await world.sellerShop('back', 'Page 237', 'YAOUNDE');
    const listing = await copy(shop.id, 'Half of a Yellow Sun', 4000, 1);
    await keep(aicha.cookie, listing.id);

    // Held whole by a cart: out (available stock is the measure), silently.
    await prisma.listing.update({ where: { id: listing.id }, data: { reservedQuantity: 1 } });
    await alerts.sweep();
    expect((await item(aicha.id, listing.id)).seenInStock).toBe(false);
    expect(await rows(aicha.id, 'SHELF_BACK_IN_STOCK')).toHaveLength(0);

    // Page 237 restocks it: one message, naming the shop and the price.
    await prisma.listing.update({ where: { id: listing.id }, data: { reservedQuantity: 0, quantity: 2 } });
    expect(await alerts.backInStockMessage(listing.id, 'fr', aicha.id)).toEqual(['Half of a Yellow Sun', 'Page 237', fr('4 000')]);
    // Only to a reader who still keeps it.
    expect(await alerts.backInStockMessage(listing.id, 'fr', randomUUID())).toBeNull();
    await alerts.sweep();
    await alerts.sweep();
    const [once] = await settled(aicha.id, 'SHELF_BACK_IN_STOCK', 1);
    expect(once).toMatchObject({ refId: listing.id, status: 'SENT' });

    // Out again, then back again the next day: one more.
    const nextDay = new Date(Date.now() + DAY_MS);
    await prisma.listing.update({ where: { id: listing.id }, data: { quantity: 0 } });
    await alerts.sweep(nextDay);
    await prisma.listing.update({ where: { id: listing.id }, data: { quantity: 1 } });
    await alerts.sweep(nextDay);
    await settled(aicha.id, 'SHELF_BACK_IN_STOCK', 2);

    // Out, then back cheaper a day later: one message, the one that gives the price; the baseline follows it down.
    const dayAfter = new Date(nextDay.getTime() + DAY_MS);
    await prisma.listing.update({ where: { id: listing.id }, data: { quantity: 0 } });
    await alerts.sweep(dayAfter);
    await prisma.listing.update({ where: { id: listing.id }, data: { quantity: 1, priceXaf: 3000 } });
    await alerts.sweep(dayAfter);
    await settled(aicha.id, 'SHELF_BACK_IN_STOCK', 3);
    expect(await rows(aicha.id, 'SHELF_PRICE_DROP')).toHaveLength(0);
    expect((await item(aicha.id, listing.id)).seenPriceXaf).toBe(3000);
  });

  it('a checkout hold that expires again and again sends one back-in-stock message a day', async () => {
    const aicha = await world.reader('hold-loop');
    await world.consentedNumber(aicha.id, '+237677110610');
    const { shop } = await world.sellerShop('hold-loop', 'Page 237', 'YAOUNDE');
    const listing = await copy(shop.id, 'Half of a Yellow Sun', 4000, 1);
    await keep(aicha.cookie, listing.id);
    const t0 = new Date();
    const at = (minutes: number) => new Date(t0.getTime() + minutes * 60_000);

    // Held, released, held, released, a quarter of an hour apart: one message.
    for (const [minutes, reservedQuantity] of [[0, 1], [15, 0], [30, 1], [45, 0], [60, 1], [75, 0]] as const) {
      await prisma.listing.update({ where: { id: listing.id }, data: { reservedQuantity } });
      await alerts.sweep(at(minutes));
    }
    await settled(aicha.id, 'SHELF_BACK_IN_STOCK', 1);
    // Each return in the day was silent: the copy reads in stock, nothing waits to be told.
    expect((await item(aicha.id, listing.id)).seenInStock).toBe(true);

    // A day after the message, a hold that expires is told again.
    await prisma.listing.update({ where: { id: listing.id }, data: { reservedQuantity: 1 } });
    await alerts.sweep(at(15 + 24 * 60));
    await prisma.listing.update({ where: { id: listing.id }, data: { reservedQuantity: 0 } });
    await alerts.sweep(at(30 + 24 * 60));
    await settled(aicha.id, 'SHELF_BACK_IN_STOCK', 2);
  });

  it('kind off moves baseline', async () => {
    const aicha = await world.reader('off');
    await world.consentedNumber(aicha.id, '+237677110604');
    await prisma.notificationPreference.update({ where: { userId_kind: { userId: aicha.id, kind: 'SHELF_PRICE_DROP' } }, data: { enabled: false } });
    const { shop } = await world.sellerShop('off', 'Page 237', 'YAOUNDE');
    const listing = await copy(shop.id, 'Americanah', 9000);
    await keep(aicha.cookie, listing.id);

    const t0 = new Date();
    await prisma.listing.update({ where: { id: listing.id }, data: { priceXaf: 7500 } });
    await alerts.sweep(t0);
    const [skipped] = await settled(aicha.id, 'SHELF_PRICE_DROP', 1);
    expect(skipped).toMatchObject({ status: 'SKIPPED', skipReason: 'KIND_OFF' });
    expect((await item(aicha.id, listing.id)).seenPriceXaf).toBe(7500);

    // She turns it on: no backlog.
    await prisma.notificationPreference.update({ where: { userId_kind: { userId: aicha.id, kind: 'SHELF_PRICE_DROP' } }, data: { enabled: true } });
    await alerts.sweep(new Date(t0.getTime() + 8 * DAY_MS));
    expect(await rows(aicha.id, 'SHELF_PRICE_DROP')).toHaveLength(1);
    // The skipped message told no one: the next drop is told at once, not a week after it.
    await prisma.listing.update({ where: { id: listing.id }, data: { priceXaf: 6000 } });
    await alerts.sweep(new Date(t0.getTime() + DAY_MS));
    const [, sent] = await settled(aicha.id, 'SHELF_PRICE_DROP', 2);
    expect(sent).toMatchObject({ status: 'SENT' });

    // A reader without consent: the baseline moves too, nothing is sent.
    const paul = await world.reader('no-consent');
    const other = await copy(shop.id, 'Purple Hibiscus', 9000);
    await keep(paul.cookie, other.id);
    await prisma.listing.update({ where: { id: other.id }, data: { priceXaf: 7000 } });
    await alerts.sweep(t0);
    const [none] = await settled(paul.id, 'SHELF_PRICE_DROP', 1);
    expect(none).toMatchObject({ status: 'SKIPPED', skipReason: 'NO_CONSENT' });
    expect((await item(paul.id, other.id)).seenPriceXaf).toBe(7000);
  });

  it('a withdrawn copy, or one of a suspended shop, is never announced', async () => {
    const aicha = await world.reader('never');
    await world.consentedNumber(aicha.id, '+237677110605');
    const { shop } = await world.sellerShop('never', 'Page 237', 'YAOUNDE');
    const withdrawn = await copy(shop.id, 'Americanah', 9000);
    const suspended = await copy(shop.id, 'Purple Hibiscus', 5000, 0);
    await keep(aicha.cookie, withdrawn.id);
    await keep(aicha.cookie, suspended.id);

    await prisma.listing.update({ where: { id: withdrawn.id }, data: { status: 'WITHDRAWN', priceXaf: 6000 } });
    await prisma.listing.update({ where: { id: suspended.id }, data: { quantity: 3 } });
    await prisma.store.update({ where: { id: shop.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } });
    await alerts.sweep();
    expect(await rows(aicha.id, 'SHELF_PRICE_DROP')).toHaveLength(0);
    expect(await rows(aicha.id, 'SHELF_BACK_IN_STOCK')).toHaveLength(0);
    // Nothing moved: the baselines wait for the copy to be public again.
    expect(await item(aicha.id, withdrawn.id)).toMatchObject({ seenPriceXaf: 9000, seenInStock: true });
    expect(await item(aicha.id, suspended.id)).toMatchObject({ seenInStock: false });
  });

  it('both shelf messages name the copy’s language only when it is not the message’s (story 15-15, criterion 9)', async () => {
    const aicha = await world.reader('language');
    await world.consentedNumber(aicha.id, '+237677110615');
    const { shop } = await world.sellerShop('language', 'Page 237', 'YAOUNDE');
    const listing = await copy(shop.id, 'Deep Work', 9000);
    await prisma.book.update({ where: { id: (await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } })).bookId }, data: { language: 'en' } });
    await keep(aicha.cookie, listing.id);
    expect(await alerts.backInStockMessage(listing.id, 'fr', aicha.id)).toEqual(['Deep Work (anglais)', 'Page 237', fr('9 000')]);
    expect((await alerts.backInStockMessage(listing.id, 'en', aicha.id))![0]).toBe('Deep Work');
    await prisma.listing.update({ where: { id: listing.id }, data: { priceXaf: 7500 } });
    await alerts.sweep(new Date(Date.now() + 8 * DAY_MS));
    expect(await alerts.priceDropMessage(aicha.id, 'fr')).toEqual(['Deep Work (anglais)', fr('7 500'), '1']);
    expect((await alerts.priceDropMessage(aicha.id, 'en'))![0]).toBe('Deep Work');
  });

  it('the shelf shows a drop until the reader has seen it; the baseline stays', async () => {
    const aicha = await world.reader('badge');
    const { shop } = await world.sellerShop('badge', 'Page 237', 'YAOUNDE');
    const listing = await copy(shop.id, 'Americanah', 9000);
    await keep(aicha.cookie, listing.id);
    const shelf = async () => (await http().get('/v1/shelf').set('Cookie', aicha.cookie).expect(200)).body.items as { listingId: string; priceXaf: number; priceDropFromXaf: number | null }[];
    expect((await shelf())[0]).toMatchObject({ listingId: listing.id, priceDropFromXaf: null });

    await prisma.listing.update({ where: { id: listing.id }, data: { priceXaf: 7500 } });
    await alerts.sweep();
    expect((await shelf())[0]).toMatchObject({ priceXaf: 7500, priceDropFromXaf: 9000 });

    // Another drop, on a copy since sold out: not shown, so not seen when she names it.
    const soldOut = await copy(shop.id, 'Purple Hibiscus', 6000);
    await keep(aicha.cookie, soldOut.id);
    await prisma.listing.update({ where: { id: soldOut.id }, data: { priceXaf: 5000 } });
    await alerts.sweep(new Date(Date.now() + 8 * DAY_MS));
    await prisma.listing.update({ where: { id: soldOut.id }, data: { quantity: 0 } });

    const seen = (body: object) => http().post('/v1/shelf/price-drops/seen').set('Cookie', aicha.cookie).send(body);
    await seen({ listingIds: [listing.id.toUpperCase(), soldOut.id] }).expect(204);
    expect((await shelf()).find((row) => row.listingId === listing.id)).toMatchObject({ priceXaf: 7500, priceDropFromXaf: null });
    expect((await item(aicha.id, listing.id)).seenPriceXaf).toBe(7500);
    expect((await item(aicha.id, soldOut.id)).priceDropSeenAt).toBeNull();
    // Back in stock: its drop shows, as it was never seen.
    await prisma.listing.update({ where: { id: soldOut.id }, data: { quantity: 1 } });
    expect((await shelf()).find((row) => row.listingId === soldOut.id)).toMatchObject({ priceDropFromXaf: 6000 });
    // Signed out: 401, like every shelf route; a field other than the ids, or an id that is not one, is refused.
    await http().post('/v1/shelf/price-drops/seen').send({ listingIds: [] }).expect(401);
    await http().post('/v1/shelf/price-drops/seen?userId=x').set('Cookie', aicha.cookie).send({ listingIds: [] }).expect(400);
    await seen({ listingIds: [], userId: aicha.id }).expect(400);
    await seen({ listingIds: ['x'] }).expect(400);
    await seen({}).expect(400);
  });

  it('two sweeps at once: one runs, and no reader is told twice', async () => {
    const aicha = await world.reader('twice');
    await world.consentedNumber(aicha.id, '+237677110606');
    const { shop } = await world.sellerShop('twice', 'Page 237', 'YAOUNDE');
    const dropped = await copy(shop.id, 'Americanah', 9000);
    const back = await copy(shop.id, 'Purple Hibiscus', 5000, 0);
    await keep(aicha.cookie, dropped.id);
    await keep(aicha.cookie, back.id);
    await prisma.listing.update({ where: { id: dropped.id }, data: { priceXaf: 7000 } });
    await prisma.listing.update({ where: { id: back.id }, data: { quantity: 1 } });

    // Without the lock, two sweeps at once on the same changes: the conditional writes, and the
    // reader's lock for the week, tell her once of each.
    await Promise.all([alerts.sweep(), alerts.sweep()]);
    await settled(aicha.id, 'SHELF_PRICE_DROP', 1);
    await settled(aicha.id, 'SHELF_BACK_IN_STOCK', 1);

    // Two instances, the same scheduled run a day later: the lock lets one through, and nothing is told again.
    await prisma.listing.update({ where: { id: back.id }, data: { quantity: 0 } });
    await alerts.sweep();
    await prisma.shelfItem.update({ where: { userId_listingId: { userId: aicha.id, listingId: back.id } }, data: { backInStockNotifiedAt: new Date(Date.now() - DAY_MS) } });
    await prisma.listing.update({ where: { id: back.id }, data: { quantity: 1 } });
    // Another test file's app may hold the same lock for its own quarter-hour run (30 s at least):
    // both of these are then skipped, and the pair is tried again once it is free.
    let runs = await Promise.all([alerts.run({ minHoldMs: 500 }), alerts.run({ minHoldMs: 500 })]);
    for (let attempt = 0; attempt < 8 && runs.every((run) => run.status === 'skipped'); attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 5_000));
      runs = await Promise.all([alerts.run({ minHoldMs: 500 }), alerts.run({ minHoldMs: 500 })]);
    }
    expect(runs.map((run) => run.status).sort()).toEqual(['ran', 'skipped']);
    await settled(aicha.id, 'SHELF_BACK_IN_STOCK', 2);
    expect(await rows(aicha.id, 'SHELF_PRICE_DROP')).toHaveLength(1);
  }, LOCK_WAIT_MS);

  it('one reader that fails does not stop the others', async () => {
    const [broken, aicha] = [await world.reader('broken'), await world.reader('after-broken')];
    await world.consentedNumber(aicha.id, '+237677110609');
    const { shop } = await world.sellerShop('broken', 'Page 237', 'YAOUNDE');
    const listing = await copy(shop.id, 'Americanah', 9000);
    await keep(broken.cookie, listing.id);
    await keep(aicha.cookie, listing.id);
    await prisma.listing.update({ where: { id: listing.id }, data: { priceXaf: 7000 } });
    const sweeper = alerts as unknown as { reader: (userId: string, ...rest: unknown[]) => Promise<number> };
    const reader = sweeper.reader.bind(alerts);
    const spy = vi.spyOn(sweeper, 'reader').mockImplementation((userId, ...rest) => (userId === broken.id ? Promise.reject(new Error('boom')) : reader(userId, ...rest)));
    try {
      await alerts.sweep();
    } finally {
      spy.mockRestore();
    }
    await settled(aicha.id, 'SHELF_PRICE_DROP', 1);
    expect(await rows(broken.id, 'SHELF_PRICE_DROP')).toHaveLength(0);
  });
});
