import { Logger } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { randomUUID } from 'node:crypto';
import { inspect } from 'node:util';
import { vi } from 'vitest';
import { CRON_LOCK, CRON_LOCK_CLASS } from '../src/common/cron-lock.js';
import { credit, debit } from '../src/ledger/public/index.js';
import { NotificationsService } from '../src/notifications/public/index.js';
import { PAYOUT_BATCH_JOB } from '../src/payments/public/index.js';
import { READER_PASS } from './fixtures/cart-world.js';
import { DAY, inserted, payoutWorld } from './fixtures/payout-world.js';
import { servedRoutes } from './fixtures/served-routes.js';

/**
 * The 10:00 payouts (story 08-06): one payout per shop per day, through 08-14's single door, never
 * twice for the same money, never above the balance, 500 000 F a send or the day's room; what 08-14
 * says becomes ledger entries, journal lines and messages; the shop reads what leaves next. Races:
 * `payouts-races.e2e-spec.ts`; the database's own guards: `migrations/payouts.e2e-spec.ts`.
 */
describe('the 10:00 payouts to the shops (story 08-06)', () => {
  const world = payoutWorld('payouts-e2e-');
  const { msisdn, shop, released, order, pass, send, tick, payouts, available, inFlight, entries, journal, messages, checkLedger, gate, answers, at } = world;
  const amounts = () => world.sent.mock.calls.map(([request]) => request.amountXaf);
  const statuses = async (storeId: string) => (await payouts(storeId)).map((p) => [p.amountXaf, p.status]);
  const only = async (storeId: string) => {
    const rows = await payouts(storeId);
    expect(rows).toHaveLength(1);
    return rows[0]!;
  };
  const read = (cookie: string) => world.cart.http().get('/v1/seller/payouts/next').set('Cookie', cookie);
  const view = async (s: { owner: { cookie: string } }) => (await read(s.owner.cookie).expect(200)).body as Record<string, unknown>;
  const masked = (number: string) => `+237 6•• •• •• ${number.slice(-2)}`;

  beforeAll(() => world.start());
  beforeEach(() => world.reset());
  afterAll(async () => {
    await world.clear();
    await world.app.close();
  });

  /** A confirmed consent of the shop's owner, so the message leaves and its words can be read. */
  async function consented(userId: string, phoneE164: string, locale: 'fr' | 'en' = 'fr') {
    const at = new Date();
    await world.prisma.user.update({ where: { id: userId }, data: { locale } });
    await world.prisma.phoneVerification.create({ data: { userId, phoneE164, codeHash: 'a'.repeat(64), createdAt: at, expiresAt: at, consumedAt: at, verifiedAt: at } });
    await world.prisma.notificationConsent.create({ data: { userId, phoneE164, consentedAt: at } });
    await world.prisma.notificationPreference.create({ data: { userId, kind: 'ORDER_TRACKING', enabled: true } });
  }
  const deliver = async (payoutId: string) => {
    for (const { id } of await messages(payoutId)) await world.app.get(NotificationsService).deliver(id);
  };

  it('the job is every 10 minutes from 10:00 to 11:50 in Douala under lock 19, off in a test app', () => {
    const scheduled = world.app.get(SchedulerRegistry).getCronJob(PAYOUT_BATCH_JOB);
    expect(scheduled.isActive).toBe(false);
    expect(scheduled.cronTime.source).toBe('0 */10 10-11 * * *');
    expect(scheduled.cronTime.timeZone).toBe('Africa/Douala');
    expect(CRON_LOCK.PAYOUT_BATCH).toBe(19);
  });

  it('run() takes cron lock 19: held by another instance, it is skipped and no pass runs', async () => {
    const passed = vi.spyOn(world.batch, 'pass').mockResolvedValue();
    await world.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${CRON_LOCK_CLASS}::int, 19)`;
      expect(await world.batch.run()).toEqual({ status: 'skipped' });
    });
    expect(passed).not.toHaveBeenCalled();
  });

  it('this file’s reads are not throttled', async () => {
    const page = await shop('throttle');
    expect((await read(page.owner.cookie).expect(200)).headers['x-ratelimit-limit']).toBe('1000000');
  });

  it('criterion 1: P1, one payout of 14 000 F, one disbursement, its two entries, one journal line, one message', async () => {
    const page = await shop('p1');
    await consented(page.owner.id, '+237699000101');
    await released(page.id, { booksXaf: 13_000, deliveryFeeXaf: 1_000, buyerFeeXaf: 1_690 });
    await pass();
    const queued = await only(page.id);
    expect(queued).toMatchObject({ amountXaf: 14_000, status: 'QUEUED', paidXaf: 0, endedAt: null, reason: null });
    expect(queued.disbursement).toMatchObject({ kind: 'SHOP', originId: queued.id, amountXaf: 14_000, msisdn: page.msisdn, status: 'QUEUED' });
    expect(queued.day.toISOString().slice(0, 10)).toBe(world.today);
    expect(world.sent).not.toHaveBeenCalled();
    await checkLedger(page.id);
    await send();
    const paid = await only(page.id);
    expect(paid).toMatchObject({ status: 'PAID', paidXaf: 14_000, reason: null });
    expect(paid.endedAt).not.toBeNull();
    expect(await entries(paid.disbursementId)).toEqual([
      ['PAYOUT_QUEUED', { SHOP_AVAILABLE: 14_000, PAYOUT_IN_FLIGHT: -14_000 }],
      ['PAYOUT_SETTLED', { PAYOUT_IN_FLIGHT: 14_000, PROVIDER_CASH: -14_000 }],
    ]);
    expect([await available(page.id), await inFlight(page.id)]).toEqual([0, 0]);
    expect(amounts()).toEqual([14_000]);
    expect(await journal(page.id)).toEqual([{ action: 'PAYOUT_SENT', after: { payoutId: paid.id, amountXaf: 14_000, paidXaf: 14_000 } }]);
    expect(await messages(paid.id)).toMatchObject([{ kind: 'PAYOUT_SENT', userId: page.owner.id }]);
    await deliver(paid.id);
    // To the owner's account number, never the payout number, which is masked.
    expect(world.whatsapp.sent).toEqual([{ phone: '+237699000101', template: 'payout_sent', language: 'fr', params: [expect.stringMatching(/^14\s000\sF$/u), masked(page.msisdn), 'en 1 envoi'] }]);
    await checkLedger(page.id);
  });

  it('criterion 1: P2, 13 155 F when the shop bears part of the fee', async () => {
    const page = await shop('p2');
    await released(page.id, { booksXaf: 13_000, deliveryFeeXaf: 1_000, buyerFeeXaf: 845, shopFeeXaf: 845 });
    await pass();
    await send();
    expect(await only(page.id)).toMatchObject({ amountXaf: 13_155, status: 'PAID', paidXaf: 13_155 });
    await checkLedger(page.id);
  });

  it('criterion 2: P5, only 500 and 501 leave; a shop without a payable number gets no row of any kind', async () => {
    const [below, at500, at501] = [await shop('p5-499'), await shop('p5-500'), await shop('p5-501')];
    await released(below.id, 499);
    await released(at500.id, 500);
    await released(at501.id, 501);
    const without = [];
    for (const number of ['none', 'unconfirmed', 'scheduled', 'blocked'] as const) {
      const s = await shop(`no-${number}`, { number });
      await released(s.id);
      without.push(s);
    }
    await pass();
    expect([await statuses(below.id), await statuses(at500.id), await statuses(at501.id)]).toEqual([[], [[500, 'QUEUED']], [[501, 'QUEUED']]]);
    for (const s of without) {
      expect(await payouts(s.id)).toEqual([]);
      expect([await available(s.id), await inFlight(s.id)]).toEqual([14_000, 0]);
    }
    expect(await world.prisma.disbursement.count()).toBe(2);
    await checkLedger(below.id, at500.id, at501.id, ...without.map((s) => s.id));
    expect(world.captured).not.toHaveBeenCalled();
  });

  it('criterion 3: P3, a 311 sends 14 000 F in three parts: one hook call, one entry, « en 3 envois »', async () => {
    const page = await shop('p3', { digit: 1 });
    await consented(page.owner.id, '+237699000103', 'en');
    await released(page.id);
    const settled = vi.spyOn(world.hook, 'settled');
    await pass();
    await send();
    expect(amounts()).toEqual([14_000, 5_000, 4_999, 4_001]);
    const paid = await only(page.id);
    expect(paid).toMatchObject({ status: 'PAID', paidXaf: 14_000 });
    expect(settled).toHaveBeenCalledTimes(1);
    expect((await entries(paid.disbursementId)).map(([kind]) => kind)).toEqual(['PAYOUT_QUEUED', 'PAYOUT_SETTLED']);
    await deliver(paid.id);
    expect(world.whatsapp.sent.map((m) => m.params[2])).toEqual(['in 3 transfers']);
    await checkLedger(page.id);
  });

  it('criterion 4: a 403 gives the money back; the next day a new payout of it leaves', async () => {
    const page = await shop('c4-403');
    await released(page.id);
    answers(inserted('refused'));
    await pass();
    await send();
    const failed = await only(page.id);
    expect(failed).toMatchObject({ status: 'FAILED', reason: 'REFUSED', paidXaf: 0 });
    expect(await entries(failed.disbursementId)).toEqual([
      ['PAYOUT_QUEUED', { SHOP_AVAILABLE: 14_000, PAYOUT_IN_FLIGHT: -14_000 }],
      ['PAYOUT_RETURNED', { PAYOUT_IN_FLIGHT: 14_000, SHOP_AVAILABLE: -14_000 }],
    ]);
    expect(await available(page.id)).toBe(14_000);
    expect(await journal(page.id)).toEqual([{ action: 'PAYOUT_FAILED', after: { payoutId: failed.id, amountXaf: 14_000, paidXaf: 0, cause: 'REFUSED' } }]);
    expect(await messages(failed.id)).toEqual([]);
    // Not again the same day, whatever runs.
    await pass(0, '10:10');
    expect(await payouts(page.id)).toHaveLength(1);
    answers(inserted('pays'));
    await pass(1);
    await send();
    const [, again] = await payouts(page.id);
    expect(again).toMatchObject({ amountXaf: 14_000, status: 'PAID' });
    expect(again!.disbursementId).not.toBe(failed.disbursementId);
    expect(again!.disbursement.retryOfId).toBeNull();
    await checkLedger(page.id);
  });

  it('criteria 4 and 5: a 310 holds the number back until it changes or is cleared; the shop is told once', async () => {
    const page = await shop('c4-310', { digit: 8 });
    const cleared = await shop('c4-310-cleared', { digit: 8 });
    await released(page.id);
    await released(cleared.id);
    await pass();
    await send();
    for (const s of [page, cleared]) {
      const failed = await only(s.id);
      expect(failed).toMatchObject({ status: 'FAILED', reason: 'BAD_NUMBER', paidXaf: 0 });
      expect(await messages(failed.id)).toMatchObject([{ kind: 'PAYOUT_NUMBER_REFUSED', userId: s.owner.id }]);
      expect(await available(s.id)).toBe(14_000);
    }
    await pass(1);
    await pass(2);
    expect([(await payouts(page.id)).length, (await payouts(cleared.id)).length]).toEqual([1, 1]);
    expect(await view(page)).toMatchObject({ state: 'NUMBER_REFUSED', availableXaf: 14_000, numberMasked: masked(page.msisdn) });
    // Another number, and 08-19's « the number is good ».
    const next = msisdn(0);
    await world.changeNumber(page.id, next);
    await world.prisma.payout.update({ where: { id: (await only(cleared.id)).id }, data: { numberClearedAt: new Date() } });
    answers(inserted('pays'), inserted('pays'));
    await pass(3);
    await send();
    for (const s of [page, cleared]) expect((await payouts(s.id)).at(-1)).toMatchObject({ amountXaf: 14_000, status: 'PAID' });
    expect((await payouts(page.id)).at(-1)!.disbursement.msisdn).toBe(next);
    expect(await world.prisma.notification.count({ where: { kind: 'PAYOUT_NUMBER_REFUSED', userId: page.owner.id } })).toBe(1);
    await checkLedger(page.id, cleared.id);
  });

  it('criterion 4: P4, a third part refused: 9 999 settled and 4 001 returned in one transaction, paid the next day', async () => {
    const page = await shop('p4');
    await released(page.id);
    answers({ ETAT: 311, capaciteMaxUneOperation: 5_000 }, inserted('pays'), inserted('pays'), inserted('refused'));
    await pass();
    await send();
    const failed = await only(page.id);
    expect(failed).toMatchObject({ status: 'FAILED', reason: 'REFUSED', paidXaf: 9_999 });
    expect(await entries(failed.disbursementId)).toEqual(
      expect.arrayContaining([
        ['PAYOUT_SETTLED', { PAYOUT_IN_FLIGHT: 9_999, PROVIDER_CASH: -9_999 }],
        ['PAYOUT_RETURNED', { PAYOUT_IN_FLIGHT: 4_001, SHOP_AVAILABLE: -4_001 }],
      ]),
    );
    const transactions = await world.prisma.$queryRaw<{ tx: string }[]>`SELECT DISTINCT xmin::text AS "tx" FROM "LedgerTransaction" WHERE "originId" = ${failed.disbursementId}::uuid AND "originKind" <> 'PAYOUT_QUEUED'`;
    expect(transactions).toHaveLength(1);
    expect(await messages(failed.id)).toMatchObject([{ kind: 'PAYOUT_SENT' }]);
    expect(await available(page.id)).toBe(4_001);
    answers(inserted('pays'));
    await pass(1);
    await send();
    expect((await payouts(page.id)).at(-1)).toMatchObject({ amountXaf: 4_001, status: 'PAID' });
    await checkLedger(page.id);
  });

  it('criterion 6: P7, a shop owing 3 000 F: nothing and it reads what it owes; then 7 000 F', async () => {
    const page = await shop('p7');
    const owing = await order(page.id, { booksXaf: 3_000 });
    // 08-07's line, posted here: a refund after the release leaves the shop owing.
    await world.prisma.$transaction((tx) =>
      world.ledger.post(tx, {
        origin: { kind: 'REFUND_OWED', id: randomUUID() },
        lines: [debit('SHOP_AVAILABLE', 3_000, { storeId: page.id }), credit('REFUNDS_PENDING', 3_000, { orderId: owing.id })],
      }),
    );
    await pass();
    expect(await payouts(page.id)).toEqual([]);
    expect(await view(page)).toMatchObject({ state: 'OWING', availableXaf: -3_000, amountXaf: null });
    await released(page.id, 10_000);
    await pass(0, '10:10');
    expect(await only(page.id)).toMatchObject({ amountXaf: 7_000 });
    expect(await available(page.id)).toBe(0);
  });

  it('criterion 7: P6, 500 000 F today and 200 000 F the next day, never twice on a day', async () => {
    const page = await shop('p6');
    await released(page.id, 400_000);
    await released(page.id, 300_000);
    await pass();
    await send();
    await released(page.id, 1_000);
    await pass(0, '10:20');
    expect(await statuses(page.id)).toEqual([[500_000, 'PAID']]);
    expect(await view(page)).toMatchObject({ state: 'PLANNED', amountXaf: 201_000, at: at(1).toISOString() });
    await pass(1);
    await send();
    await released(page.id, 5_000);
    await pass(1, '10:20');
    expect(await statuses(page.id)).toEqual([[500_000, 'PAID'], [201_000, 'PAID']]);
    await checkLedger(page.id);
  });

  it('a lowered day’s limit: a payout is the batch’s share at most, the rest leaves the next day', async () => {
    world.money.dailyMaxXaf = 500_000;
    const page = await shop('low-limit');
    await released(page.id, 400_000);
    await released(page.id, 300_000);
    expect(await view(page)).toMatchObject({ state: 'PLANNED', amountXaf: 450_000 });
    await pass();
    expect(await statuses(page.id)).toEqual([[450_000, 'QUEUED']]);
    await send();
    // Two days on, for the batch and the job: the send above was made at this machine's hour, which may
    // be within 24 h of tomorrow's 10:00.
    await pass(2);
    await tick(2 * DAY);
    await send();
    expect(await statuses(page.id)).toEqual([[450_000, 'PAID'], [250_000, 'PAID']]);
    expect(await gate()).toMatchObject({ stopped: false });
    await checkLedger(page.id);
  });

  it('a day’s limit too low for 500 F: nothing queued, said, and the shop reads PAUSED', async () => {
    const page = await shop('tiny-limit');
    await released(page.id);
    world.money.dailyMaxXaf = 555;
    await pass();
    expect(await payouts(page.id)).toEqual([]);
    expect(world.captured.mock.calls.map(([, context]) => context)).toEqual([{ source: 'payment', errorCode: 'PAYOUT_BATCH_LIMIT_TOO_LOW' }]);
    expect(await view(page)).toMatchObject({ state: 'PAUSED', amountXaf: null });
  });

  it('a suspended shop that owes reads what it owes, not money kept for it', async () => {
    const page = await shop('owes-suspended');
    const owing = await order(page.id, { booksXaf: 3_000 });
    await world.prisma.$transaction((tx) =>
      world.ledger.post(tx, {
        origin: { kind: 'REFUND_OWED', id: randomUUID() },
        lines: [debit('SHOP_AVAILABLE', 3_000, { storeId: page.id }), credit('REFUNDS_PENDING', 3_000, { orderId: owing.id })],
      }),
    );
    await suspend(page.id);
    expect(await view(page)).toMatchObject({ state: 'OWING', availableXaf: -3_000, amountXaf: null });
  });

  it('maySend answers no to another disbursement or another amount of the same payout', async () => {
    const page = await shop('may-send');
    await released(page.id);
    await pass();
    const payout = await only(page.id);
    const request = { id: payout.disbursementId, originId: payout.id, msisdn: page.msisdn, amountXaf: 14_000 };
    const may = (change: Partial<typeof request>) => world.prisma.$transaction((tx) => world.hook.maySend(tx, { ...request, ...change }));
    expect([await may({}), await may({ id: randomUUID() }), await may({ amountXaf: 13_000 })]).toEqual([true, false, false]);
  });

  it('a refused number typed again is still refused; a replacement still waiting is said with its date', async () => {
    const [typed, waiting] = [await shop('310-typed', { digit: 8 }), await shop('310-waiting', { digit: 8 })];
    await released(typed.id);
    await released(waiting.id);
    await pass();
    await send();
    // The same digits on a new row, then a change to them that still waits: neither is another number.
    await world.changeNumber(typed.id, typed.msisdn);
    await world.confirmed(waiting.id, waiting.msisdn, { status: 'SCHEDULED', change: true, activeFrom: new Date(Date.now() + 2 * DAY) });
    await pass(1);
    for (const s of [typed, waiting]) {
      expect(await payouts(s.id)).toHaveLength(1);
      expect(await view(s)).toMatchObject({ state: 'NUMBER_REFUSED', numberMasked: masked(s.msisdn), at: null });
    }
    const next = msisdn(0);
    await world.prisma.payoutNumber.updateMany({ where: { storeId: waiting.id, status: 'SCHEDULED' }, data: { status: 'CANCELLED' } });
    const coming = await world.confirmed(waiting.id, next, { status: 'SCHEDULED', change: true, activeFrom: new Date(Date.now() + 2 * DAY) });
    expect(await view(waiting)).toMatchObject({ state: 'NUMBER_LATER', numberMasked: masked(next), at: coming.activeFrom!.toISOString() });
  });

  it('a replacement not confirmed yet is said as such, not as refused nor missing', async () => {
    const page = await shop('310-pending', { digit: 8 });
    await released(page.id);
    await pass();
    await send();
    const next = msisdn(0);
    const typed = (storeId: string, number: string) => world.prisma.payoutNumber.create({ data: { storeId, operator: 'MTN', msisdn: number } });
    const row = await typed(page.id, next);
    expect(await view(page)).toMatchObject({ state: 'NUMBER_PENDING', numberMasked: masked(next), at: null });
    // The refused digits typed again replace nothing.
    await world.prisma.payoutNumber.update({ where: { id: row.id }, data: { status: 'CANCELLED' } });
    await typed(page.id, page.msisdn);
    expect(await view(page)).toMatchObject({ state: 'NUMBER_REFUSED', numberMasked: masked(page.msisdn) });
    const first = await shop('first-pending', { number: 'unconfirmed' });
    await released(first.id);
    expect(await view(first)).toMatchObject({ state: 'NUMBER_PENDING', numberMasked: masked(first.msisdn) });
  });

  it('a queued payout says it waits while no send leaves; handed over, it is on its way', async () => {
    const page = await shop('waiting');
    await released(page.id);
    await pass();
    const waits = { state: 'WAITING', amountXaf: 14_000, numberMasked: masked(page.msisdn) };
    world.money.enabled = false;
    expect(await view(page)).toMatchObject(waits);
    world.money.enabled = true;
    await world.prisma.moneyOutGate.updateMany({ data: { stoppedAt: new Date(), stopCode: 'CEILING', stopId: randomUUID() } });
    expect(await view(page)).toMatchObject(waits);
    await world.prisma.moneyOutGate.updateMany({ data: { stoppedAt: null, stopCode: null, stopId: null } });
    // The batch's switch stops no send.
    world.config.enabled = false;
    expect(await view(page)).toMatchObject({ state: 'SENDING' });
    world.money.enabled = false;
    await world.prisma.disbursement.updateMany({ data: { status: 'IN_PROGRESS' } });
    expect(await view(page)).toMatchObject({ state: 'SENDING' });
  });

  it('a pass outside 10:00 to 11:59 queues nothing, whatever woke it', async () => {
    const page = await shop('hours');
    await released(page.id);
    for (const time of ['09:59', '12:00', '00:05']) await pass(0, time);
    expect(await payouts(page.id)).toEqual([]);
    await pass(0, '11:50');
    expect(await payouts(page.id)).toHaveLength(1);
  });

  it('criterion 8: two passes at once, twice in a row, or after a lost answer: one payout per shop and day', async () => {
    const pages = [await shop('c8-a'), await shop('c8-b'), await shop('c8-lost', { digit: 9 })];
    for (const page of pages) await released(page.id);
    await Promise.all([world.batch.pass(() => at()), world.batch.pass(() => at())]);
    await pass(0, '10:10');
    for (const page of pages) expect(await payouts(page.id)).toHaveLength(1);
    expect(await world.prisma.disbursement.count()).toBe(3);
    await send();
    // The lost answer: unknown, never sent again, and nothing new while it waits.
    const lost = await only(pages[2]!.id);
    expect(lost).toMatchObject({ status: 'UNKNOWN', reason: null, paidXaf: 0 });
    expect(await journal(pages[2]!.id)).toEqual([{ action: 'PAYOUT_HELD', after: { payoutId: lost.id, amountXaf: 14_000, paidXaf: 0, cause: 'UNKNOWN' } }]);
    await released(pages[2]!.id);
    await world.doors.restart(pages[2]!.owner.id, 'Vérifié à la main avec l’opérateur.', (await gate()).stopId);
    await pass(1);
    await tick(2 * DAY);
    expect(await payouts(pages[2]!.id)).toHaveLength(1);
    expect(world.sent.mock.calls.filter(([request]) => request.msisdn === pages[2]!.msisdn)).toHaveLength(1);
    expect([await available(pages[2]!.id), await inFlight(pages[2]!.id)]).toEqual([14_000, 14_000]);
    expect(await view(pages[2]!)).toMatchObject({ state: 'CHECKING', amountXaf: 14_000, numberMasked: masked(pages[2]!.msisdn) });
    await checkLedger(...pages.map((p) => p.id));
  });

  /** Shops never paid: they are taken in this order, their first numbers'. */
  async function inTurn(labels: string[]) {
    const shops = [];
    for (const label of labels) shops.push(await shop(label));
    return shops;
  }

  /** What was asked from MMGate, or waits, outside this batch: a reader's refund, 08-07's. */
  async function refund(amountXaf: number, status: 'SUCCEEDED' | 'HELD' | 'QUEUED' | 'IN_PROGRESS', askedAt?: Date, askedXaf = amountXaf, kind: 'REFUND' | 'SHOP' = 'REFUND') {
    const now = new Date();
    const row = await world.prisma.disbursement.create({
      data: {
        kind,
        originId: randomUUID(),
        operator: 'MTN',
        msisdn: msisdn(0),
        amountXaf,
        status: askedAt && status === 'SUCCEEDED' ? 'SUCCEEDED' : status,
        reason: status === 'HELD' ? 'NOT_SENT' : null,
        settledAt: status === 'SUCCEEDED' ? now : null,
        nextStepAt: new Date(now.getTime() + 30 * DAY),
        triesFrom: now,
      },
    });
    if (askedAt)
      await world.prisma.providerOperation.create({
        data: {
          disbursementId: row.id,
          kind: 'DISBURSE',
          state: status === 'SUCCEEDED' ? 'SUCCEEDED' : 'ACCEPTED',
          amountXaf: askedXaf,
          idoper: `OP-${randomUUID()}`,
          createdAt: askedAt,
          settledAt: status === 'SUCCEEDED' ? askedAt : null,
        },
      });
    return row;
  }

  it('criterion 9: P9, the batch stops at 900 000 F of the day, and the gate is never stopped by it', async () => {
    const shops = await inTurn(['p9-a', 'p9-b', 'p9-c', 'p9-d']);
    for (const [index, amount] of [500_000, 300_000, 200_000, 100_000].entries()) await released(shops[index]!.id, amount);
    await pass();
    expect(await Promise.all(shops.map((s) => statuses(s.id)))).toEqual([[[500_000, 'QUEUED']], [[300_000, 'QUEUED']], [], [[100_000, 'QUEUED']]]);
    await send();
    expect(await gate()).toMatchObject({ stopped: false, stopCode: null });
    expect(amounts().reduce((sum, amount) => sum + amount, 0)).toBe(900_000);
    await checkLedger(...shops.map((s) => s.id));
  });

  it('criterion 9: the shop whose latest payout is the oldest goes first', async () => {
    // The first made is the one paid last, so that the shops alone give the other order.
    const [recent, longest] = await inTurn(['order-a', 'order-b']);
    await released(recent!.id, 10_000);
    await released(longest!.id, 10_000);
    await pass();
    await send();
    // Paid at 10:00 both; the first one again the next day, so the other waits longer.
    await released(recent!.id, 1_000);
    answers(inserted('pays'));
    await pass(1);
    await send();
    await released(recent!.id, 500_000);
    await released(longest!.id, 500_000);
    world.money.dailyMaxXaf = 556_000;
    await pass(4);
    expect([(await payouts(recent!.id)).length, (await payouts(longest!.id)).length]).toEqual([2, 2]);
  });

  it('criterion 9: P10, what was asked in the last 24 h is taken off the room, refunds too', async () => {
    const page = await shop('p10');
    await released(page.id, 400_000);
    await refund(500_000, 'SUCCEEDED', at(-1, '10:01'));
    await refund(100_000, 'SUCCEEDED', at(-1, '10:01'));
    await pass();
    expect(await payouts(page.id)).toEqual([]);
    expect(await available(page.id)).toBe(400_000);
    await pass(0, '10:10');
    expect(await statuses(page.id)).toEqual([[400_000, 'QUEUED']]);
  });

  it('criterion 9: what is queued or being sent and not asked yet is taken off too', async () => {
    const page = await shop('room-queued');
    await released(page.id, 400_000);
    const queued = await refund(500_000, 'QUEUED');
    await refund(1_000, 'QUEUED');
    await pass();
    expect(await payouts(page.id)).toEqual([]);
    // Half of it asked two days ago: only the other half still waits.
    await world.prisma.disbursement.delete({ where: { id: queued.id } });
    await refund(500_000, 'IN_PROGRESS', at(-2), 250_000);
    await pass(0, '10:10');
    expect(await statuses(page.id)).toEqual([[400_000, 'QUEUED']]);
    expect(await world.doors.roomXaf(world.prisma, at(), 900_000)).toBe(900_000 - 250_000 - 1_000 - 400_000);
  });

  it('criterion 9: P11, held ones of a week ago leave the room alone', async () => {
    const page = await shop('p11');
    await released(page.id, 300_000);
    await refund(500_000, 'HELD');
    await refund(400_000, 'HELD');
    await pass();
    expect(await statuses(page.id)).toEqual([[300_000, 'QUEUED']]);
  });

  /** Everything queued leaves at `asked` and is confirmed, without the job: the room counts it at that instant. */
  async function paidAt(asked: Date, refused: string[] = []) {
    for (const d of await world.prisma.disbursement.findMany({ where: { status: 'QUEUED', kind: 'SHOP' }, orderBy: { createdAt: 'asc' } })) {
      const { storeId } = await world.prisma.payout.findUniqueOrThrow({ where: { id: d.originId }, select: { storeId: true } });
      if (refused.includes(storeId)) {
        // All but 500 F arrives, the last part is refused: « failed », and the day's limit is used all the same.
        const paidXaf = d.amountXaf - 500;
        await world.prisma.$transaction(async (tx) => {
          await tx.providerOperation.create({ data: { disbursementId: d.id, kind: 'DISBURSE', state: 'SUCCEEDED', amountXaf: paidXaf, idoper: `OP-${randomUUID()}`, createdAt: asked, settledAt: asked } });
          await tx.disbursement.update({ where: { id: d.id }, data: { status: 'FAILED', reason: 'REFUSED', settledAt: asked } });
          await world.hook.settled(tx, { id: d.id, kind: 'SHOP', originId: d.originId, amountXaf: d.amountXaf, paidXaf, unpaidXaf: 500, outcome: 'failed', reason: 'REFUSED' });
        });
        continue;
      }
      await world.prisma.$transaction(async (tx) => {
        await tx.providerOperation.create({ data: { disbursementId: d.id, kind: 'DISBURSE', state: 'SUCCEEDED', amountXaf: d.amountXaf, idoper: `OP-${randomUUID()}`, createdAt: asked, settledAt: asked } });
        await tx.disbursement.update({ where: { id: d.id }, data: { status: 'SUCCEEDED', settledAt: asked } });
        await world.hook.settled(tx, { id: d.id, kind: 'SHOP', originId: d.originId, amountXaf: d.amountXaf, paidXaf: d.amountXaf, unpaidXaf: 0, outcome: 'paid' });
      });
    }
  }
  /** A call for another shop's payout, in the window from `askedAt` on: only the room reads it. */
  async function payoutAsked(amountXaf: number, askedAt: Date) {
    for (const part of [500_000, amountXaf - 500_000]) await refund(part, 'SUCCEEDED', askedAt, part, 'SHOP');
  }
  const noRoom = () => world.captured.mock.calls.map(([, context]) => context).filter((context) => context.errorCode === 'PAYOUT_BATCH_WAITING');
  const PASSES = ['10:00', '10:10', '10:20', '10:30', '10:40', '10:50', '11:00', '11:10', '11:20', '11:30', '11:40', '11:50'];

  it('a large shop is paid within days, however small shops refill the day’s limit', async () => {
    const small = [await shop('turn-a'), await shop('turn-b'), await shop('turn-c')];
    for (const s of small) await released(s.id, 150_000);
    await pass();
    await paidAt(at(0, '10:01'));
    const big = await shop('turn-big');
    await released(big.id, 500_000);
    for (const day of [1, 2]) {
      for (const s of small) await released(s.id, 150_000);
      for (const time of PASSES) {
        await pass(day, time);
        await paidAt(new Date(at(day, time).getTime() + 60_000));
      }
    }
    expect(await statuses(big.id)).toEqual([[500_000, 'PAID']]);
    await checkLedger(big.id, ...small.map((s) => s.id));
  });

  it('a shop without room since an earlier day keeps its turn, and is reported at the last pass', async () => {
    const [big, small, behind] = await inTurn(['keep-big', 'keep-small', 'keep-behind']);
    await released(big!.id, 500_000);
    await released(small!.id, 300_000);
    await refund(500_000, 'SUCCEEDED', at(-1, '11:55'));
    // The first day: the next one is tried, and nothing is said while passes are left.
    await pass(0, '11:40');
    expect([await statuses(big!.id), await statuses(small!.id)]).toEqual([[], [[300_000, 'QUEUED']]]);
    expect(noRoom()).toEqual([]);
    await pass(0, '11:50');
    expect(noRoom()).toEqual([{ source: 'payment', errorCode: 'PAYOUT_BATCH_WAITING', storeId: big!.id }]);
    // Two days on, still no room, the small one’s payout being still queued: nothing behind it is queued.
    await released(behind!.id, 1_000);
    await refund(500_000, 'SUCCEEDED', at(1, '11:55'));
    await pass(2);
    expect([await statuses(big!.id), await statuses(behind!.id)]).toEqual([[], []]);
    await pass(2, '11:50');
    expect(noRoom()).toHaveLength(2);
    expect(await statuses(behind!.id)).toEqual([]);
    await pass(3);
    expect([await statuses(big!.id), await statuses(behind!.id)]).toEqual([[[500_000, 'QUEUED']], [[1_000, 'QUEUED']]]);
    await checkLedger(big!.id, small!.id, behind!.id);
  });

  type Shop = { id: string };
  /** Days of twelve passes, each send asked a minute after its pass. From day 2, all money is due since the day before. */
  async function simulate(days: number, shops: Shop[], { refundXaf = 0, daily = [] as [Shop, number][], refused = [] as Shop[] } = {}) {
    if (refundXaf) await refund(refundXaf, 'SUCCEEDED', at(1, '12:30'));
    /** The days in a row each shop waited with 500 F or more, the longest. */
    const waited = new Map(shops.map((s) => [s.id, { now: 0, most: 0 }]));
    for (let day = 2; day < 2 + days; day++) {
      for (const [s, amount] of daily) await released(s.id, amount);
      for (const time of PASSES) {
        await pass(day, time);
        await paidAt(new Date(at(day, time).getTime() + 60_000), refused.map((s) => s.id));
      }
      if (refundXaf) await refund(refundXaf, 'SUCCEEDED', at(day, '12:30'));
      for (const s of shops) {
        const wait = waited.get(s.id)!;
        const paid = await world.prisma.payout.count({ where: { storeId: s.id, day: new Date(at(day).toISOString().slice(0, 10)) } });
        wait.now = paid || (await available(s.id)) < 500 ? 0 : wait.now + 1;
        wait.most = Math.max(wait.most, wait.now);
      }
    }
    expect(await gate()).toMatchObject({ stopped: false });
    await checkLedger(...shops.map((s) => s.id));
    return shops.map((s) => waited.get(s.id)!.most);
  }
  const paidAmounts = async (s: Shop) => (await payouts(s.id)).map((p) => p.amountXaf);

  it.each([
    [500_000, 5_000, [445_000, 155_000]],
    [100_000, 1_000, [89_000, 89_000, 89_000]],
    [1_000_000, 405_000, [495_000, 105_000]],
    [500_000, 0, [450_000, 150_000]],
  ])('a limit of %i F and %i F of refunds every day: a large overdue shop is paid in parts, and freezes nobody', async (limit, refundXaf, parts) => {
    world.money.dailyMaxXaf = limit;
    const [big, ...small] = await inTurn(['freeze-big', 'freeze-a', 'freeze-b', 'freeze-c']);
    await released(big!.id, 600_000);
    const waited = await simulate(7, [big!, ...small], { refundXaf, daily: small.map((s) => [s, 2_000]) });
    expect((await paidAmounts(big!)).slice(0, parts.length)).toEqual(parts);
    expect(Math.max(...waited)).toBeLessThanOrEqual(1);
  }, 180_000);

  it.each([
    [1_000_000, 5_000, 250_000],
    [500_000, 5_000, 222_500],
  ])('a limit of %i F and %i F of refunds every day, four large shops at once: each in turn, never for a few francs', async (limit, refundXaf, least) => {
    world.money.dailyMaxXaf = limit;
    const large = await inTurn(['many-a', 'many-b', 'many-c', 'many-d']);
    const small = await shop('many-small');
    for (const s of large) await released(s.id, 2_000_000);
    const waited = await simulate(7, [...large, small], { refundXaf, daily: [[small, 2_000]] });
    const amounts = await Promise.all(large.map(paidAmounts));
    expect(Math.min(...amounts.flat())).toBeGreaterThanOrEqual(least);
    expect(amounts.every((list) => list.length >= 1)).toBe(true);
    // Nobody is passed over: at most one turn between the most and the least paid.
    expect(Math.max(...amounts.map((list) => list.length)) - Math.min(...amounts.map((list) => list.length))).toBeLessThanOrEqual(1);
    expect(Math.max(...waited)).toBeLessThanOrEqual(5);
  }, 180_000);

  it('a shop whose payouts all fail after a part goes behind the others, which are paid', async () => {
    world.money.dailyMaxXaf = 500_000;
    const [failing, large, small] = await inTurn(['fail-first', 'fail-large', 'fail-small']);
    await released(failing!.id, 3_000_000);
    await released(large!.id, 500_000);
    await simulate(5, [failing!, large!, small!], { daily: [[small!, 2_000]], refused: [failing!] });
    expect((await statuses(failing!.id)).every(([, status]) => status === 'FAILED')).toBe(true);
    expect(await statuses(large!.id)).toContainEqual([450_000, 'PAID']);
    expect((await payouts(small!.id)).length).toBeGreaterThanOrEqual(1);
  }, 180_000);

  it('a shop never paid counts from its first number: it does not pass before those already waiting', async () => {
    world.money.dailyMaxXaf = 556_000;
    const [old, newcomer] = await inTurn(['new-old', 'new-comer']);
    await released(old!.id, 1_000);
    await pass();
    await paidAt(at(0, '10:01'));
    await world.prisma.payoutNumber.updateMany({ where: { storeId: newcomer!.id }, data: { createdAt: at(1, '09:00') } });
    for (const s of [old!, newcomer!]) await released(s.id, 500_000);
    await pass(2);
    expect([await statuses(old!.id), await statuses(newcomer!.id)]).toEqual([
      [
        [1_000, 'PAID'],
        [500_000, 'QUEUED'],
      ],
      [],
    ]);
  });

  it('a part is paid as one payout: its ledger, its disbursement, and what the shop reads', async () => {
    world.money.dailyMaxXaf = 500_000;
    const page = await shop('part');
    await released(page.id, 600_000);
    await refund(5_000, 'SUCCEEDED', at(1, '12:30'));
    await pass(2);
    const row = await only(page.id);
    expect([row.amountXaf, row.disbursement.amountXaf]).toEqual([445_000, 445_000]);
    expect(await view(page)).toMatchObject({ state: 'SENDING', amountXaf: 445_000, availableXaf: 155_000 });
    await paidAt(at(2, '10:01'));
    expect(await view(page)).toMatchObject({ state: 'PLANNED', amountXaf: 155_000, availableXaf: 155_000, last: { status: 'PAID', amountXaf: 445_000, paidXaf: 445_000 } });
    expect(await entries(row.disbursementId)).toEqual([
      ['PAYOUT_QUEUED', { SHOP_AVAILABLE: 445_000, PAYOUT_IN_FLIGHT: -445_000 }],
      ['PAYOUT_SETTLED', { PAYOUT_IN_FLIGHT: 445_000, PROVIDER_CASH: -445_000 }],
    ]);
    await checkLedger(page.id);
  });

  it('a shop left waiting while the 11:50 pass did not run is said by the next pass, once a day', async () => {
    const big = await shop('said-big');
    await released(big.id, 500_000);
    await payoutAsked(800_000, at(1, '10:55'));
    // Day 1's 11:50 never ran.
    for (const time of ['10:00', '10:10', '10:50']) await pass(2, time);
    expect(noRoom()).toEqual([{ source: 'payment', errorCode: 'PAYOUT_BATCH_WAITING', storeId: big.id }]);
    await payoutAsked(800_000, at(2, '10:55'));
    await pass(2, '11:50');
    expect(noRoom()).toHaveLength(1);
    // Day 2's ran: the morning after says nothing again, the evening does.
    await pass(3);
    expect(noRoom()).toHaveLength(1);
    await payoutAsked(800_000, at(3, '10:55'));
    await pass(3, '11:50');
    expect(noRoom()).toHaveLength(2);
    expect(await payouts(big.id)).toEqual([]);
  });

  it('what is left of a shop paid yesterday was not due yet: the next one is tried', async () => {
    const [large, behind] = await inTurn(['rest-large', 'rest-behind']);
    await released(large!.id, 700_000);
    await released(behind!.id, 1_000);
    await pass(2);
    // Confirmed in this order: the large one has waited longer.
    await paidAt(at(2, '10:01'));
    await released(behind!.id, 1_000);
    // 99 000 F of room: too little for the 200 000 F left, enough for the other.
    await refund(300_000, 'SUCCEEDED', at(2, '10:30'));
    await pass(3);
    expect([await statuses(large!.id), await statuses(behind!.id)]).toEqual([
      [[500_000, 'PAID']],
      [
        [1_000, 'PAID'],
        [1_000, 'QUEUED'],
      ],
    ]);
    await checkLedger(large!.id, behind!.id);
  });

  it('a gate stopped during a pass queues nothing more', async () => {
    const [first, second] = await inTurn(['stop-a', 'stop-b']);
    for (const s of [first!, second!]) await released(s.id);
    const queue = world.doors.queue.bind(world.doors);
    vi.spyOn(world.doors, 'queue').mockImplementationOnce(async (tx, request) => {
      await world.prisma.moneyOutGate.updateMany({ data: { stoppedAt: new Date(), stopCode: 'CEILING', stopId: randomUUID() } });
      return queue(tx, request);
    });
    await pass();
    expect([await statuses(first!.id), await statuses(second!.id)]).toEqual([[[14_000, 'QUEUED']], []]);
    expect(await available(second!.id)).toBe(14_000);
  });

  it('a payout under way says what of it was already sent', async () => {
    const page = await shop('part-sent');
    await released(page.id);
    await pass();
    const row = await only(page.id);
    await world.prisma.providerOperation.create({ data: { disbursementId: row.disbursementId, kind: 'DISBURSE', state: 'SUCCEEDED', amountXaf: 9_999, idoper: `OP-${randomUUID()}`, createdAt: new Date(), settledAt: new Date() } });
    expect(await view(page)).toMatchObject({ state: 'SENDING', amountXaf: 14_000, sentXaf: 9_999 });
    await world.prisma.payout.update({ where: { id: row.id }, data: { status: 'HELD', reason: 'NOT_SENT' } });
    expect(await view(page)).toMatchObject({ state: 'CHECKING', amountXaf: 14_000, sentXaf: 9_999 });
  });

  it.each([
    ['the gate stopped', () => world.prisma.moneyOutGate.updateMany({ data: { stoppedAt: new Date(), stopCode: 'CEILING', stopId: randomUUID() } })],
    ['MONEY_OUT off', async () => void (world.money.enabled = false)],
    ['PAYOUT_BATCH_ENABLED=false', async () => void (world.config.enabled = false)],
  ])('criterion 10: %s: nothing queued, the money stays, the shop reads PAUSED', async (_name, pause) => {
    const page = await shop('c10');
    await released(page.id);
    await pause();
    await pass();
    expect(await payouts(page.id)).toEqual([]);
    expect(await available(page.id)).toBe(14_000);
    expect(await view(page)).toMatchObject({ state: 'PAUSED', availableXaf: 14_000, amountXaf: null, at: null });
  });

  it('criterion 10: restarted at 10:25, the 10:30 pass queues', async () => {
    const page = await shop('c10-restart');
    await released(page.id);
    await world.prisma.moneyOutGate.updateMany({ data: { stoppedAt: new Date(), stopCode: 'CEILING', stopId: randomUUID() } });
    await pass(0, '10:20');
    expect(await payouts(page.id)).toEqual([]);
    await world.doors.restart(page.owner.id, 'Plafond relevé chez le fournisseur.', (await gate()).stopId);
    await pass(0, '10:30');
    expect(await payouts(page.id)).toHaveLength(1);
  });

  it.each([
    ['305', 5, 'CEILING'],
    ['307', 7, 'BALANCE'],
  ])('criterion 11: a %s with three payouts queued: the three stay queued, nothing returned, no second one', async (_code, digit, stop) => {
    const pages = [await shop('c11-a', { digit }), await shop('c11-b', { digit }), await shop('c11-c', { digit })];
    for (const page of pages) await released(page.id);
    await pass();
    await send(3);
    expect(await gate()).toMatchObject({ stopped: true, stopCode: stop });
    for (const page of pages) {
      expect(await only(page.id)).toMatchObject({ status: 'QUEUED' });
      expect([await available(page.id), await inFlight(page.id)]).toEqual([0, 14_000]);
    }
    for (const page of pages) await released(page.id);
    await pass(1);
    await world.doors.restart(pages[0]!.owner.id, 'Compte rechargé chez le fournisseur.', (await gate()).stopId);
    await pass(1, '10:10');
    for (const page of pages) expect(await payouts(page.id)).toHaveLength(1);
    await checkLedger(...pages.map((p) => p.id));
  });

  const suspend = (storeId: string) => world.prisma.store.update({ where: { id: storeId }, data: { status: 'SUSPENDED', suspendedAt: new Date() } });
  const reinstate = (storeId: string) => world.prisma.store.update({ where: { id: storeId }, data: { status: 'APPROVED', suspendedAt: null } });
  const block = (storeId: string) => world.prisma.payoutNumber.updateMany({ where: { storeId, status: 'ACTIVE' }, data: { status: 'REFUSED' } });
  const deleteAccount = (cookie: string) => world.cart.http().delete('/v1/me').set('Cookie', cookie).send({ confirmation: 'SUPPRIMER', current: READER_PASS }).expect(204);

  it('criterion 12: before the batch, a suspended, blocked or deleted one gets nothing; reinstated, it is paid', async () => {
    const [suspended, blocked, gone] = [await shop('c12-suspended'), await shop('c12-blocked'), await shop('c12-deleted')];
    for (const s of [suspended, blocked, gone]) await released(s.id);
    await suspend(suspended.id);
    // A release goes on while the shop is suspended; the payout does not.
    await released(suspended.id, 1_000);
    await block(blocked.id);
    await deleteAccount(gone.owner.cookie);
    await pass();
    for (const s of [suspended, blocked, gone]) expect(await payouts(s.id)).toEqual([]);
    expect(await available(suspended.id)).toBe(15_000);
    expect(await view(suspended)).toMatchObject({ state: 'SUSPENDED', availableXaf: 15_000, numberMasked: null });
    expect(await view(blocked)).toMatchObject({ state: 'NO_NUMBER', availableXaf: 14_000 });
    await reinstate(suspended.id);
    await pass(0, '10:10');
    expect(await only(suspended.id)).toMatchObject({ amountXaf: 15_000 });
    await checkLedger(suspended.id, blocked.id, gone.id);
  });

  it('criterion 12: a change not yet due leaves the old number; once due, the batch pays the new one', async () => {
    const page = await shop('c12-change');
    await released(page.id);
    const next = msisdn(0);
    const change = await world.confirmed(page.id, next, { status: 'SCHEDULED', change: true, activeFrom: new Date(Date.now() + 2 * DAY) });
    await pass();
    expect((await only(page.id)).disbursement.msisdn).toBe(page.msisdn);
    await send();
    await released(page.id);
    await world.prisma.payoutNumber.updateMany({ where: { storeId: page.id, status: 'ACTIVE' }, data: { status: 'REPLACED' } });
    await world.prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('ALTER TABLE "PayoutNumber" DISABLE TRIGGER USER');
      await tx.payoutNumber.update({ where: { id: change.id }, data: { confirmedAt: new Date(Date.now() - 73 * 3_600_000), activeFrom: new Date(Date.now() - 1000), status: 'ACTIVE' } });
      await tx.$executeRawUnsafe('ALTER TABLE "PayoutNumber" ENABLE TRIGGER USER');
    });
    answers(inserted('pays'));
    await pass(1);
    expect((await payouts(page.id)).at(-1)!.disbursement.msisdn).toBe(next);
  });

  it.each([
    ['suspended', (s: { id: string }) => suspend(s.id)],
    ['its number changed', (s: { id: string }) => world.changeNumber(s.id, msisdn(0))],
    // The same digits on another row: a change still to be verified could hide behind them.
    ['its number replaced by the same digits', (s: { id: string; msisdn: string }) => world.changeNumber(s.id, s.msisdn)],
    ['its number blocked', (s: { id: string }) => block(s.id)],
    ['its owner’s account deleted', (s: { owner: { cookie: string } }) => deleteAccount(s.owner.cookie)],
  ])('criterion 12: %s between the queue and the call: no call, HELD, the money stays in flight', async (_name, change) => {
    const page = await shop('c12-between');
    await released(page.id);
    await pass();
    await change(page);
    await send();
    expect(world.sent).not.toHaveBeenCalled();
    const held = await only(page.id);
    expect(held).toMatchObject({ status: 'HELD', reason: 'ORIGIN_REFUSED', paidXaf: 0 });
    expect(held.disbursement).toMatchObject({ status: 'HELD' });
    expect([await available(page.id), await inFlight(page.id)]).toEqual([0, 14_000]);
    expect(await journal(page.id)).toEqual([{ action: 'PAYOUT_HELD', after: { payoutId: held.id, amountXaf: 14_000, paidXaf: 0, cause: 'ORIGIN_REFUSED' } }]);
    expect(await messages(held.id)).toEqual([]);
    await checkLedger(page.id);
  });

  it('criterion 13: one order released and one still held (in dispute): only the released one is paid', async () => {
    const page = await shop('c13');
    await released(page.id, 9_000);
    await order(page.id, { booksXaf: 5_000 });
    await pass();
    expect(await only(page.id)).toMatchObject({ amountXaf: 9_000 });
    await checkLedger(page.id);
  });

  it('criterion 15: an outcome that is not the payout’s disbursement or amount throws and writes nothing', async () => {
    const page = await shop('c15');
    await released(page.id);
    await pass();
    const payout = await only(page.id);
    const base = { id: payout.disbursementId, kind: 'SHOP' as const, originId: payout.id, amountXaf: 14_000, paidXaf: 14_000, unpaidXaf: 0, outcome: 'paid' as const };
    const settled = (outcome: Record<string, unknown>) => world.prisma.$transaction((tx) => world.hook.settled(tx, { ...base, ...outcome } as never));
    await expect(settled({ id: randomUUID() })).rejects.toThrow(/not the one of its payout/);
    await expect(settled({ originId: randomUUID() })).rejects.toThrow(/not the one of its payout/);
    await expect(settled({ amountXaf: 13_000, paidXaf: 13_000 })).rejects.toThrow(/not the one of its payout/);
    await expect(settled({ paidXaf: 13_000, unpaidXaf: 0 })).rejects.toThrow(/not the one of its payout/);
    await expect(settled({ paidXaf: 13_000, unpaidXaf: 1_000 })).rejects.toThrow(/not in full/);
    expect(await only(page.id)).toMatchObject({ status: 'QUEUED' });
    expect(await entries(payout.disbursementId)).toHaveLength(1);
    expect([await journal(page.id), await messages(payout.id)]).toEqual([[], []]);

    // Held twice says it once; a late « paid » on a held one is accepted; then nothing moves it.
    await settled({ outcome: 'held', reason: 'NOT_SENT', paidXaf: 0, unpaidXaf: 14_000 });
    await settled({ outcome: 'held', reason: 'NOT_SENT', paidXaf: 0, unpaidXaf: 14_000 });
    expect(await journal(page.id)).toHaveLength(1);
    await send();
    expect(await only(page.id)).toMatchObject({ status: 'HELD' });
  });

  it('criterion 15: a held payout cancelled by hand gives its money back; a final one is never settled again', async () => {
    const page = await shop('c15-cancel');
    await released(page.id);
    await pass();
    await suspend(page.id);
    await send();
    const held = await only(page.id);
    await world.prisma.$transaction((tx) => world.doors.cancel(tx, held.disbursementId));
    const cancelled = await only(page.id);
    expect(cancelled).toMatchObject({ status: 'FAILED', reason: 'CANCELLED', paidXaf: 0 });
    expect(await available(page.id)).toBe(14_000);
    const again = { id: held.disbursementId, kind: 'SHOP' as const, originId: held.id, amountXaf: 14_000, paidXaf: 14_000, unpaidXaf: 0, outcome: 'paid' as const };
    await expect(world.prisma.$transaction((tx) => world.hook.settled(tx, again))).rejects.toThrow(/already FAILED/);
    expect(await entries(held.disbursementId)).toHaveLength(2);
    await checkLedger(page.id);
  });

  it('criterion 16: a shop whose transaction fails leaves nothing behind; the others are paid, and the next pass takes it', async () => {
    const [broken, fine] = await inTurn(['c16-a', 'c16-b']);
    await released(broken!.id);
    await released(fine!.id);
    const post = world.ledger.post.bind(world.ledger);
    const failing = vi.spyOn(world.ledger, 'post').mockImplementation(async (tx, entry) => {
      if (entry.origin.kind === 'PAYOUT_QUEUED' && entry.lines.some((line) => line.storeId === broken!.id)) throw new Error('the database went away');
      return post(tx, entry);
    });
    await pass();
    expect(await payouts(broken!.id)).toEqual([]);
    expect(await world.prisma.disbursement.count()).toBe(1);
    expect(await available(broken!.id)).toBe(14_000);
    expect(await payouts(fine!.id)).toHaveLength(1);
    expect(world.captured.mock.calls.map(([, context]) => context)).toContainEqual({ source: 'payment', errorCode: 'PAYOUT_BATCH_FAILED', storeId: broken!.id });
    failing.mockRestore();
    await pass(0, '10:10');
    expect(await payouts(broken!.id)).toHaveLength(1);
    await send();
    expect(amounts()).toEqual([14_000, 14_000]);
    await checkLedger(broken!.id, fine!.id);
  });

  it('criterion 16: a crash inside the hook writes nothing of the end; asked again, it writes it once, and nothing is sent twice', async () => {
    const page = await shop('c16-hook');
    await released(page.id);
    await pass();
    const post = world.ledger.post.bind(world.ledger);
    let crashes = 1;
    vi.spyOn(world.ledger, 'post').mockImplementation(async (tx, entry) => {
      const posted = await post(tx, entry);
      // After the payout's row and the entry: the whole transaction goes.
      if (entry.origin.kind === 'PAYOUT_SETTLED' && crashes-- > 0) throw new Error('the process died');
      return posted;
    });
    await send(4);
    const during = await only(page.id);
    expect(during).toMatchObject({ status: 'QUEUED', paidXaf: 0 });
    expect(await entries(during.disbursementId)).toHaveLength(1);
    expect(await messages(during.id)).toEqual([]);
    await tick(6 * 60_000);
    const after = await only(page.id);
    expect(after).toMatchObject({ status: 'PAID', paidXaf: 14_000 });
    expect(await entries(after.disbursementId)).toHaveLength(2);
    expect(await messages(after.id)).toHaveLength(1);
    expect(amounts()).toEqual([14_000]);
    await checkLedger(page.id);
  });

  it('criterion 18: each state of the shop’s view, its own shop only, every number masked', async () => {
    const page = await shop('c18');
    const other = await shop('c18-other');
    expect(await view(page)).toEqual({ availableXaf: 0, state: 'BELOW_MIN', amountXaf: null, sentXaf: 0, at: null, numberMasked: masked(page.msisdn), last: null });
    await released(page.id);
    // Today's 10:00 until the 11:50 pass by the database's clock, else tomorrow's.
    const planned = await view(page);
    expect(planned).toMatchObject({ availableXaf: 14_000, state: 'PLANNED', amountXaf: 14_000, numberMasked: masked(page.msisdn) });
    expect([at(0).toISOString(), at(1).toISOString()]).toContain(planned.at);
    await pass();
    expect(await view(page)).toMatchObject({ availableXaf: 0, state: 'SENDING', amountXaf: 14_000, at: null, numberMasked: masked(page.msisdn) });
    await send();
    const done = await view(page);
    expect(done).toMatchObject({ state: 'BELOW_MIN', last: { amountXaf: 14_000, paidXaf: 14_000, status: 'PAID' } });
    expect((done.last as { at: string }).at).toBe((await only(page.id)).endedAt!.toISOString());

    const noNumber = await shop('c18-none', { number: 'none' });
    await released(noNumber.id);
    expect(await view(noNumber)).toMatchObject({ state: 'NO_NUMBER', numberMasked: null, at: null });
    const later = await shop('c18-later', { number: 'scheduled' });
    await released(later.id);
    const scheduled = await view(later);
    expect(scheduled).toMatchObject({ state: 'NUMBER_LATER', numberMasked: masked(later.msisdn) });
    expect(Date.parse(scheduled.at as string)).toBeGreaterThan(Date.now() + DAY);

    await released(other.id, 30_000);
    expect(await view(other)).toMatchObject({ availableXaf: 30_000, numberMasked: masked(other.msisdn), last: null });
    // No parameter names another shop.
    expect((await read(page.owner.cookie).query({ storeId: other.id }).expect(200)).body).toMatchObject({ availableXaf: 0 });
    const reader = await world.cart.reader('c18-reader');
    const refused = (await read(reader.cookie).expect(403)).body;
    const elsewhere = (await world.cart.http().get('/v1/seller/payout-number').set('Cookie', reader.cookie).expect(403)).body;
    // The same refusal; only the request's id differs.
    expect({ ...refused.error, requestId: null }).toEqual({ ...elsewhere.error, requestId: null });
    await world.cart.http().get('/v1/seller/payouts/next').expect(401);
    await suspend(page.id);
    expect(await view(page)).toMatchObject({ state: 'SUSPENDED' });
  });

  it('criterion 18: no log line, report, journal line or message row holds a whole number', async () => {
    const lines: unknown[][] = [];
    for (const method of ['log', 'warn', 'error', 'debug'] as const) vi.spyOn(Logger.prototype, method).mockImplementation((...args: unknown[]) => void lines.push(args));
    const pages = [await shop('log-ok'), await shop('log-310', { digit: 8 }), await shop('log-lost', { digit: 9 })];
    for (const page of pages) await released(page.id);
    await pass();
    await send();
    const said = inspect(
      [
        lines,
        world.captured.mock.calls,
        await world.prisma.auditEntry.findMany({ where: { subjectId: { in: pages.map((p) => p.id) } } }),
        await world.prisma.notification.findMany({ where: { refType: 'Payout' } }),
        await Promise.all(pages.map((p) => view(p))),
      ],
      { depth: 8, maxArrayLength: null, maxStringLength: null },
    );
    expect(lines.length).toBeGreaterThan(0);
    for (const page of pages) expect(said).not.toContain(page.msisdn);
  });

  it('criterion 20: no route queues a payout or takes an amount or a number: a seller has one read, the desk decides on payouts that exist', async () => {
    const routes = servedRoutes(world.app).filter(({ path }) => /payout/i.test(path) && !/payout-number/.test(path));
    // Story 08-19's desk acts on a payout the batch queued, with a reason and nothing else (its own file refuses the rest).
    expect(routes.map(({ method, path }) => `${method} ${path}`).sort()).toEqual([
      'GET /v1/admin/payouts',
      'GET /v1/seller/payouts/next',
      'POST /v1/admin/payouts/:id/cancel',
      'POST /v1/admin/payouts/:id/clear-number',
      'POST /v1/admin/payouts/:id/resume',
    ]);
    const page = await shop('c20');
    for (const path of ['/v1/seller/payouts', '/v1/seller/payouts/next', '/v1/admin/payouts']) await world.cart.http().post(path).set('Cookie', page.owner.cookie).send({ amountXaf: 1_000, msisdn: '671731400' }).expect(404);
  });
});
