import { randomUUID } from 'node:crypto';
import { ModulesContainer } from '@nestjs/core';
import { vi } from 'vitest';
import { AuditService } from '../src/audit/public/index.js';
import { DisbursementBook, DisbursementHooks, Disbursements, MONEY_OUT_CONFIG, PAYMENT_PROVIDER } from '../src/payments/public/index.js';
import { DAY, inserted, payoutWorld } from './fixtures/payout-world.js';
import { proveSecondFactor } from './fixtures/second-factor.js';

/**
 * « Le bureau des versements » (story 08-19): what the owner sees of the money going out, and what
 * they may do about it, through 08-14's doors: restart after a stop, « Relancer », « Annuler », « Le
 * numéro est bon ». Races hold one transaction open on purpose: no test waits on luck.
 */
const REASON = 'Vérifié avec la boutique et MMGate.';

describe('the payouts desk (story 08-19)', () => {
  const world = payoutWorld('payouts-desk-e2e-');
  const { shop, released, pass, send, tick, payouts, available, inFlight, entries, checkLedger, answers, gate, msisdn, changeNumber } = world;
  let admin: { id: string; cookie: string };

  beforeAll(() => world.start());
  beforeEach(async () => {
    await world.reset();
    admin = await anAdmin('admin');
  });
  afterAll(async () => {
    await world.clear();
    await world.app.close();
  });

  async function anAdmin(label: string) {
    const account = await world.cart.reader(label);
    await world.prisma.user.update({ where: { id: account.id }, data: { role: 'ADMIN', emailVerifiedAt: new Date() } });
    await proveSecondFactor(world.prisma, account.id);
    return account;
  }

  const http = () => world.cart.http();
  const moneyOut = async () => (await http().get('/v1/admin/money-out').set('Cookie', admin.cookie).expect(200)).body as Record<string, unknown>;
  const restart = (stopId: unknown, body: Record<string, unknown> = {}, cookie = admin.cookie) =>
    http().post('/v1/admin/money-out/restart').set('Cookie', cookie).send({ reason: REASON, stopId, ...body });
  type Row = { id: string; status: string; reason: string | null; actions: string[]; notPayable: boolean; overDailyMax: boolean; noRoom: boolean; roomAt: string | null; waiting: boolean; amountXaf: number; sentXaf: number; numberMasked: string; shopName: string; day: string; parts: { amountXaf: number; state: string; at: string }[] };
  type Page = { items: Row[]; nextCursor: string | null; attentionCount: number };
  const list = async (query: Record<string, string> = {}) => (await http().get('/v1/admin/payouts').query(query).set('Cookie', admin.cookie).expect(200)).body as Page;
  const rowOf = async (payoutId: string) => (await list({ state: 'all' })).items.find((item) => item.id === payoutId)!;
  type Action = 'resume' | 'cancel' | 'clear-number';
  const act = (action: Action, payoutId: string, body: Record<string, unknown> = { reason: REASON }, cookie = admin.cookie) =>
    http().post(`/v1/admin/payouts/${payoutId}/${action}`).set('Cookie', cookie).send(body);
  const codeOf = async (call: ReturnType<typeof act>, status = 409) => (await call.expect(status)).body.error.code as string;

  const only = async (storeId: string) => {
    const rows = await payouts(storeId);
    expect(rows).toHaveLength(1);
    return rows[0]!;
  };
  const amounts = () => world.sent.mock.calls.map(([request]) => request.amountXaf);
  const desk = (action: string) => world.prisma.auditEntry.findMany({ where: { action } });
  const DESK_CODES = ['PAYOUT_RETRIED', 'PAYOUT_CANCELLED', 'PAYOUT_NUMBER_CLEARED', 'MONEY_OUT_RESTARTED'];
  /** Everything an action of the desk could write. */
  const written = async () => ({
    payouts: await world.prisma.payout.findMany({ orderBy: { id: 'asc' } }),
    disbursements: await world.prisma.disbursement.findMany({ orderBy: { id: 'asc' }, select: { id: true, status: true, reason: true, settledAt: true } }),
    ledger: await world.prisma.ledgerTransaction.count(),
    journal: await world.prisma.auditEntry.count({ where: { action: { in: [...DESK_CODES, 'PAYOUT_SENT', 'PAYOUT_FAILED'] } } }),
    messages: await world.prisma.notification.count({ where: { refType: 'Payout' } }),
    gate: await gate(),
  });

  const suspend = (storeId: string) => world.prisma.store.update({ where: { id: storeId }, data: { status: 'SUSPENDED', suspendedAt: new Date() } });
  const reinstate = (storeId: string) => world.prisma.store.update({ where: { id: storeId }, data: { status: 'APPROVED', suspendedAt: null } });

  /** D1: 14 000 F queued, the shop suspended before the send: held, no call made. */
  async function heldBeforeAnyCall(label = 'd1') {
    const page = await shop(label);
    await released(page.id);
    await pass();
    await suspend(page.id);
    await send();
    const payout = await only(page.id);
    expect(payout).toMatchObject({ status: 'HELD', reason: 'ORIGIN_REFUSED', paidXaf: 0 });
    return { page, payout };
  }

  /** D2: 14 000 F in three parts, 5 000 and 4 999 paid, then held before the third. */
  async function heldPartPaid(label = 'd2') {
    const page = await shop(label);
    await released(page.id);
    const maySend = world.hook.maySend.bind(world.hook);
    let asked = 0;
    const refuses = vi.spyOn(world.hook, 'maySend').mockImplementation(async (tx, request) => (++asked < 4 ? maySend(tx, request) : false));
    answers({ ETAT: 311, capaciteMaxUneOperation: 5_000 }, inserted('pays'), inserted('pays'));
    await pass();
    await send();
    refuses.mockRestore();
    const payout = await only(page.id);
    expect(payout).toMatchObject({ status: 'HELD', reason: 'ORIGIN_REFUSED', paidXaf: 0 });
    expect(amounts()).toEqual([14_000, 5_000, 4_999]);
    return { page, payout };
  }

  /** A step held open: `reached` once it got there, `release` lets it go on. */
  function pause() {
    let arrived!: () => void;
    let release!: () => void;
    const reached = new Promise<void>((resolve) => (arrived = resolve));
    const go = new Promise<void>((resolve) => (release = resolve));
    return { reached, release, hold: async () => (arrived(), await go) };
  }
  /** The first transaction to journal `action` stops after that line, before its commit. */
  function holdAt(action: string) {
    const step = pause();
    const audit = world.app.get(AuditService);
    const record = audit.record.bind(audit);
    let held = false;
    vi.spyOn(audit, 'record').mockImplementation(async (tx, entry) => {
      const line = await record(tx, entry);
      if (entry.action === action && !held) {
        held = true;
        await step.hold();
      }
      return line;
    });
    return step;
  }
  /** `count` sessions of this database waiting for a lock. */
  const waiting = (count: number) =>
    vi.waitFor(
      async () => {
        const [row] = await world.prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM pg_stat_activity WHERE "datname" = current_database() AND "wait_event_type" = 'Lock'`;
        expect(row!.n).toBe(count);
      },
      { timeout: 3_000, interval: 20 },
    );
  const answer = (call: ReturnType<typeof act>) => call.then((res) => [res.status, res.body.error?.code ?? null] as const);

  it('one registry of hooks and one set of doors in the whole API: with two, « Annuler » would answer 500', () => {
    const instances = (token: unknown) =>
      new Set([...world.app.get(ModulesContainer).values()].flatMap((module) => [...module.providers.values()].filter((provider) => provider.token === token).map((provider) => provider.instance)));
    for (const token of [DisbursementHooks, Disbursements, MONEY_OUT_CONFIG, PAYMENT_PROVIDER]) expect(instances(token).size).toBe(1);
    const hooks = world.app.get(DisbursementHooks);
    expect([hooks.get('SHOP'), hooks.get('REFUND')].map(Boolean)).toEqual([true, true]);
  });

  describe('restart after a stop', () => {
    /** Two shops' payouts queued, the first call answered 307: everything stops. */
    async function stoppedByBalance() {
      const pages = [await shop('stop-a'), await shop('stop-b')];
      for (const page of pages) await released(page.id);
      await pass();
      answers({ ETAT: 307 });
      await send(3);
      expect(await gate()).toMatchObject({ stopped: true, stopCode: 'BALANCE' });
      return pages;
    }

    it('the page says whether money leaves, why not, and what waits', async () => {
      expect(await moneyOut()).toEqual({ enabled: true, stopped: false, stopCode: null, stopId: null, stoppedAt: null, laterStop: null, roomAt: null, queued: { count: 0, amountXaf: 0 }, dailyMaxXaf: 1_000_000 });
      await stoppedByBalance();
      const stop = await gate();
      expect(await moneyOut()).toEqual({
        enabled: true,
        stopped: true,
        stopCode: 'BALANCE',
        stopId: stop.stopId,
        stoppedAt: stop.stoppedAt!.toISOString(),
        laterStop: null,
        roomAt: null,
        queued: { count: 2, amountXaf: 28_000 },
        dailyMaxXaf: 1_000_000,
      });
      world.money.enabled = false;
      expect(await moneyOut()).toMatchObject({ enabled: false, stopped: true });
    });

    it('criterion 1: a restart opens the gate, journals who and why, and each queued payout leaves once; twice is one', async () => {
      const pages = await stoppedByBalance();
      const { stopId } = await moneyOut();
      const opened = (await restart(stopId).expect(200)).body as Record<string, unknown>;
      expect(opened).toMatchObject({ stopped: false, stopCode: null, stopId: null, queued: { count: 2, amountXaf: 28_000 } });
      // The second click: the page's fresh state, not an error, and no second line.
      expect((await restart(stopId).expect(200)).body).toMatchObject({ stopped: false });
      expect(await desk('MONEY_OUT_RESTARTED')).toMatchObject([{ actorId: admin.id, reason: REASON }]);
      expect(await desk('MONEY_OUT_RESTARTED')).toHaveLength(1);
      await send();
      expect(amounts()).toEqual([14_000, 14_000, 14_000]);
      for (const page of pages) expect(await only(page.id)).toMatchObject({ status: 'PAID' });
      await checkLedger(...pages.map((page) => page.id));
    });

    it('criterion 1: two clicks at the same moment are one restart', async () => {
      await stoppedByBalance();
      const { stopId } = await moneyOut();
      const held = holdAt('MONEY_OUT_RESTARTED');
      const first = restart(stopId).then((res) => res.status);
      await held.reached;
      const second = restart(stopId).then((res) => [res.status, res.body.stopped] as const);
      await waiting(1);
      held.release();
      expect([await first, await second]).toEqual([200, [200, false]]);
      expect(await desk('MONEY_OUT_RESTARTED')).toHaveLength(1);
    });

    it('criterion 2: a newer stop than the one shown is not lifted; the page then shows the new cause', async () => {
      await stoppedByBalance();
      const { stopId } = await moneyOut();
      await world.app.get(DisbursementBook).stopGate('UNKNOWN_ANSWER', (time) => time);
      const before = await written();
      expect(await codeOf(restart(stopId))).toBe('STOP_CHANGED');
      expect(await codeOf(restart(null))).toBe('STOP_CHANGED');
      expect(await written()).toEqual(before);
      const now = await moneyOut();
      expect(now).toMatchObject({ stopped: true, stopCode: 'UNKNOWN_ANSWER' });
      expect(now.stopId).not.toBe(stopId);
      await restart(now.stopId).expect(200);
    });

    it('after a restore, a later serious stop is shown beside it and RESTORE stays; restarting needs the latest stop', async () => {
      const book = world.app.get(DisbursementBook);
      // An earlier stop, lifted since: not a later one.
      await book.stopGate('BALANCE', (time) => time);
      await restart((await moneyOut()).stopId).expect(200);
      await restoreStep();
      const restored = await moneyOut();
      expect(restored).toMatchObject({ stopCode: 'RESTORE', laterStop: null });

      await book.stopGate('UNKNOWN_ANSWER', (time) => time);
      const later = await moneyOut();
      expect(later).toMatchObject({ stopCode: 'RESTORE', stoppedAt: restored.stoppedAt, laterStop: { code: 'UNKNOWN_ANSWER', at: expect.any(String) } });
      expect(later.stopId).not.toBe(restored.stopId);
      expect(await codeOf(restart(restored.stopId))).toBe('STOP_CHANGED');
      // The latest cause is the one named.
      await book.stopGate('MISMATCH', (time) => time);
      expect(await moneyOut()).toMatchObject({ stopCode: 'RESTORE', laterStop: { code: 'MISMATCH' } });
      expect((await restart((await moneyOut()).stopId).expect(200)).body).toMatchObject({ stopped: false, laterStop: null });
    });

    /** Step 3 of the restore, as docs/ops/backups.md has it written by hand. */
    const restoreStep = () => world.prisma.$executeRaw`UPDATE "MoneyOutGate" SET "stoppedAt" = coalesce("stoppedAt", now() AT TIME ZONE 'UTC'), "stopCode" = 'RESTORE', "stopId" = gen_random_uuid(), "stopDisbursementId" = NULL, "alertedAt" = NULL`;

    it('restored over a stop already there: its cause is still named, once the step is run once or twice', async () => {
      const book = world.app.get(DisbursementBook);
      // Lifted before the backup: not one to settle.
      await book.stopGate('MISMATCH', (time) => time);
      await restart((await moneyOut()).stopId).expect(200);
      // `stoppedAt` is the job's clock, the journal's date the database's: here the cause reads older than its stop.
      await book.stopGate('UNKNOWN_ANSWER', (time) => new Date(time.getTime() + 60_000));
      const { stoppedAt } = await moneyOut();
      await restoreStep();
      expect(await moneyOut()).toMatchObject({ stopCode: 'RESTORE', stoppedAt, laterStop: { code: 'UNKNOWN_ANSWER' } });
      const first = await moneyOut();
      await restoreStep();
      const second = await moneyOut();
      expect(second).toMatchObject({ stopCode: 'RESTORE', stoppedAt, laterStop: first.laterStop });
      expect(await codeOf(restart(first.stopId))).toBe('STOP_CHANGED');
      expect((await restart(second.stopId).expect(200)).body).toMatchObject({ stopped: false, laterStop: null });
    });

    it('MONEY_OUT off: restarting stays possible and sends nothing', async () => {
      await stoppedByBalance();
      world.money.enabled = false;
      world.sent.mockClear();
      expect((await restart((await moneyOut()).stopId).expect(200)).body).toMatchObject({ enabled: false, stopped: false });
      await send(3);
      expect(world.sent).not.toHaveBeenCalled();
    });

    it('DAILY_LIMIT says from when there is room; restarted before, it stops again and nothing is lost', async () => {
      const pages = [await shop('limit-a'), await shop('limit-b')];
      for (const page of pages) await released(page.id);
      await pass();
      world.money.dailyMaxXaf = 20_000;
      await send(4);
      expect(await gate()).toMatchObject({ stopped: true, stopCode: 'DAILY_LIMIT' });
      const [operation] = await world.prisma.providerOperation.findMany({ where: { kind: 'DISBURSE' } });
      const state = await moneyOut();
      expect(state).toMatchObject({ stopCode: 'DAILY_LIMIT', queued: { count: 1, amountXaf: 14_000 }, roomAt: new Date(operation!.createdAt.getTime() + DAY).toISOString() });
      await restart(state.stopId).expect(200);
      await tick(6_000);
      expect(await gate()).toMatchObject({ stopped: true, stopCode: 'DAILY_LIMIT' });
      expect(amounts()).toEqual([14_000]);
      // Room for it now: no date to give.
      world.money.dailyMaxXaf = 1_000_000;
      expect(await moneyOut()).toMatchObject({ roomAt: null });
    });
  });

  describe('what the desk offers and says (review 1)', () => {
    it('a held payout of a shop that cannot be paid now offers no « Relancer », and says so', async () => {
      const { page, payout } = await heldBeforeAnyCall('offers');
      const offered = async () => {
        const { actions, notPayable } = await rowOf(payout.id);
        return { actions, notPayable };
      };
      const no = { actions: ['cancel'], notPayable: true };
      const yes = { actions: ['resume', 'cancel'], notPayable: false };
      expect(await offered()).toEqual(no);
      await reinstate(page.id);
      expect(await offered()).toEqual(yes);
      await world.prisma.payoutNumber.updateMany({ where: { storeId: page.id, status: 'ACTIVE' }, data: { status: 'REFUSED' } });
      expect(await offered()).toEqual(no);
      await changeNumber(page.id, msisdn(0));
      expect(await offered()).toEqual(no);
    });

    it('a refused payout says when its shop cannot be paid now, on any number', async () => {
      const page = await shop('refused-note');
      await released(page.id);
      answers(inserted('refused'));
      await pass();
      await send();
      const { id } = await only(page.id);
      const said = async () => {
        const { status, reason, actions, notPayable } = await rowOf(id);
        expect({ status, reason, actions }).toEqual({ status: 'FAILED', reason: 'REFUSED', actions: [] });
        return notPayable;
      };
      expect(await said()).toBe(false);
      await suspend(page.id);
      expect(await said()).toBe(true);
      await reinstate(page.id);
      await world.prisma.payoutNumber.updateMany({ where: { storeId: page.id, status: 'ACTIVE' }, data: { status: 'REFUSED' } });
      expect(await said()).toBe(true);
      // Another number: the next payout would go to it.
      await changeNumber(page.id, msisdn(0));
      expect(await said()).toBe(false);
    });

    it('a queued payout says it waits while the gate is stopped or MONEY_OUT is off, never while a part is under way', async () => {
      const page = await shop('waits');
      await released(page.id);
      await pass();
      const { id } = await only(page.id);
      expect(await rowOf(id)).toMatchObject({ status: 'QUEUED', waiting: false });
      world.money.enabled = false;
      expect(await rowOf(id)).toMatchObject({ waiting: true });
      world.money.enabled = true;
      await world.app.get(DisbursementBook).stopGate('BALANCE', (time) => time);
      expect(await rowOf(id)).toMatchObject({ waiting: true });
      await restart((await moneyOut()).stopId).expect(200);
      expect(await rowOf(id)).toMatchObject({ waiting: false });
      answers(inserted('ignored'));
      await tick();
      await world.app.get(DisbursementBook).stopGate('BALANCE', (time) => time);
      expect(await rowOf(id)).toMatchObject({ status: 'QUEUED', actions: [], waiting: false });
    });

    it('« Relancer » while nothing can leave answers a row that waits, which the desk says', async () => {
      const { page, payout } = await heldBeforeAnyCall('resumed-waiting');
      await reinstate(page.id);
      world.money.enabled = false;
      const row = (await act('resume', payout.id).expect(200)).body as Row;
      expect(row).toMatchObject({ status: 'QUEUED', waiting: true });
      expect(amounts()).toEqual([]);
    });

    it('held yesterday, cancelled today between two passes: the next pass, ten minutes later, pays it again', async () => {
      const page = await shop('between-passes');
      await released(page.id);
      await pass(-1);
      await suspend(page.id);
      await send();
      const held = await only(page.id);
      expect(held).toMatchObject({ status: 'HELD' });
      await reinstate(page.id);
      // Nothing while it is held: a shop has one unfinished payout.
      await pass(0, '10:10');
      expect(await payouts(page.id)).toHaveLength(1);
      await act('cancel', held.id).expect(200);
      await pass(0, '10:20');
      expect((await payouts(page.id)).at(-1)).toMatchObject({ day: new Date(`${world.today}T00:00:00Z`), amountXaf: 14_000, status: 'QUEUED' });
      await send();
      expect((await payouts(page.id)).at(-1)).toMatchObject({ status: 'PAID' });
      expect(amounts()).toEqual([14_000]);
      await checkLedger(page.id);
    });
  });

  describe('« Relancer »', () => {
    it('criterion 3, D3: sends only what was not paid, then the payout is settled once', async () => {
      const { page, payout } = await heldPartPaid('d3');
      expect([await available(page.id), await inFlight(page.id)]).toEqual([0, 14_000]);
      const row = (await act('resume', payout.id).expect(200)).body as Row;
      expect(row).toMatchObject({ id: payout.id, status: 'QUEUED', reason: null, sentXaf: 9_999 });
      expect(await only(page.id)).toMatchObject({ status: 'QUEUED', reason: null, disbursementId: payout.disbursementId });
      expect(await desk('PAYOUT_RETRIED')).toMatchObject([{ actorId: admin.id, reason: REASON, subjectType: 'Store', subjectId: page.id, after: { payoutId: payout.id, amountXaf: 14_000 } }]);
      answers(inserted('pays'));
      await send();
      expect(amounts()).toEqual([14_000, 5_000, 4_999, 4_001]);
      expect(await only(page.id)).toMatchObject({ status: 'PAID', paidXaf: 14_000 });
      expect((await entries(payout.disbursementId)).map(([kind]) => kind)).toEqual(['PAYOUT_QUEUED', 'PAYOUT_SETTLED']);
      expect([await available(page.id), await inFlight(page.id)]).toEqual([0, 0]);
      await checkLedger(page.id);
    });

    it('criterion 3: clicked in two tabs at once: one resume, one call of 4 001 F, one journal line', async () => {
      const { page, payout } = await heldPartPaid('two-tabs');
      const held = holdAt('PAYOUT_RETRIED');
      const first = answer(act('resume', payout.id));
      await held.reached;
      const second = answer(act('resume', payout.id));
      await waiting(1);
      held.release();
      expect([await first, await second]).toEqual([
        [200, null],
        [409, 'PAYOUT_NOT_HELD'],
      ]);
      answers(inserted('pays'));
      await send();
      expect(amounts().slice(3)).toEqual([4_001]);
      expect(await desk('PAYOUT_RETRIED')).toHaveLength(1);
      await checkLedger(page.id);
    });

    it.each([
      ['a suspended shop', async (storeId: string) => { await suspend(storeId); }],
      ['a changed number', async (storeId: string) => { await changeNumber(storeId, msisdn(0)); }],
      ['a blocked number', async (storeId: string) => { await world.prisma.payoutNumber.updateMany({ where: { storeId, status: 'ACTIVE' }, data: { status: 'REFUSED' } }); }],
    ])('criterion 4: %s: 409 and nothing changes; « Annuler » works', async (label, break_) => {
      const { page, payout } = await heldBeforeAnyCall(`c4-${label.split(' ')[1]}`);
      await reinstate(page.id);
      await break_(page.id);
      const before = await written();
      expect(await codeOf(act('resume', payout.id))).toBe('PAYOUT_NOT_PAYABLE');
      expect(await written()).toEqual(before);
      await act('cancel', payout.id).expect(200);
      expect(await only(page.id)).toMatchObject({ status: 'FAILED', reason: 'CANCELLED' });
      expect([await available(page.id), await inFlight(page.id)]).toEqual([14_000, 0]);
      await checkLedger(page.id);
    });

    /** Every call made so far leaves the 24 h window. */
    const aDayPasses = () => world.prisma.providerOperation.updateMany({ where: { kind: 'DISBURSE' }, data: { createdAt: new Date(Date.now() - 2 * DAY) } });

    it('no « Relancer » while the 24 h have no room for what is left, by the page or the API: resumed, it would stop everything', async () => {
      const { page, payout } = await heldBeforeAnyCall();
      await reinstate(page.id);
      const other = await shop('room');
      await released(other.id, 8_000);
      world.money.dailyMaxXaf = 20_000;
      await pass(0, '10:10');
      // Queued, not asked yet: it takes the room, and no time alone frees it.
      expect(await rowOf(payout.id)).toMatchObject({ actions: ['cancel'], notPayable: false, overDailyMax: false, noRoom: true, roomAt: null });
      const before = await written();
      expect(await codeOf(act('resume', payout.id))).toBe('PAYOUT_NO_ROOM');
      expect(await written()).toEqual(before);

      await send();
      const asked = await world.prisma.providerOperation.findFirstOrThrow({ where: { kind: 'DISBURSE', state: 'SUCCEEDED' }, select: { createdAt: true } });
      expect(await rowOf(payout.id)).toMatchObject({ actions: ['cancel'], noRoom: true, roomAt: new Date(asked.createdAt.getTime() + DAY).toISOString() });
      expect(await codeOf(act('resume', payout.id))).toBe('PAYOUT_NO_ROOM');

      await aDayPasses();
      expect(await rowOf(payout.id)).toMatchObject({ actions: ['resume', 'cancel'], noRoom: false, roomAt: null });
      await act('resume', payout.id).expect(200);
      await send();
      expect(await only(page.id)).toMatchObject({ status: 'PAID' });
      expect(await gate()).toMatchObject({ stopped: false });
    });

    it('from when it fits counts the calls made and the transfers waiting together', async () => {
      const { page, payout } = await heldBeforeAnyCall('mixed');
      await reinstate(page.id);
      // 3 000 F then 5 000 F asked, 4 000 F still waiting, 21 000 F in 24 h.
      world.money.dailyMaxXaf = 21_000;
      for (const [label, xaf, minute] of [['mixed-a', 3_000, '10:10'], ['mixed-b', 5_000, '10:20'], ['mixed-c', 4_000, '10:30']] as const) {
        const other = await shop(label);
        await released(other.id, xaf);
        await pass(0, minute);
        if (label !== 'mixed-c') await send();
      }
      expect(amounts()).toEqual([3_000, 5_000]);
      // Made two hours and one hour ago: the job's ticks date the calls a little ahead.
      const ago = (hours: number) => new Date(Date.now() - (hours * DAY) / 24);
      const second = ago(1);
      for (const [amountXaf, createdAt] of [[3_000, ago(2)], [5_000, second]] as const) await world.prisma.providerOperation.updateMany({ where: { kind: 'DISBURSE', amountXaf }, data: { createdAt } });
      // The first call leaving the window is not enough: 4 000 F wait beside the 14 000 F.
      expect(await rowOf(payout.id)).toMatchObject({ actions: ['cancel'], noRoom: true, roomAt: new Date(second.getTime() + DAY).toISOString() });
    });

    it('the room asked is for what is left only, D2: 4 001 F beside the 9 999 F already sent', async () => {
      const { page, payout } = await heldPartPaid();
      world.money.dailyMaxXaf = 13_999;
      expect(await rowOf(payout.id)).toMatchObject({ actions: ['cancel'], noRoom: true });
      expect(await codeOf(act('resume', payout.id))).toBe('PAYOUT_NO_ROOM');
      world.money.dailyMaxXaf = 14_000;
      expect(await rowOf(payout.id)).toMatchObject({ actions: ['resume', 'cancel'], noRoom: false });
      await act('resume', payout.id).expect(200);
      await send();
      expect(await only(page.id)).toMatchObject({ status: 'PAID' });
      expect(await gate()).toMatchObject({ stopped: false });
    });

    it('what is left above the whole daily limit: no « Relancer », by the page or the API, whatever the time', async () => {
      const page = await shop('big');
      await released(page.id);
      await pass();
      world.money.dailyMaxXaf = 10_000;
      await send();
      const payout = await only(page.id);
      expect(payout).toMatchObject({ status: 'HELD', reason: 'ABOVE_DAILY_LIMIT' });
      expect(await rowOf(payout.id)).toMatchObject({ actions: ['cancel'], notPayable: false, overDailyMax: true, noRoom: false, roomAt: null });
      const before = await written();
      expect(await codeOf(act('resume', payout.id))).toBe('PAYOUT_ABOVE_DAILY_LIMIT');
      expect(await written()).toEqual(before);

      world.money.dailyMaxXaf = 14_000;
      expect(await rowOf(payout.id)).toMatchObject({ actions: ['resume', 'cancel'], overDailyMax: false });
      await act('resume', payout.id).expect(200);
    });

    it('is refused on a payout that is not held: queued, paid', async () => {
      const page = await shop('not-held');
      await released(page.id);
      await pass();
      const { id } = await only(page.id);
      expect(await codeOf(act('resume', id))).toBe('PAYOUT_NOT_HELD');
      await send();
      expect(await codeOf(act('resume', id))).toBe('PAYOUT_NOT_HELD');
      expect(await codeOf(act('cancel', id))).toBe('PAYOUT_NOT_CANCELLABLE');
      expect(await desk('PAYOUT_RETRIED')).toEqual([]);
    });
  });

  describe('« Annuler »', () => {
    it('criterion 5, D1: the whole amount goes back, once; the next day’s batch pays it again', async () => {
      const { page, payout } = await heldBeforeAnyCall();
      const row = (await act('cancel', payout.id).expect(200)).body as Row;
      expect(row).toMatchObject({ status: 'FAILED', reason: 'CANCELLED', sentXaf: 0, actions: [] });
      expect(await only(page.id)).toMatchObject({ status: 'FAILED', reason: 'CANCELLED', paidXaf: 0 });
      expect(await entries(payout.disbursementId)).toEqual([
        ['PAYOUT_QUEUED', { SHOP_AVAILABLE: 14_000, PAYOUT_IN_FLIGHT: -14_000 }],
        ['PAYOUT_RETURNED', { PAYOUT_IN_FLIGHT: 14_000, SHOP_AVAILABLE: -14_000 }],
      ]);
      expect([await available(page.id), await inFlight(page.id)]).toEqual([14_000, 0]);
      expect(await desk('PAYOUT_CANCELLED')).toMatchObject([{ actorId: admin.id, reason: REASON, subjectType: 'Store', subjectId: page.id, after: { payoutId: payout.id, amountXaf: 14_000, paidXaf: 0 } }]);
      const before = await written();
      expect(await codeOf(act('cancel', payout.id))).toBe('PAYOUT_NOT_CANCELLABLE');
      expect(await written()).toEqual(before);
      await reinstate(page.id);
      await pass(1);
      expect((await payouts(page.id)).at(-1)).toMatchObject({ amountXaf: 14_000, status: 'QUEUED' });
      await checkLedger(page.id);
    });

    it('criterion 5, D2: 9 999 already paid is settled, 4 001 goes back', async () => {
      const { page, payout } = await heldPartPaid();
      await act('cancel', payout.id).expect(200);
      expect(await only(page.id)).toMatchObject({ status: 'FAILED', reason: 'CANCELLED', paidXaf: 9_999 });
      expect(await entries(payout.disbursementId)).toEqual(
        expect.arrayContaining([
          ['PAYOUT_SETTLED', { PAYOUT_IN_FLIGHT: 9_999, PROVIDER_CASH: -9_999 }],
          ['PAYOUT_RETURNED', { PAYOUT_IN_FLIGHT: 4_001, SHOP_AVAILABLE: -4_001 }],
        ]),
      );
      expect((await entries(payout.disbursementId)).length).toBe(3);
      expect([await available(page.id), await inFlight(page.id)]).toEqual([4_001, 0]);
      expect(await codeOf(act('cancel', payout.id))).toBe('PAYOUT_NOT_CANCELLABLE');
      await checkLedger(page.id);
    });

    it('a queued payout can be cancelled: nothing leaves', async () => {
      const page = await shop('queued');
      await released(page.id);
      await pass();
      await act('cancel', (await only(page.id)).id).expect(200);
      await send();
      expect(world.sent).not.toHaveBeenCalled();
      expect([await available(page.id), await inFlight(page.id)]).toEqual([14_000, 0]);
    });

    it('criterion 6: « Annuler » first: the job passes the row by, then finds it cancelled', async () => {
      const page = await shop('cancel-first');
      await released(page.id);
      await pass();
      const { id } = await only(page.id);
      const held = holdAt('PAYOUT_CANCELLED');
      const cancel = answer(act('cancel', id));
      await held.reached;
      await tick();
      held.release();
      expect(await cancel).toEqual([200, null]);
      await send();
      expect(world.sent).not.toHaveBeenCalled();
      expect(await only(page.id)).toMatchObject({ status: 'FAILED', reason: 'CANCELLED' });
      await checkLedger(page.id);
    });

    it('criterion 6: the job first: « Annuler » waits, then is refused; the money left once', async () => {
      const page = await shop('job-first');
      await released(page.id);
      await pass();
      const { id } = await only(page.id);
      const step = pause();
      const maySend = world.hook.maySend.bind(world.hook);
      vi.spyOn(world.hook, 'maySend').mockImplementationOnce(async (tx, request) => {
        await step.hold();
        return maySend(tx, request);
      });
      const job = tick();
      await step.reached;
      const cancel = answer(act('cancel', id));
      await waiting(1);
      step.release();
      await job;
      expect(await cancel).toEqual([409, 'PAYOUT_NOT_CANCELLABLE']);
      await send();
      expect(world.sent).toHaveBeenCalledTimes(1);
      expect(await only(page.id)).toMatchObject({ status: 'PAID', paidXaf: 14_000 });
      expect(await desk('PAYOUT_CANCELLED')).toEqual([]);
      await checkLedger(page.id);
    });

    it.each([
      ['cancel', 'resume', 'PAYOUT_CANCELLED', 'PAYOUT_NOT_HELD'],
      ['resume', 'cancel', 'PAYOUT_RETRIED', null],
    ] as const)('criterion 6: « %s » holding, « %s » at the same time: they go one after the other', async (first, second, action, refusal) => {
      const { page, payout } = await heldBeforeAnyCall(`both-${first}`);
      await reinstate(page.id);
      const held = holdAt(action);
      const one = answer(act(first, payout.id));
      await held.reached;
      const other = answer(act(second, payout.id));
      await waiting(1);
      held.release();
      expect([await one, await other]).toEqual([
        [200, null],
        [refusal ? 409 : 200, refusal],
      ]);
      // Cancelled either way at the end: once cancelled, nothing resumes it; once resumed and not yet sent, it can still be given up.
      expect(await only(page.id)).toMatchObject({ status: 'FAILED', reason: 'CANCELLED' });
      await send();
      expect(world.sent).not.toHaveBeenCalled();
      expect([await available(page.id), await inFlight(page.id)]).toEqual([14_000, 0]);
      await checkLedger(page.id);
    });
  });

  describe('the disbursement’s door first (ORDER.md)', () => {
    it.each(['resume', 'cancel'] as const)('« %s » holds no lock on the payout while it waits for the disbursement', async (action) => {
      const { payout } = await heldBeforeAnyCall(`door-${action}`);
      await reinstate(payout.storeId);
      const step = pause();
      // As 08-14's job or a late answer: the disbursement first, then its payout.
      const job = world.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Disbursement" WHERE "id" = ${payout.disbursementId}::uuid FOR UPDATE`;
        await step.hold();
        await tx.$queryRaw`SELECT "id" FROM "Payout" WHERE "id" = ${payout.id}::uuid FOR UPDATE NOWAIT`;
      });
      await step.reached;
      const owner = answer(act(action, payout.id));
      await waiting(1);
      step.release();
      await job;
      expect(await owner).toEqual([200, null]);
    });
  });

  it('criterion 7: an unknown payout: the three actions answer 409 and the row offers none', async () => {
    const page = await shop('unknown', { digit: 9 });
    await released(page.id);
    await pass();
    await send();
    const payout = await only(page.id);
    expect(payout.status).toBe('UNKNOWN');
    expect(await rowOf(payout.id)).toMatchObject({ status: 'UNKNOWN', actions: [], parts: [{ amountXaf: 14_000, state: 'UNKNOWN' }] });
    const before = await written();
    expect(await codeOf(act('resume', payout.id))).toBe('PAYOUT_NOT_HELD');
    expect(await codeOf(act('cancel', payout.id))).toBe('PAYOUT_NOT_CANCELLABLE');
    expect(await codeOf(act('clear-number', payout.id))).toBe('PAYOUT_NUMBER_NOT_REFUSED');
    expect(await written()).toEqual(before);
  });

  describe('« Le numéro est bon »', () => {
    async function refusedNumber(label: string) {
      const page = await shop(label, { digit: 8 });
      await released(page.id);
      await pass();
      await send();
      const payout = await only(page.id);
      expect(payout).toMatchObject({ status: 'FAILED', reason: 'BAD_NUMBER' });
      return { page, payout };
    }

    it('criterion 8: the next batch pays the same number in a new payout; once only; refused again, it blocks again', async () => {
      const { page, payout } = await refusedNumber('c8');
      expect(await rowOf(payout.id)).toMatchObject({ actions: ['clearNumber'] });
      const row = (await act('clear-number', payout.id).expect(200)).body as Row;
      expect(row).toMatchObject({ status: 'FAILED', reason: 'BAD_NUMBER', actions: [] });
      const cleared = await only(page.id);
      expect(cleared.numberClearedAt).not.toBeNull();
      // It sends nothing by itself.
      expect(world.sent).toHaveBeenCalledTimes(1);
      expect(await desk('PAYOUT_NUMBER_CLEARED')).toMatchObject([{ actorId: admin.id, reason: REASON, subjectId: page.id, after: { payoutId: payout.id } }]);
      const before = await written();
      expect(await codeOf(act('clear-number', payout.id))).toBe('PAYOUT_NUMBER_NOT_REFUSED');
      expect(await written()).toEqual(before);
      await pass(1);
      await send();
      const [, again] = await payouts(page.id);
      expect(again).toMatchObject({ status: 'FAILED', reason: 'BAD_NUMBER', payoutNumberId: payout.payoutNumberId });
      await pass(2);
      expect(await payouts(page.id)).toHaveLength(2);
      // The older one is not the latest any more.
      expect(await codeOf(act('clear-number', payout.id))).toBe('PAYOUT_NUMBER_NOT_REFUSED');
      expect((await list()).items.filter((item) => [payout.id, again!.id].includes(item.id)).map((item) => item.id)).toEqual([again!.id]);
      await act('clear-number', again!.id).expect(200);
      answers(inserted('pays'));
      await pass(3);
      await send();
      expect((await payouts(page.id)).at(-1)).toMatchObject({ status: 'PAID', amountXaf: 14_000 });
      await checkLedger(page.id);
    });

    it('twice at the same moment: one line, the second refused', async () => {
      const { payout } = await refusedNumber('twice');
      const held = holdAt('PAYOUT_NUMBER_CLEARED');
      const first = answer(act('clear-number', payout.id));
      await held.reached;
      const second = answer(act('clear-number', payout.id));
      await waiting(1);
      held.release();
      expect([await first, await second]).toEqual([
        [200, null],
        [409, 'PAYOUT_NUMBER_NOT_REFUSED'],
      ]);
      expect(await desk('PAYOUT_NUMBER_CLEARED')).toHaveLength(1);
    });
  });

  describe('the list', () => {
    it('what needs a decision: held, unknown and a refused number still blocking; all of them otherwise, no whole number', async () => {
      const { page: heldShop, payout: held } = await heldBeforeAnyCall('list-held');
      const paidShop = await shop('list-paid');
      const refusedShop = await shop('list-refused', { digit: 8 });
      const replacedShop = await shop('list-replaced', { digit: 8 });
      for (const page of [paidShop, refusedShop, replacedShop]) await released(page.id);
      // A day later: these are newer than the held one.
      await pass(1);
      await send();
      await changeNumber(replacedShop.id, msisdn(0));
      const [paid, refused, replaced] = [await only(paidShop.id), await only(refusedShop.id), await only(replacedShop.id)];

      const attention = await list();
      expect(attention.items.map((item) => item.id).sort()).toEqual([held.id, refused.id].sort());
      expect(attention.attentionCount).toBe(2);
      expect((await list({ state: 'attention' })).items).toEqual(attention.items);
      const all = await list({ state: 'all' });
      expect(all.items.map((item) => item.id).sort()).toEqual([held.id, paid.id, refused.id, replaced.id].sort());
      expect(all.items.map((item) => item.id)[3]).toBe(held.id);
      expect(all.attentionCount).toBe(2);
      expect(all.items.find((item) => item.id === replaced.id)!.actions).toEqual([]);
      expect(all.items.find((item) => item.id === held.id)).toEqual({
        id: held.id,
        shopName: 'Page 237 list-held',
        day: world.today,
        amountXaf: 14_000,
        sentXaf: 0,
        numberMasked: `+237 6•• •• •• ${heldShop.msisdn.slice(-2)}`,
        status: 'HELD',
        reason: 'ORIGIN_REFUSED',
        actions: ['cancel'],
        notPayable: true,
        overDailyMax: false,
        noRoom: false,
        roomAt: null,
        waiting: false,
        parts: [],
      });
      expect(all.items.find((item) => item.id === paid.id)).toMatchObject({ status: 'PAID', sentXaf: 14_000, actions: [], parts: [{ amountXaf: 14_000, state: 'SUCCEEDED' }] });
      const said = JSON.stringify([attention, all, await moneyOut()]);
      for (const page of [heldShop, paidShop, refusedShop, replacedShop]) expect(said).not.toContain(page.msisdn.slice(1));
    });

    it('20 a page, newest first, each once; a cursor it did not write, or another state: 400', async () => {
      const page = await shop('pages');
      const number = await world.prisma.payoutNumber.findFirstOrThrow({ where: { storeId: page.id } });
      const at = new Date();
      const ids: string[] = [];
      for (let i = 0; i < 23; i++) {
        const id = randomUUID();
        const disbursement = await world.prisma.disbursement.create({
          data: { kind: 'SHOP', originId: id, operator: 'MTN', msisdn: page.msisdn, amountXaf: 1_000, status: 'FAILED', reason: 'CANCELLED', nextStepAt: at, triesFrom: at, settledAt: at },
        });
        // Two of them at the same instant: the cursor's tie.
        const createdAt = new Date(at.getTime() - Math.max(1, i) * 60_000);
        await world.prisma.payout.create({
          data: { id, storeId: page.id, day: new Date(at.getTime() - i * DAY), amountXaf: 1_000, payoutNumberId: number.id, disbursementId: disbursement.id, status: 'FAILED', reason: 'CANCELLED', createdAt, endedAt: createdAt },
        });
        ids.push(id);
      }
      const first = await list({ state: 'all' });
      expect(first.items).toHaveLength(20);
      expect(first.nextCursor).not.toBeNull();
      const second = await list({ state: 'all', cursor: first.nextCursor! });
      expect(second.items).toHaveLength(3);
      expect(second.nextCursor).toBeNull();
      const seen = [...first.items, ...second.items].map((item) => item.id);
      expect(new Set(seen)).toEqual(new Set(ids));
      expect(seen.slice(2)).toEqual(ids.slice(2));
      await http().get('/v1/admin/payouts').query({ cursor: 'nope' }).set('Cookie', admin.cookie).expect(400);
      await http().get('/v1/admin/payouts').query({ state: 'paid' }).set('Cookie', admin.cookie).expect(400);
    });
  });

  describe('who may (criterion 9) and what is asked (criterion 10)', () => {
    const routes = (payoutId: string, cookie: string) => [
      http().get('/v1/admin/money-out').set('Cookie', cookie),
      restart(randomUUID(), {}, cookie),
      http().get('/v1/admin/payouts').set('Cookie', cookie),
      act('resume', payoutId, { reason: REASON }, cookie),
      act('cancel', payoutId, { reason: REASON }, cookie),
      act('clear-number', payoutId, { reason: REASON }, cookie),
    ];

    it('a shop, a reader and signed out get 404, an admin without the second factor 403; nothing is written', async () => {
      const { page, payout } = await heldBeforeAnyCall('who');
      await reinstate(page.id);
      await world.app.get(DisbursementBook).stopGate('BALANCE', (time) => time);
      const reader = await world.cart.reader('lectrice');
      const unproven = await world.cart.reader('unproven');
      await world.prisma.user.update({ where: { id: unproven.id }, data: { role: 'ADMIN', emailVerifiedAt: new Date() } });
      const before = await written();
      for (const cookie of [page.owner.cookie, reader.cookie, '']) for (const route of routes(payout.id, cookie)) await route.expect(404);
      for (const route of routes(payout.id, unproven.cookie)) expect((await route.expect(403)).body.error.code).toBe('SECOND_FACTOR_REQUIRED');
      expect(await written()).toEqual(before);
    });

    it('an admin who owns the shop cannot act on its payouts: 409 OWN_SHOP; the gate is not concerned', async () => {
      const { page, payout } = await heldBeforeAnyCall('own');
      await reinstate(page.id);
      await world.prisma.store.update({ where: { id: page.id }, data: { ownerId: admin.id, reviewedById: admin.id } });
      const before = await written();
      for (const action of ['resume', 'cancel', 'clear-number'] as const) expect(await codeOf(act(action, payout.id))).toBe('OWN_SHOP');
      expect(await written()).toEqual(before);
      await world.app.get(DisbursementBook).stopGate('BALANCE', (time) => time);
      await restart((await moneyOut()).stopId).expect(200);
    });

    it('no reason, 9 or 301 characters, an amount or a number: 400 and nothing changes', async () => {
      const { page, payout } = await heldBeforeAnyCall('reason');
      await reinstate(page.id);
      await world.app.get(DisbursementBook).stopGate('BALANCE', (time) => time);
      const { stopId } = await moneyOut();
      const before = await written();
      for (const body of [{}, { reason: '123456789' }, { reason: 'a'.repeat(301) }, { reason: `${REASON}\u200b` }, { reason: REASON, amountXaf: 1_000 }, { reason: REASON, msisdn: '671731400' }]) {
        for (const action of ['resume', 'cancel', 'clear-number'] as const) await act(action, payout.id, body).expect(400);
        await http().post('/v1/admin/money-out/restart').set('Cookie', admin.cookie).send({ ...body, stopId }).expect(400);
      }
      // The stop shown must be named.
      await http().post('/v1/admin/money-out/restart').set('Cookie', admin.cookie).send({ reason: REASON }).expect(400);
      expect(await written()).toEqual(before);
      await act('resume', payout.id, { reason: '  Dix lettres  ' }).expect(200);
      await restart(stopId, { reason: 'a'.repeat(300) }).expect(200);
    });

    it('a payout that does not exist: 404 PAYOUT_NOT_FOUND; an id that is not one: 400', async () => {
      for (const action of ['resume', 'cancel', 'clear-number'] as const) {
        expect(await codeOf(act(action, randomUUID()), 404)).toBe('PAYOUT_NOT_FOUND');
        await act(action, 'nope').expect(400);
      }
    });
  });

  describe('criterion 12: a crash before the commit leaves nothing', () => {
    /** Every line of one of `actions` is written, then the transaction fails before its commit. */
    function crashAt(...actions: string[]) {
      const audit = world.app.get(AuditService);
      const record = audit.record.bind(audit);
      vi.spyOn(audit, 'record').mockImplementation(async (tx, entry) => {
        const line = await record(tx, entry);
        if (actions.includes(entry.action)) throw new Error('crash before the commit');
        return line;
      });
    }

    it.each([
      ['resume', 'PAYOUT_RETRIED'],
      ['cancel', 'PAYOUT_CANCELLED'],
    ] as const)('« %s »', async (action, code) => {
      const { page, payout } = await heldPartPaid(`crash-${action}`);
      const before = await written();
      crashAt(code);
      await act(action, payout.id).expect(500);
      expect(await written()).toEqual(before);
      await checkLedger(page.id);
    });

    it('« Le numéro est bon » and the restart', async () => {
      const page = await shop('crash-clear', { digit: 8 });
      await released(page.id);
      await pass();
      await send();
      await world.app.get(DisbursementBook).stopGate('BALANCE', (time) => time);
      const { id } = await only(page.id);
      const { stopId } = await moneyOut();
      const before = await written();
      crashAt('PAYOUT_NUMBER_CLEARED', 'MONEY_OUT_RESTARTED');
      await act('clear-number', id).expect(500);
      await restart(stopId).expect(500);
      expect(await written()).toEqual(before);
    });
  });
});
