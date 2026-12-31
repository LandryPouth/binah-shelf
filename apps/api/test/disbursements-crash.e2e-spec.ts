import { randomUUID } from 'node:crypto';
import { vi } from 'vitest';
import { DisbursementBook, ProviderUnreachable, type Turn } from '../src/payments/public/index.js';
import { DAY, disbursementWorld, HOUR, inserted, MINUTE } from './fixtures/disbursement-world.js';

/**
 * Crashes and races of the money going out (story 08-14, criteria 12 and 13): one test per row of
 * the plan's table, the state each leaves, and the next runs. Every test ends with the number of
 * calls to `disburse` and a paid sum never above the amount: no point leads to a second call.
 */
describe('the money going out, crashed or raced (story 08-14)', () => {
  const world = disbursementWorld();
  const { number, queue, tick, drive, row, operations, paid, gate, reports, hooks, clock } = world;
  const answers = world.answers;
  let book: DisbursementBook;

  beforeAll(async () => {
    await world.start();
    book = world.app.get(DisbursementBook);
  });
  beforeEach(() => world.reset());
  afterAll(async () => {
    await world.clear();
    await world.app.close();
  });

  /** The next `times` writes of a call's answer fail, and no other transaction (the app's crons run beside). */
  function answerWritesFail(times: number) {
    const down = vi.spyOn(book as unknown as { answerIn: () => Promise<never> }, 'answerIn');
    for (let tries = 0; tries < times; tries++) down.mockRejectedValueOnce(new Error('the database is down'));
  }

  /** A queued row, then the run stopped right after its operation committed `SENDING`: the call is the caller's. */
  async function taken(digit = 0) {
    const { id } = await queue(number(digit));
    const turn: Turn = await book.takeNext(clock, 1_000_000);
    if (turn.kind !== 'send') throw new Error(`not sent: ${turn.kind}`);
    return { id, ...turn.taken };
  }
  const call = ({ msisdn, amountXaf, operationId }: { msisdn: string; amountXaf: number; operationId: string }) => world.provider.disburse({ msisdn, amountXaf, partnerRef: operationId });
  /** Exactly this many calls, and never more paid than asked. */
  async function ends(id: string, calls: number) {
    expect(world.sent).toHaveBeenCalledTimes(calls);
    expect(await paid(id)).toBeLessThanOrEqual((await row(id)).amountXaf);
  }
  async function twice() {
    await tick();
    await tick(MINUTE);
  }

  describe('criterion 12', () => {
    it('before T1’s commit: nothing written, sent as if new', async () => {
      const { id } = await queue(number(0));
      hooks.maySendThrows = true;
      await tick();
      expect((await row(id)).status).toBe('QUEUED');
      expect(await operations(id)).toEqual([]);
      hooks.maySendThrows = false;
      await tick(6 * MINUTE);
      expect(await drive(id)).toBe('SUCCEEDED');
      await ends(id, 1);
    });

    it.each([
      ['after T1, before the call', false, 0],
      ['during the call, or after MMGate took it, or after its answer and before T2', true, 1],
    ])('%s: left SENDING, unknown after 2 min, everything stopped, never sent again', async (_name, called, calls) => {
      const sending = await taken();
      if (called) await call(sending);
      await tick(MINUTE);
      expect(await operations(sending.id)).toMatchObject([{ state: 'SENDING' }]);
      await tick(MINUTE + 1_000);
      expect(await operations(sending.id)).toMatchObject([{ state: 'UNKNOWN' }]);
      expect((await row(sending.id)).status).toBe('UNKNOWN');
      expect(await gate()).toMatchObject({ stopCode: 'UNKNOWN_ANSWER' });
      expect(reports('DISBURSEMENT_UNKNOWN')).toHaveLength(1);
      await world.doors.restart(randomUUID(), 'checked');
      await tick(DAY);
      await tick(DAY);
      await ends(sending.id, calls);
    });

    it('a T2 that cannot be written: the IDOPER is left to the owner, then unknown; never a second call', async () => {
      const { id } = await queue(number(0));
      const send = world.sent.getMockImplementation()!;
      world.sent.mockImplementation(async (request) => {
        const answer = await send(request);
        answerWritesFail(4);
        return answer;
      });
      await tick();
      const lost = reports('PAYMENT_ANSWER_LOST');
      expect(lost).toHaveLength(1);
      expect(lost[0]?.[1]).toMatchObject({ providerRef: expect.stringMatching(/^IDOPER-SIM-pays-/) });
      expect(await operations(id)).toMatchObject([{ state: 'SENDING', idoper: null }]);
      await tick(3 * MINUTE);
      expect(await operations(id)).toMatchObject([{ state: 'UNKNOWN' }]);
      await ends(id, 1);
    });

    it('an answer that cannot be written stops the sends: nothing leaves beside an operation left SENDING', async () => {
      const [{ id }, other] = [await queue(number(0)), await queue(number(0))];
      const send = world.sent.getMockImplementation()!;
      world.sent.mockImplementationOnce(async () => {
        answerWritesFail(4);
        throw new ProviderUnreachable('timeout');
      });
      world.sent.mockImplementation(send);
      await tick();
      expect(await operations(id)).toMatchObject([{ state: 'SENDING' }]);
      expect(await operations(other.id)).toEqual([]);
      await tick(15_000);
      expect(await operations(other.id)).toEqual([]);
      await tick(3 * MINUTE);
      expect(await operations(id)).toMatchObject([{ state: 'UNKNOWN' }]);
      expect(await gate()).toMatchObject({ stopCode: 'UNKNOWN_ANSWER' });
      expect(await operations(other.id)).toEqual([]);
      await ends(id, 1);
    });

    it('a T2 that fails once is written at the next try, once', async () => {
      const { id } = await queue(number(0));
      const send = world.sent.getMockImplementation()!;
      world.sent.mockImplementation(async (request) => {
        const answer = await send(request);
        answerWritesFail(1);
        return answer;
      });
      expect(await drive(id)).toBe('SUCCEEDED');
      expect(reports('PAYMENT_ANSWER_LOST')).toHaveLength(0);
      await ends(id, 1);
    });

    it('after T2, accepted: followed by its IDOPER to its end', async () => {
      const sending = await taken();
      await book.writeAnswer(sending.operationId, sending.id, await call(sending), clock);
      expect(await operations(sending.id)).toMatchObject([{ state: 'ACCEPTED' }]);
      expect(await drive(sending.id)).toBe('SUCCEEDED');
      expect(hooks.told).toHaveLength(1);
      await ends(sending.id, 1);
    });

    it.each([
      ['311', { ETAT: 311, capaciteMaxUneOperation: 5000 }, 'QUEUED'],
      ['600 we cannot explain', { ETAT: 600 }, 'UNKNOWN'],
      ['305', { ETAT: 305 }, 'QUEUED'],
      ['500', { ETAT: 500 }, 'UNKNOWN'],
    ])('after T2, %s, before T3: the gate is already right; the next run ends it', async (_name, body, status) => {
      answers(body);
      const sending = await taken();
      await book.writeAnswer(sending.operationId, sending.id, await call(sending), clock);
      expect((await row(sending.id)).status).toBe('IN_PROGRESS');
      const stopped = body.ETAT !== 311;
      expect((await gate()).stopped).toBe(stopped);
      world.money.enabled = false;
      await tick();
      expect((await row(sending.id)).status).toBe(status);
      expect(reports(`MONEY_OUT_STOPPED_${(await gate()).stopCode}`)).toHaveLength(stopped ? 1 : 0);
      await ends(sending.id, 1);
    });

    it('during a status read: the claim holds it for a while, then it is read again', async () => {
      const { id } = await queue(number(0));
      await tick();
      await tick(6_000);
      await tick(6_000);
      expect((await row(id)).status).toBe('SUCCEEDED');

      const second = await queue(number(0));
      await tick();
      // Claimed, then the process died: nothing was written.
      expect(await book.claimRead(clock(new Date(Date.now() + 6_000)))).not.toBeNull();
      const reads = vi.spyOn(world.provider, 'status');
      await tick(30_000);
      expect(reads).not.toHaveBeenCalled();
      await tick(MINUTE);
      expect(reads).toHaveBeenCalled();
      expect(await drive(second.id)).toBe('SUCCEEDED');
      expect(world.sent).toHaveBeenCalledTimes(2);
    });

    it('after T2’, before T3: the operation is final; the next run tells the hook once', async () => {
      const { id } = await queue(number(0));
      await tick();
      const [operation] = await operations(id);
      await book.writeStatus(operation!.id, id, { kind: 'succeeded' }, clock);
      expect((await row(id)).status).toBe('IN_PROGRESS');
      expect(hooks.told).toHaveLength(0);
      await twice();
      expect((await row(id)).status).toBe('SUCCEEDED');
      expect(hooks.told).toHaveLength(1);
      await ends(id, 1);
    });

    it('during T3, a settled that throws: nothing of it, done again 5 min later', async () => {
      const { id } = await queue(number(0));
      await tick();
      await tick(6_000);
      hooks.settledThrows = true;
      await tick(6_000);
      expect((await row(id)).status).toBe('IN_PROGRESS');
      expect(await world.prisma.auditEntry.count({ where: { subjectType: 'DisbursementE2E' } })).toBe(0);
      hooks.settledThrows = false;
      await tick(5 * MINUTE + 1_000);
      expect((await row(id)).status).toBe('SUCCEEDED');
      expect(await world.prisma.auditEntry.count({ where: { subjectType: 'DisbursementE2E' } })).toBe(1);
      await ends(id, 1);
    });

    it('after T3: the row is final, nothing moves', async () => {
      const { id } = await queue(number(0));
      expect(await drive(id)).toBe('SUCCEEDED');
      const before = [await row(id), await operations(id)];
      await tick(HOUR);
      await tick(DAY);
      expect([await row(id), await operations(id)]).toEqual(before);
      expect(hooks.told).toHaveLength(1);
      await ends(id, 1);
    });

    it('a call later than 10 s after its commit is not made, and leaves at the next turn', async () => {
      const { id } = await queue(number(0));
      const real = book.takeNext.bind(book);
      vi.spyOn(book, 'takeNext').mockImplementationOnce(async (...args) => {
        const turn = await real(...args);
        if (turn.kind === 'send') turn.taken.committedAt -= 10_001;
        return turn;
      });
      await tick();
      const [first, second] = await operations(id);
      expect(first).toMatchObject({ state: 'CANCELLED', raw: { kind: 'not_called' } });
      expect(second).toMatchObject({ state: 'ACCEPTED' });
      expect((await gate()).stopped).toBe(false);
      await ends(id, 1);
    });

    it('a late answer to an operation given up as unknown is written, and followed by its IDOPER', async () => {
      const sending = await taken();
      const answer = await call(sending);
      await tick(3 * MINUTE);
      expect((await row(sending.id)).status).toBe('UNKNOWN');
      await book.writeAnswer(sending.operationId, sending.id, answer, clock);
      expect(await operations(sending.id)).toMatchObject([{ state: 'ACCEPTED' }]);
      expect(await drive(sending.id)).toBe('SUCCEEDED');
      expect((await gate()).stopped).toBe(true);
      await ends(sending.id, 1);
    });

    it('a late « nothing sent » to an unknown one: held, never sent again without a hand', async () => {
      answers({ ETAT: 311, capaciteMaxUneOperation: 5000 });
      const sending = await taken();
      const answer = await call(sending);
      await tick(3 * MINUTE);
      await book.writeAnswer(sending.operationId, sending.id, answer, clock);
      await world.doors.restart(randomUUID(), 'checked');
      await tick(HOUR);
      expect(await row(sending.id)).toMatchObject({ status: 'HELD', reason: 'NOT_SENT' });
      await tick(DAY);
      await ends(sending.id, 1);
    });

    it('a late answer for an operation already final is reported, and writes nothing', async () => {
      const sending = await taken();
      await book.writeAnswer(sending.operationId, sending.id, await call(sending), clock);
      expect(await drive(sending.id)).toBe('SUCCEEDED');
      const before = await operations(sending.id);
      await book.writeAnswer(sending.operationId, sending.id, { kind: 'accepted', idoper: 'SIM-pays-another' }, clock);
      expect(await operations(sending.id)).toEqual(before);
      expect(reports('PAYMENT_ANSWER_LOST')).toHaveLength(1);
      await ends(sending.id, 1);
    });
  });

  describe('criterion 13: races', () => {
    /** A promise the test releases when it chooses. */
    function held() {
      let release = () => {};
      const waiting = new Promise<void>((resolve) => (release = resolve));
      return { waiting, release };
    }
    const soon = () => new Promise((resolve) => setTimeout(resolve, 300));

    it('two instances whose cron locks both pass: each operation is called once', async () => {
      const ids = [(await queue(number(0))).id, (await queue(number(0))).id, (await queue(number(0))).id];
      await Promise.all([world.job.tick(clock), world.job.tick(clock)]);
      expect(world.sent).toHaveBeenCalledTimes(3);
      expect(new Set(world.sent.mock.calls.map(([request]) => request.partnerRef)).size).toBe(3);
      for (const id of ids) expect(await operations(id)).toHaveLength(1);
    });

    it('two T1 at once on one row, the first held open: one operation', async () => {
      const { id } = await queue(number(0));
      const door = held();
      hooks.during = () => door.waiting;
      const first = book.takeNext(clock, 1_000_000);
      await soon();
      const second = book.takeNext(clock, 1_000_000);
      await soon();
      door.release();
      expect([(await first).kind, (await second).kind]).toEqual(['send', 'done']);
      expect(await operations(id)).toHaveLength(1);
    });

    it('the 24 h limit holds when runs cross: the second waits for the gate, and sends nothing', async () => {
      const ids = [(await queue(number(0), 300_000)).id, (await queue(number(0), 300_000)).id];
      const door = held();
      hooks.during = () => door.waiting;
      const first = book.takeNext(clock, 500_000);
      await soon();
      const second = book.takeNext(clock, 500_000);
      await soon();
      door.release();
      expect([(await first).kind, (await second).kind]).toEqual(['send', 'done']);
      expect(await operations(ids[1]!)).toEqual([]);
    });

    it('four runs at once, six of 300 000 F: never above 1 000 000 F', async () => {
      for (let asked = 0; asked < 6; asked++) await queue(number(0), 300_000);
      await Promise.all([1, 2, 3, 4].map(() => world.job.tick(clock)));
      await tick();
      expect(world.amounts()).toEqual([300_000, 300_000, 300_000]);
      expect(await gate()).toMatchObject({ stopCode: 'DAILY_LIMIT' });
    });

    it('cancel during T1: it waits, then is refused', async () => {
      const { id } = await queue(number(0));
      const door = held();
      hooks.during = () => door.waiting;
      const sending = book.takeNext(clock, 1_000_000);
      await soon();
      const cancel = world.prisma.$transaction((tx) => world.doors.cancel(tx, id)).then(() => 'cancelled', (error: { code?: string }) => error.code);
      await soon();
      door.release();
      expect((await sending).kind).toBe('send');
      expect(await cancel).toBe('NOT_CANCELLABLE');
      expect((await row(id)).status).toBe('IN_PROGRESS');
    });

    it('the job during a cancel: the row is passed over, then nothing leaves', async () => {
      const { id } = await queue(number(0));
      const door = held();
      const cancel = world.prisma.$transaction(async (tx) => {
        await world.doors.cancel(tx, id);
        await door.waiting;
      });
      await soon();
      expect((await book.takeNext(clock, 1_000_000)).kind).toBe('done');
      door.release();
      await cancel;
      await tick();
      expect((await row(id)).status).toBe('FAILED');
      expect(await operations(id)).toEqual([]);
      await ends(id, 0);
    });

    it('resume during a cancel: it waits, then is refused', async () => {
      hooks.allow = () => false;
      const { id } = await queue(number(0));
      await tick();
      const door = held();
      const cancel = world.prisma.$transaction(async (tx) => {
        await world.doors.cancel(tx, id);
        await door.waiting;
      });
      await soon();
      const resume = world.prisma.$transaction((tx) => world.doors.resume(tx, id)).then(() => 'resumed', (error: { code?: string }) => error.code);
      await soon();
      door.release();
      await cancel;
      expect(await resume).toBe('NOT_HELD');
      expect((await row(id)).status).toBe('FAILED');
    });

    it('two status writes of one operation, then two ends: written once, told once', async () => {
      const { id } = await queue(number(0));
      await tick();
      const [operation] = await operations(id);
      const door = held();
      const lock = world.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Disbursement" WHERE "id" = ${id}::uuid FOR UPDATE`;
        await door.waiting;
      });
      await soon();
      const writes = Promise.all([1, 2].map(() => book.writeStatus(operation!.id, id, { kind: 'succeeded' }, clock)));
      await soon();
      door.release();
      await Promise.all([lock, writes]);
      expect(await operations(id)).toMatchObject([{ state: 'SUCCEEDED', attempts: 1 }]);
      await Promise.all([book.end(id, clock), book.end(id, clock)]);
      expect(hooks.told).toHaveLength(1);
      expect((await row(id)).status).toBe('SUCCEEDED');
      await ends(id, 1);
    });

    it('a late answer against the stale sweep: whichever comes first, one call, and the answer is kept', async () => {
      const sending = await taken();
      const answer = await call(sending);
      const later = (time: Date) => new Date(time.getTime() + 3 * MINUTE);
      const door = held();
      const lock = world.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "MoneyOutGate" FOR UPDATE`;
        await door.waiting;
      });
      await soon();
      const both = Promise.all([book.giveUpStaleSending(later), book.writeAnswer(sending.operationId, sending.id, answer, later)]);
      await soon();
      door.release();
      await Promise.all([lock, both]);
      expect(await operations(sending.id)).toMatchObject([{ state: 'ACCEPTED' }]);
      await tick(3 * MINUTE);
      expect(await drive(sending.id)).toBe('SUCCEEDED');
      await ends(sending.id, 1);
    });

    it('a stop of the API waits for the call under way and sends no other', async () => {
      const [{ id }, next] = [await queue(number(0)), await queue(number(0))];
      const door = held();
      const send = world.sent.getMockImplementation()!;
      world.sent.mockImplementation(async (request) => {
        await door.waiting;
        return send(request);
      });
      const running = tick();
      await soon();
      let stopped = false;
      const stop = world.job.onModuleDestroy().then(() => (stopped = true));
      await soon();
      expect(stopped).toBe(false);
      door.release();
      await Promise.all([running, stop]);
      // The app of this file goes on: let its job send again.
      Reflect.set(world.job, 'stopping', false);
      expect(await operations(id)).toMatchObject([{ state: 'ACCEPTED' }]);
      expect(await operations(next.id)).toEqual([]);
      await ends(id, 1);
    });

    it('two retries of one failed row at once: one row', async () => {
      const [msisdn, originId] = [number(0), randomUUID()];
      const { id } = await queue(msisdn, 14_000, { originId });
      answers(inserted('refused'));
      expect(await drive(id)).toBe('FAILED');
      const both = await Promise.all([1, 2].map(() => queue(msisdn, 14_000, { originId, retryOf: id }).then(({ outcome }) => outcome, (error: { code?: string }) => error.code)));
      expect(both).toEqual(expect.arrayContaining(['ALREADY_RETRIED', 'queued']));
      expect(await world.prisma.disbursement.count({ where: { retryOfId: id } })).toBe(1);
    });
  });
});
