import { Logger } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { randomUUID } from 'node:crypto';
import { inspect } from 'node:util';
import { vi } from 'vitest';
import { SYSTEM_ACTOR_ID } from '../src/audit/public/index.js';
import { CRON_LOCK, withCronLock } from '../src/common/cron-lock.js';
import { DisbursementBook, DISBURSEMENT_JOB, MmgateProvider, ProviderUnreachable } from '../src/payments/public/index.js';
import { DAY, disbursementWorld, HOUR, inserted, MINUTE } from './fixtures/disbursement-world.js';

/**
 * The money going out (story 08-14), from asking to its end, through the job and the simulated
 * provider: asked once, written before each call, never sent again when nobody knows, never more than
 * the total, stopped for everyone when something is wrong. Crashes and races:
 * `disbursements-crash.e2e-spec.ts`; collections beside it: `disbursements-collections.e2e-spec.ts`.
 */
describe('the money going out (story 08-14)', () => {
  const world = disbursementWorld();
  const { number, queue, tick, drive, row, operations, paid, gate, reports, journal, amounts, hooks } = world;
  const answers = world.answers;
  const gateOpen = { stopped: false, stopCode: null };

  beforeAll(() => world.start());
  beforeEach(() => world.reset());
  afterAll(async () => {
    await world.clear();
    await world.app.close();
  });

  const refusal = (request: Promise<unknown>, code: string) => expect(request).rejects.toMatchObject({ name: 'DisbursementRefused', code });

  it('the job is every 15 s under lock 18, skipped while another instance holds it, and off in a test app', async () => {
    const scheduled = world.app.get(SchedulerRegistry).getCronJob(DISBURSEMENT_JOB);
    expect(scheduled.isActive).toBe(false);
    expect(scheduled.cronTime.source).toBe('*/15 * * * * *');
    expect(CRON_LOCK.DISBURSEMENTS).toBe(18);

    const { id } = await queue(number(0));
    await withCronLock(world.prisma, CRON_LOCK.DISBURSEMENTS, async () => expect(await world.job.run()).toEqual({ status: 'skipped' }), { minHoldMs: 0 });
    expect(world.sent).not.toHaveBeenCalled();
    expect(await world.job.run()).toEqual({ status: 'ran', result: undefined });
    expect(world.sent).toHaveBeenCalledTimes(1);
    expect((await row(id)).status).toBe('IN_PROGRESS');
  }, 30_000);

  it('criterion 1: one operation, written SENDING before the only call, paid, told once', async () => {
    const { id } = await queue(number(0));
    const atCall: unknown[] = [];
    const call = world.sent.getMockImplementation()!;
    world.sent.mockImplementation(async (request) => {
      atCall.push(await world.prisma.providerOperation.findUnique({ where: { id: request.partnerRef }, select: { state: true, amountXaf: true, kind: true, disbursementId: true } }));
      return call(request);
    });

    expect(await drive(id)).toBe('SUCCEEDED');
    expect(atCall).toEqual([{ state: 'SENDING', amountXaf: 14_000, kind: 'DISBURSE', disbursementId: id }]);
    expect(await operations(id)).toHaveLength(1);
    expect(hooks.told).toMatchObject([{ id, outcome: 'paid', amountXaf: 14_000, paidXaf: 14_000, unpaidXaf: 0 }]);
    expect((await row(id)).settledAt).not.toBeNull();
    await tick(HOUR);
    expect(world.sent).toHaveBeenCalledTimes(1);
    expect(hooks.told).toHaveLength(1);
  });

  it('criterion 2: asked once for one origin, one after the other or at once; another number or amount throws; rolled back, no row', async () => {
    const [msisdn, originId] = [number(0), randomUUID()];
    const first = await queue(msisdn, 14_000, { originId });
    expect(first.outcome).toBe('queued');
    expect(await queue(msisdn, 14_000, { originId })).toEqual({ id: first.id, outcome: 'already' });
    const before = await row(first.id);
    await refusal(queue(msisdn, 14_001, { originId }), 'ORIGIN_ALREADY_QUEUED');
    await refusal(queue(number(0), 14_000, { originId }), 'ORIGIN_ALREADY_QUEUED');
    expect(await row(first.id)).toEqual(before);

    const other = randomUUID();
    const both = await Promise.all([queue(msisdn, 14_000, { originId: other }), queue(msisdn, 14_000, { originId: other })]);
    expect(both.map(({ outcome }) => outcome).sort()).toEqual(['already', 'queued']);
    expect(both[0].id).toBe(both[1].id);
    expect(await world.prisma.disbursement.count({ where: { originId: other } })).toBe(1);

    const undone = randomUUID();
    await expect(
      world.prisma.$transaction(async (tx) => {
        await world.doors.queue(tx, { kind: 'SHOP', originId: undone, operator: 'MTN', msisdn, amountXaf: 14_000 });
        throw new Error('the caller rolls back');
      }),
    ).rejects.toThrow('the caller rolls back');
    expect(await world.prisma.disbursement.count({ where: { originId: undone } })).toBe(0);
    // Asking calls nobody.
    expect(world.sent).not.toHaveBeenCalled();
  });

  it('criterion 3: a wrong amount, number, operator or kind throws and writes nothing', async () => {
    for (const amount of [0, -1, 1.5, 500_001]) await refusal(queue(number(0), amount), 'BAD_AMOUNT');
    for (const msisdn of ['67173140', '+237671731430', '222000000']) await refusal(queue(msisdn), 'BAD_NUMBER');
    await refusal(queue('690000000', 14_000, { operator: 'MTN' }), 'WRONG_OPERATOR');
    await refusal(queue(number(0), 14_000, { operator: 'ORANGE' }), 'WRONG_OPERATOR');
    hooks.missing = new Set(['REFUND']);
    await refusal(queue(number(0), 14_000, { kind: 'REFUND' }), 'NO_HOOK');
    expect(await world.prisma.disbursement.count()).toBe(0);
    for (const amount of [1, 500_000]) expect((await queue(number(0), amount)).outcome).toBe('queued');
  });

  it('criterion 4: a 311 with 5 000 for 14 000: pieces of 5 000, 4 999, 4 001, one after the other, paid once', async () => {
    const { id } = await queue(number(1));
    const open: number[] = [];
    const call = world.sent.getMockImplementation()!;
    world.sent.mockImplementation(async (request) => {
      open.push(await world.prisma.providerOperation.count({ where: { disbursementId: id, id: { not: request.partnerRef }, state: { notIn: ['SUCCEEDED', 'CANCELLED'] } } }));
      return call(request);
    });

    expect(await drive(id)).toBe('SUCCEEDED');
    expect(amounts()).toEqual([14_000, 5_000, 4_999, 4_001]);
    expect(open).toEqual([0, 0, 0, 0]);
    expect(await paid(id)).toBe(14_000);
    expect(hooks.told).toMatchObject([{ outcome: 'paid', paidXaf: 14_000, unpaidXaf: 0 }]);
  });

  it('criterion 5: the third piece refused: FAILED with 9 999 paid; a retry pays the 4 001 left and nothing else', async () => {
    const [msisdn, originId] = [number(1), randomUUID()];
    const { id } = await queue(msisdn, 14_000, { originId });
    answers({ ETAT: 311, capaciteMaxUneOperation: 5000 }, inserted('pays'), inserted('pays'), inserted('refused'));

    expect(await drive(id)).toBe('FAILED');
    expect(await row(id)).toMatchObject({ reason: 'REFUSED' });
    expect(hooks.told).toMatchObject([{ outcome: 'failed', reason: 'REFUSED', paidXaf: 9_999, unpaidXaf: 4_001 }]);
    await tick(DAY);
    expect(amounts()).toEqual([14_000, 5_000, 4_999, 4_001]);

    const retry = (amount: number) => queue(msisdn, amount, { originId, retryOf: id });
    for (const amount of [14_000, 4_000]) await refusal(retry(amount), 'BAD_RETRY');
    await refusal(queue(msisdn, 4_001, { retryOf: id }), 'BAD_RETRY');
    await refusal(queue(msisdn, 4_001, { originId, retryOf: id, kind: 'REFUND' }), 'BAD_RETRY');
    const second = await retry(4_001);
    expect(second.outcome).toBe('queued');
    await refusal(retry(4_001), 'ALREADY_RETRIED');
    // The first row still answers for its origin.
    expect(await queue(msisdn, 14_000, { originId })).toEqual({ id, outcome: 'already' });

    expect(await drive(second.id)).toBe('SUCCEEDED');
    expect((await paid(id)) + (await paid(second.id))).toBe(14_000);
    await refusal(queue(msisdn, 4_001, { originId, retryOf: second.id }), 'BAD_RETRY');
  });

  it.each([
    ['no capacity', { ETAT: 311 }],
    ['a capacity of 499', { ETAT: 311, capaciteMaxUneOperation: 499 }],
  ])('criterion 6: a 311 with %s: 30 min later, not before; held at the 6th refusal until resume', async (_name, body) => {
    const { id } = await queue(number(0));
    answers(...Array.from({ length: 7 }, () => body));
    await tick();
    for (let call = 2; call <= 6; call++) {
      await tick(29 * MINUTE);
      expect(world.sent).toHaveBeenCalledTimes(call - 1);
      await tick(MINUTE + 1_000);
      expect(world.sent).toHaveBeenCalledTimes(call);
    }
    expect(await row(id)).toMatchObject({ status: 'HELD', reason: 'TRIES_EXHAUSTED' });
    expect(hooks.told).toMatchObject([{ outcome: 'held', reason: 'TRIES_EXHAUSTED', paidXaf: 0 }]);
    await tick(DAY);
    await tick(DAY);
    expect(world.sent).toHaveBeenCalledTimes(6);
    expect(amounts()).toEqual(Array.from({ length: 6 }, () => 14_000));

    // Its refusals were before this resume: the next one holds nothing.
    for (const operation of await operations(id)) await world.prisma.providerOperation.update({ where: { id: operation.id }, data: { createdAt: new Date(operation.createdAt.getTime() - DAY) } });
    await world.prisma.$transaction((tx) => world.doors.resume(tx, id));
    await tick();
    expect(world.sent).toHaveBeenCalledTimes(7);
    expect((await row(id)).status).toBe('QUEUED');
  });

  it.each([
    ['a timeout', 'unreachable' as const],
    ['a 500', { ETAT: 500 }],
    ['a 501', { ETAT: 501 }],
    ['a 301 without an IDOPER', { ETAT: 301 }],
    ['a 300 without an IDOPER', { ETAT: 300 }],
  ])('criterion 7: %s: unknown, everything stopped, and never called again', async (_name, body) => {
    const { id } = await queue(number(0));
    answers(body);
    await tick();
    expect(await operations(id)).toMatchObject([{ state: 'UNKNOWN', idoper: null }]);
    expect((await row(id)).status).toBe('UNKNOWN');
    expect(await gate()).toMatchObject({ stopped: true, stopCode: 'UNKNOWN_ANSWER' });
    expect(hooks.told).toMatchObject([{ outcome: 'held', reason: 'UNKNOWN', paidXaf: 0 }]);
    for (let run = 0; run < 8; run++) await tick(6 * HOUR);
    expect(await world.restart(randomUUID(), 'seen with MMGate')).toBe(true);
    await refusal(world.prisma.$transaction((tx) => world.doors.resume(tx, id)), 'NOT_HELD');
    await refusal(world.prisma.$transaction((tx) => world.doors.cancel(tx, id)), 'NOT_CANCELLABLE');
    for (let run = 0; run < 8; run++) await tick(6 * HOUR);
    expect(world.sent).toHaveBeenCalledTimes(1);
    expect(await operations(id)).toHaveLength(1);
  });

  it.each([
    [305, 'CEILING'],
    [307, 'BALANCE'],
  ])('criterion 8: a %i with three queued: one call, all stopped, one alert and one journal line; restarted, each sent once', async (ETAT, code) => {
    const ids = [(await queue(number(0))).id, (await queue(number(0))).id, (await queue(number(0))).id];
    answers({ ETAT });
    await tick();
    await tick(HOUR);
    expect(world.sent).toHaveBeenCalledTimes(1);
    expect(await gate()).toMatchObject({ stopped: true, stopCode: code });
    for (const id of ids) expect((await row(id)).status).toBe('QUEUED');
    expect(reports(`MONEY_OUT_STOPPED_${code}`)).toHaveLength(1);
    expect(await journal('MONEY_OUT_STOPPED')).toMatchObject([{ after: { cause: code } }]);

    const admin = randomUUID();
    expect(await world.restart(admin, 'the ceiling is raised')).toBe(true);
    expect(await world.restart(admin, 'again')).toBe(false);
    expect(await gate()).toMatchObject(gateOpen);
    expect(await journal('MONEY_OUT_RESTARTED')).toMatchObject([{ actorId: admin, reason: 'the ceiling is raised', after: { cause: code } }]);
    for (const id of ids) expect(await drive(id)).toBe('SUCCEEDED');
    expect(world.sent).toHaveBeenCalledTimes(4);
    for (const id of ids) expect((await operations(id)).filter(({ state }) => state === 'SUCCEEDED')).toHaveLength(1);
  });

  it('criterion 8: a bad token is seen by the balance read: no call, the same stop', async () => {
    const { id } = await queue(number(0));
    const balance = vi.spyOn(world.provider, 'balance').mockResolvedValue({ kind: 'auth' });
    await tick();
    await tick(HOUR);
    expect(world.sent).not.toHaveBeenCalled();
    expect(balance).toHaveBeenCalledTimes(1);
    expect(await gate()).toMatchObject({ stopCode: 'AUTH' });
    expect(reports('MONEY_OUT_STOPPED_AUTH')).toHaveLength(1);
    expect(await journal('MONEY_OUT_STOPPED')).toHaveLength(1);
    balance.mockRestore();
    await world.restart(randomUUID(), 'new token');
    expect(await drive(id)).toBe('SUCCEEDED');
  });

  it('criterion 9: a 310 fails this one and the others go on; a 302 holds it and stops everything', async () => {
    const [bad, good] = [await queue(number(8)), await queue(number(0))];
    expect(await drive(good.id)).toBe('SUCCEEDED');
    expect(await row(bad.id)).toMatchObject({ status: 'FAILED', reason: 'BAD_NUMBER' });
    expect(hooks.told).toContainEqual(expect.objectContaining({ id: bad.id, outcome: 'failed', reason: 'BAD_NUMBER', paidXaf: 0 }));
    expect(await gate()).toMatchObject(gateOpen);

    const [unclear, waiting] = [await queue(number(0)), await queue(number(0))];
    answers({ ETAT: 302 });
    await tick(MINUTE);
    expect(await row(unclear.id)).toMatchObject({ status: 'HELD', reason: 'IDENTIFICATION' });
    expect((await row(waiting.id)).status).toBe('QUEUED');
    expect(await gate()).toMatchObject({ stopCode: 'IDENTIFICATION' });
  });

  describe('criterion 10: a 600', () => {
    const DUPLICATE = { ETAT: 600, codeInterpretation: 'DOUBLON_OPERATION_PROBABLE', requiresConfirmDuplicate: true };

    /** A first payout followed by an IDOPER, then a second one of the same number and amount. */
    async function twins() {
      const msisdn = number(4);
      const first = await queue(msisdn);
      await tick();
      expect((await operations(first.id))[0]?.idoper).not.toBeNull();
      return { msisdn, first, second: await queue(msisdn) };
    }

    it('we know the request it repeats: sent again after 15 min, never with the confirmation', async () => {
      const { second } = await twins();
      answers(DUPLICATE, inserted('pays'));
      await tick(MINUTE);
      expect(await operations(second.id)).toMatchObject([{ state: 'CANCELLED' }]);
      expect((await row(second.id)).status).toBe('QUEUED');
      expect(await gate()).toMatchObject(gateOpen);
      await tick(14 * MINUTE);
      expect(world.sent).toHaveBeenCalledTimes(2);
      await tick(MINUTE + 1_000);
      expect(world.sent).toHaveBeenCalledTimes(3);
      expect(await drive(second.id)).toBe('SUCCEEDED');
      expect(world.sent).toHaveBeenCalledTimes(3);
      for (const [request] of world.sent.mock.calls) expect(Object.keys(request).sort()).toEqual(['amountXaf', 'msisdn', 'partnerRef']);
    });

    it.each([
      ['no request of ours that it could repeat', async () => queue(number(0)), DUPLICATE],
      ['an IDOPER beside it', async () => (await twins()).second, { ...DUPLICATE, IDOPER: 'SOMEBODY-ELSE' }],
      [
        'a request of ours over 10 min old',
        async () => {
          const { first, second } = await twins();
          const [old] = await operations(first.id);
          await world.prisma.providerOperation.update({ where: { id: old!.id }, data: { createdAt: new Date(old!.createdAt.getTime() - 10 * MINUTE) } });
          return second;
        },
        DUPLICATE,
      ],
    ])('%s: unknown, everything stopped', async (_name, arrange, body) => {
      const { id } = await arrange();
      answers(body);
      await tick(MINUTE);
      const calls = world.sent.mock.calls.length;
      expect(await operations(id)).toMatchObject([{ state: 'UNKNOWN' }]);
      expect((await row(id)).status).toBe('UNKNOWN');
      expect(await gate()).toMatchObject({ stopCode: 'UNKNOWN_ANSWER' });
      await tick(DAY);
      expect(world.sent).toHaveBeenCalledTimes(calls);
    });
  });

  it.each([
    [500, 'pays' as const, 'SUCCEEDED'],
    [305, 'refused' as const, 'FAILED'],
  ])('criterion 11: a %i that carries an IDOPER is followed to its end, never sent again', async (ETAT, script, end) => {
    const { id } = await queue(number(0));
    answers(inserted(script, ETAT));
    expect(await drive(id)).toBe(end);
    await tick(DAY);
    expect(world.sent).toHaveBeenCalledTimes(1);
    expect(await gate()).toMatchObject(gateOpen);
    expect(reports('PROVIDER_ACCEPTED_UNEXPECTED')).toHaveLength(1);
  });

  it('a status nobody reads as final for 24 h: under review, then unknown, never sent again', async () => {
    const { id } = await queue(number(4));
    await tick();
    await tick(HOUR);
    expect(await operations(id)).toMatchObject([{ state: 'PENDING' }]);
    await tick(DAY);
    expect(await operations(id)).toMatchObject([{ state: 'REQUIRES_REVIEW', nextPollAt: null }]);
    expect((await row(id)).status).toBe('UNKNOWN');
    expect(reports('DISBURSEMENT_UNKNOWN')).toHaveLength(1);
    await tick(DAY);
    expect(world.sent).toHaveBeenCalledTimes(1);
  });

  it('an IDOPER another operation already has: unknown, reported, everything stopped', async () => {
    const [first, second] = [await queue(number(4)), await queue(number(4))];
    const call = world.sent.getMockImplementation()!;
    world.sent.mockImplementation(async (request) => {
      await call(request);
      return { kind: 'accepted', idoper: 'SIM-ignored-twice' };
    });
    await tick();
    expect(await operations(first.id)).toMatchObject([{ state: 'ACCEPTED', idoper: 'SIM-ignored-twice' }]);
    expect(await operations(second.id)).toMatchObject([{ state: 'UNKNOWN', idoper: null }]);
    expect(reports('PAYMENT_IDOPER_TAKEN')).toHaveLength(1);
    expect(await gate()).toMatchObject({ stopCode: 'UNKNOWN_ANSWER' });
  });

  it('a status 403 naming no operation is no refusal: read again, unknown after 24 h, never paid again', async () => {
    const [msisdn, originId] = [number(0), randomUUID()];
    const { id } = await queue(msisdn, 14_000, { originId });
    await tick();
    const unnamed = new MmgateProvider('fake-partner-token', 'https://mmgate.example', async () => ({ text: async () => JSON.stringify({ ETATO: 403 }) }));
    vi.spyOn(world.provider, 'status').mockImplementation((idoper) => unnamed.status(idoper));
    await tick(6_000);
    expect(await operations(id)).toMatchObject([{ state: 'ACCEPTED', raw: { kind: 'unknown', etat: 403 } }]);
    expect((await row(id)).status).toBe('IN_PROGRESS');
    expect(hooks.told).toEqual([]);
    await refusal(queue(msisdn, 14_000, { originId, retryOf: id }), 'BAD_RETRY');
    expect(reports('PROVIDER_UNKNOWN')).toHaveLength(1);
    await tick(DAY);
    expect((await row(id)).status).toBe('UNKNOWN');
    expect(world.sent).toHaveBeenCalledTimes(1);
  });

  it('after a long stop of the API, one read without an answer gives nothing up: the answer that follows pays', async () => {
    const { id } = await queue(number(0));
    await tick();
    const status = vi.spyOn(world.provider, 'status').mockRejectedValue(new ProviderUnreachable('network'));
    await tick(25 * HOUR);
    expect(await operations(id)).toMatchObject([{ state: 'ACCEPTED' }]);
    expect((await row(id)).status).toBe('IN_PROGRESS');
    status.mockResolvedValue({ kind: 'succeeded' });
    await tick(5 * MINUTE + 1_000);
    expect((await row(id)).status).toBe('SUCCEEDED');
    expect(world.sent).toHaveBeenCalledTimes(1);
  });

  it('past 24 h, an hour of reads without any answer goes to the owner', async () => {
    const { id } = await queue(number(0));
    await tick();
    vi.spyOn(world.provider, 'status').mockRejectedValue(new ProviderUnreachable('network'));
    await tick(25 * HOUR);
    for (let read = 0; read < 11; read++) await tick(5 * MINUTE + 1_000);
    expect((await row(id)).status).toBe('IN_PROGRESS');
    await tick(5 * MINUTE + 1_000);
    expect(await operations(id)).toMatchObject([{ state: 'REQUIRES_REVIEW', nextPollAt: null }]);
    expect((await row(id)).status).toBe('UNKNOWN');
    expect(world.sent).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['another amount', 'amount', { MONT: 13_000 }],
    ['another recipient', 'recipient', { BENO: '699999999' }],
  ])('an answer naming %s: followed, reported, everything stopped, nothing sent again', async (_name, mismatch, answered) => {
    const msisdn = number(0);
    const [{ id }, next] = [await queue(msisdn), await queue(number(0))];
    answers({ ETAT: 300, IDOPER: 'SIM-pays-', ...answered });
    await tick();
    expect(await operations(id)).toMatchObject([{ state: 'ACCEPTED', raw: { kind: 'accepted', mismatch } }]);
    expect(await gate()).toMatchObject({ stopped: true, stopCode: 'MISMATCH' });
    expect(reports('DISBURSEMENT_MISMATCH')).toHaveLength(1);
    expect(reports('MONEY_OUT_STOPPED_MISMATCH')).toHaveLength(1);
    expect(await journal('MONEY_OUT_STOPPED')).toMatchObject([{ after: { cause: 'MISMATCH' } }]);
    // Its status says « réussie »: not taken at its word, the owner answers (08-09).
    expect(await drive(id)).toBe('UNKNOWN');
    expect(await operations(id)).toMatchObject([{ state: 'REQUIRES_REVIEW', nextPollAt: null, settledAt: null, raw: { kind: 'accepted', mismatch, read: 'succeeded' } }]);
    expect(await row(id)).toMatchObject({ mismatch, settledAt: null, reason: null });
    expect(hooks.told).toMatchObject([{ id, outcome: 'held', reason: 'UNKNOWN', paidXaf: 0, unpaidXaf: 14_000 }]);
    await tick(DAY);
    expect(world.sent).toHaveBeenCalledTimes(1);
    expect(await operations(next.id)).toEqual([]);
    expect(inspect(world.captured.mock.calls, { depth: 8 })).not.toContain(msisdn);
  });

  describe('once MMGate answered another amount or number (review round 2)', () => {
    /** 14 000 F by pieces: the first piece of 5 000 is answered with another amount. */
    async function mismatchedPiece() {
      const [msisdn, originId] = [number(0), randomUUID()];
      const { id } = await queue(msisdn, 14_000, { originId });
      const other = await queue(number(0));
      answers({ ETAT: 311, capaciteMaxUneOperation: 5000 }, { ETAT: 300, IDOPER: 'SIM-pays-', MONT: 50_000 });
      await tick();
      return { id, msisdn, originId, other };
    }

    it('no other piece after a restart, no resume, cancel nor retry; the others leave', async () => {
      const { id, msisdn, originId, other } = await mismatchedPiece();
      expect(await drive(id)).toBe('UNKNOWN');
      expect(await world.restart(randomUUID(), 'read at MMGate')).toBe(true);
      expect(await drive(other.id)).toBe('SUCCEEDED');
      for (let run = 0; run < 6; run++) await tick(6 * HOUR);
      expect(amounts()).toEqual([14_000, 5_000, 14_000]);
      expect((await row(id)).status).toBe('UNKNOWN');
      expect(await operations(id)).toMatchObject([{ state: 'CANCELLED' }, { state: 'REQUIRES_REVIEW', raw: { kind: 'accepted', mismatch: 'amount' } }]);
      expect(await paid(id)).toBe(0);
      expect(hooks.told.filter((outcome) => outcome.id === id)).toMatchObject([{ outcome: 'held', reason: 'UNKNOWN', paidXaf: 0 }]);
      await refusal(world.prisma.$transaction((tx) => world.doors.resume(tx, id)), 'NOT_HELD');
      await refusal(world.prisma.$transaction((tx) => world.doors.cancel(tx, id)), 'NOT_CANCELLABLE');
      await refusal(queue(msisdn, 14_000, { originId, retryOf: id }), 'BAD_RETRY');
    });

    it('a « 403 » naming the operation cancels it, and the disbursement stays unknown: never failed, never retried', async () => {
      const [msisdn, originId] = [number(0), randomUUID()];
      const { id } = await queue(msisdn, 14_000, { originId });
      answers({ ETAT: 300, IDOPER: 'SIM-refused-', BENO: '699999999' });
      expect(await drive(id)).toBe('UNKNOWN');
      expect(await operations(id)).toMatchObject([{ state: 'CANCELLED', raw: { kind: 'accepted', mismatch: 'recipient', read: 'cancelled' } }]);
      expect(await row(id)).toMatchObject({ reason: null, settledAt: null, mismatch: 'recipient' });
      expect(hooks.told).toMatchObject([{ outcome: 'held', reason: 'UNKNOWN' }]);
      await world.restart(randomUUID(), 'read at MMGate');
      await tick(DAY);
      await tick(DAY);
      expect(world.sent).toHaveBeenCalledTimes(1);
      await refusal(queue(msisdn, 14_000, { originId, retryOf: id }), 'BAD_RETRY');
    });

    it('the owner’s answer alone moves it on, as 08-09 will write it: that piece paid, the rest waits for « Relancer », then leaves once', async () => {
      const { id, other } = await mismatchedPiece();
      expect(await drive(id)).toBe('UNKNOWN');
      await world.restart(randomUUID(), 'read at MMGate');
      const [, piece] = await operations(id);
      await world.prisma.providerOperation.update({ where: { id: piece!.id }, data: { state: 'SUCCEEDED', settledAt: new Date() } });
      await world.prisma.disbursement.update({ where: { id }, data: { mismatch: null } });
      // A piece paid and money left after a doubt: nothing more leaves by itself (review round 4, P2-2).
      expect(await drive(id)).toBe('HELD');
      expect((await row(id)).reason).toBe('NOT_SENT');
      expect(await drive(other.id)).toBe('SUCCEEDED');
      await tick(DAY);
      expect(amounts()).toEqual([14_000, 5_000, 14_000]);
      await world.prisma.$transaction((tx) => world.doors.resume(tx, id));
      expect(await drive(id)).toBe('SUCCEEDED');
      expect(await drive(other.id)).toBe('SUCCEEDED');
      await tick(DAY);
      expect(amounts()).toEqual([14_000, 5_000, 14_000, 4_999, 4_001]);
      expect(await paid(id)).toBe(14_000);
      expect(hooks.told.filter((outcome) => outcome.id === id).map(({ outcome }) => outcome)).toEqual(['held', 'held', 'paid']);
    });
  });

  describe('restart lifts only the stop that was shown (review round 2)', () => {
    const admin = randomUUID();
    const stop = (code: 'BALANCE' | 'CEILING' | 'UNKNOWN_ANSWER' | 'MISMATCH') => world.app.get(DisbursementBook).stopGate(code, world.clock);
    const causes = async () => (await journal('MONEY_OUT_STOPPED')).map((line) => (line.after as { cause: string }).cause).sort();

    it('a double click or a stale page lifts nothing', async () => {
      await stop('BALANCE');
      const shown = await gate();
      expect(await world.doors.restart(admin, 'topped up', shown.stopId)).toBe(true);
      expect(await world.doors.restart(admin, 'topped up', shown.stopId)).toBe(false);
      await stop('MISMATCH');
      await refusal(world.doors.restart(admin, 'topped up', shown.stopId), 'STOP_CHANGED');
      expect(await gate()).toMatchObject({ stopped: true, stopCode: 'MISMATCH' });
      expect(await journal('MONEY_OUT_RESTARTED')).toHaveLength(1);
    });

    it('never by the system: a hand only', async () => {
      await stop('BALANCE');
      await refusal(world.doors.restart(SYSTEM_ACTOR_ID, 'on its own', (await gate()).stopId), 'NOT_BY_HAND');
      expect(await gate()).toMatchObject({ stopped: true });
      expect(await journal('MONEY_OUT_RESTARTED')).toHaveLength(0);
    });

    it('« another amount or number » takes the place of « nobody knows » and is told again, never the other way (review round 4, P3-1)', async () => {
      await stop('UNKNOWN_ANSWER');
      await tick();
      const shown = await gate();
      await stop('MISMATCH');
      expect(await gate()).toMatchObject({ stopCode: 'MISMATCH' });
      await refusal(world.doors.restart(admin, 'read at MMGate', shown.stopId), 'STOP_CHANGED');
      await tick(MINUTE);
      expect(reports('MONEY_OUT_STOPPED_MISMATCH')).toHaveLength(1);
      await stop('UNKNOWN_ANSWER');
      expect(await gate()).toMatchObject({ stopCode: 'MISMATCH' });
      expect(await causes()).toEqual(['MISMATCH', 'UNKNOWN_ANSWER', 'UNKNOWN_ANSWER']);
    });

    it.each(['UNKNOWN_ANSWER', 'MISMATCH'] as const)('%s replaces a benign cause, is told at once; every cause is journaled, and each changes the stop', async (serious) => {
      await stop('BALANCE');
      await tick();
      expect(reports('MONEY_OUT_STOPPED_BALANCE')).toHaveLength(1);
      const benign = await gate();
      await stop(serious);
      expect(await gate()).toMatchObject({ stopCode: serious });
      await refusal(world.doors.restart(admin, 'topped up', benign.stopId), 'STOP_CHANGED');
      await tick(MINUTE);
      expect(reports(`MONEY_OUT_STOPPED_${serious}`)).toHaveLength(1);
      const shown = await gate();
      await stop('CEILING');
      expect(await gate()).toMatchObject({ stopCode: serious });
      expect(await causes()).toEqual(['BALANCE', 'CEILING', serious]);
      await refusal(world.doors.restart(admin, 'read at MMGate', shown.stopId), 'STOP_CHANGED');
      expect(await world.restart(admin, 'read at MMGate')).toBe(true);
    });
  });

  it('30 days after its end, another number with the same last two digits is not « already »', async () => {
    const [msisdn, originId] = [number(0), randomUUID()];
    const { id } = await queue(msisdn, 14_000, { originId });
    expect(await drive(id)).toBe('SUCCEEDED');
    await tick(31 * DAY);
    expect((await row(id)).msisdn).toBe(`*******${msisdn.slice(-2)}`);
    const other = `${msisdn.slice(0, 4)}${msisdn[4] === '9' ? '8' : '9'}${msisdn.slice(5)}`;
    await refusal(queue(other, 14_000, { originId }), 'ORIGIN_ALREADY_QUEUED');
  });

  it('criterion 14: a settled that throws keeps the answer and moves nothing; 5 min later it commits once', async () => {
    const [{ id }, next] = [await queue(number(0)), await queue(number(0))];
    await tick();
    await tick(6_000);
    hooks.settledThrows = true;
    await tick(6_000);
    const settledRows = () => world.prisma.auditEntry.count({ where: { subjectType: 'DisbursementE2E', subjectId: id } });
    expect(await operations(id)).toMatchObject([{ state: 'SUCCEEDED' }]);
    expect((await row(id)).status).toBe('IN_PROGRESS');
    expect(await settledRows()).toBe(0);
    expect(reports('DISBURSEMENT_HOOK_FAILED').length).toBeGreaterThan(0);
    const calls = world.sent.mock.calls.length;
    hooks.told = [];
    hooks.settledThrows = false;
    await tick(4 * MINUTE);
    expect(hooks.told.filter((outcome) => outcome.id === id)).toEqual([]);
    await tick(MINUTE + 1_000);
    expect((await row(id)).status).toBe('SUCCEEDED');
    expect(await settledRows()).toBe(1);
    await tick(HOUR);
    expect(await settledRows()).toBe(1);
    expect(hooks.told.filter((outcome) => outcome.id === id)).toHaveLength(1);
    // The other one was not held up, and nothing was sent twice.
    expect(await drive(next.id)).toBe('SUCCEEDED');
    expect(world.sent).toHaveBeenCalledTimes(calls);
    expect(world.sent).toHaveBeenCalledTimes(2);
  });

  it('criterion 15: maySend says no before the first call, or between two pieces: held, the paid part said', async () => {
    hooks.allow = () => false;
    const first = await queue(number(0));
    await tick();
    expect(await row(first.id)).toMatchObject({ status: 'HELD', reason: 'ORIGIN_REFUSED' });
    expect(hooks.told).toMatchObject([{ outcome: 'held', reason: 'ORIGIN_REFUSED', paidXaf: 0, unpaidXaf: 14_000 }]);
    expect(world.sent).not.toHaveBeenCalled();

    hooks.reset();
    const second = await queue(number(1));
    hooks.allow = () => hooks.asked.length < 3;
    expect(await drive(second.id)).toBe('HELD');
    expect(amounts()).toEqual([14_000, 5_000]);
    expect(hooks.told).toMatchObject([{ outcome: 'held', reason: 'ORIGIN_REFUSED', paidXaf: 5_000, unpaidXaf: 9_000 }]);
    await tick(DAY);
    expect(world.sent).toHaveBeenCalledTimes(2);
  });

  it('criterion 15: a maySend that throws sends nothing and is asked again 5 min later, holding up no other', async () => {
    const [{ id }, next] = [await queue(number(0)), await queue(number(0))];
    hooks.maySendThrows = true;
    hooks.during = async () => {
      hooks.maySendThrows = hooks.asked.at(-1) === id;
    };
    await tick();
    expect((await row(id)).status).toBe('QUEUED');
    expect(await operations(id)).toEqual([]);
    expect(await operations(next.id)).toHaveLength(1);
    expect(reports('DISBURSEMENT_HOOK_FAILED')).toHaveLength(1);
    await tick(4 * MINUTE);
    expect(hooks.asked.filter((asked) => asked === id)).toHaveLength(1);
    hooks.during = async () => {};
    hooks.maySendThrows = false;
    await tick(MINUTE + 1_000);
    expect(await operations(id)).toHaveLength(1);
  });

  it('criterion 16: the day’s limit counts what was asked in 24 h; above it everything stops', async () => {
    const [done, running, lost] = [await queue(number(0), 400_000), await queue(number(4), 400_000), await queue(number(9), 160_000)];
    expect(await drive(done.id)).toBe('SUCCEEDED');
    expect([(await row(running.id)).status, (await row(lost.id)).status]).toEqual(['IN_PROGRESS', 'UNKNOWN']);
    await world.restart(randomUUID(), 'the unknown one is being checked');

    const over = await queue(number(0), 40_001);
    await tick(MINUTE);
    expect(await gate()).toMatchObject({ stopCode: 'DAILY_LIMIT' });
    expect(await operations(over.id)).toEqual([]);
    expect(reports('MONEY_OUT_STOPPED_DAILY_LIMIT')).toHaveLength(1);
    expect(world.sent).toHaveBeenCalledTimes(3);

    await world.prisma.$transaction((tx) => world.doors.cancel(tx, over.id));
    await world.restart(randomUUID(), 'the big one is given up');
    const under = await queue(number(0), 40_000);
    await tick(MINUTE);
    expect(await operations(under.id)).toHaveLength(1);
    expect(await gate()).toMatchObject(gateOpen);

    // A day later, what was asked no longer counts.
    const later = await queue(number(0), 40_001);
    await tick(DAY);
    expect(await operations(later.id)).toHaveLength(1);
  });

  it('criterion 17: switched off, queue writes, nothing is sent, and what left is followed to its end', async () => {
    const before = await queue(number(0));
    await tick();
    world.money.enabled = false;
    const off = await queue(number(0));
    expect(off.outcome).toBe('queued');
    expect(await drive(before.id)).toBe('SUCCEEDED');
    await tick(HOUR);
    expect((await row(off.id)).status).toBe('QUEUED');
    expect(world.sent).toHaveBeenCalledTimes(1);
    world.money.enabled = true;
    expect(await drive(off.id)).toBe('SUCCEEDED');
  });

  it('cancel and resume: only a QUEUED or HELD one is given up, and its origin told', async () => {
    const { id } = await queue(number(0));
    await refusal(world.prisma.$transaction((tx) => world.doors.resume(tx, id)), 'NOT_HELD');
    await refusal(world.prisma.$transaction((tx) => world.doors.cancel(tx, randomUUID())), 'NOT_FOUND');
    await world.prisma.$transaction((tx) => world.doors.cancel(tx, id));
    expect(await row(id)).toMatchObject({ status: 'FAILED', reason: 'CANCELLED' });
    expect(hooks.told).toMatchObject([{ outcome: 'failed', reason: 'CANCELLED', paidXaf: 0, unpaidXaf: 14_000 }]);
    await tick();
    expect(world.sent).not.toHaveBeenCalled();
    await refusal(world.prisma.$transaction((tx) => world.doors.cancel(tx, id)), 'NOT_CANCELLABLE');
  });

  it('MMGate down: nothing sent, nothing unknown; told after 2 h', async () => {
    const { id } = await queue(number(0));
    const balance = vi.spyOn(world.provider, 'balance').mockRejectedValue(new ProviderUnreachable('timeout'));
    await tick();
    await tick(HOUR);
    expect(reports('DISBURSEMENT_LATE')).toHaveLength(0);
    await tick(HOUR + MINUTE);
    expect(reports('DISBURSEMENT_LATE')).toHaveLength(1);
    expect(world.sent).not.toHaveBeenCalled();
    expect((await row(id)).status).toBe('QUEUED');
    expect(await gate()).toMatchObject(gateOpen);
    balance.mockRestore();
    expect(await drive(id)).toBe('SUCCEEDED');
  });

  it('a piece exactly at the day’s limit leaves: only above it is it held', async () => {
    world.money.dailyMaxXaf = 14_000;
    const { id } = await queue(number(0));
    await tick();
    expect(amounts()).toEqual([14_000]);
    expect((await row(id)).status).toBe('IN_PROGRESS');
  });

  describe('a payout too big to ever leave (review round 3)', () => {
    const contexts = (errorCode: string) => reports(errorCode).map(([, context]) => context);
    const stops = async () => (await journal('MONEY_OUT_STOPPED')).map((line) => line.after);

    async function oversized() {
      world.money.dailyMaxXaf = 300_000;
      const big = await queue(number(0), 400_000);
      const small = await queue(number(0), 1_000);
      await tick();
      return { big, small };
    }

    it('above the day’s limit by itself: held, no stop, no call for it, the others leave, told once and named', async () => {
      const { big, small } = await oversized();
      expect(await row(big.id)).toMatchObject({ status: 'HELD', reason: 'ABOVE_DAILY_LIMIT' });
      expect(await drive(small.id)).toBe('SUCCEEDED');
      await tick(HOUR);
      expect(await gate()).toMatchObject(gateOpen);
      expect(await stops()).toEqual([]);
      expect(amounts()).toEqual([1_000]);
      expect(await operations(big.id)).toEqual([]);
      expect(hooks.asked).not.toContain(big.id);
      expect(hooks.told.filter((outcome) => outcome.id === big.id)).toMatchObject([{ outcome: 'held', reason: 'ABOVE_DAILY_LIMIT', paidXaf: 0, unpaidXaf: 400_000 }]);
      expect(contexts('DISBURSEMENT_HELD')).toMatchObject([{ disbursementId: big.id }]);
    });

    it('resumed while still too big, held again; cancelled, its origin told', async () => {
      const { big } = await oversized();
      await world.prisma.$transaction((tx) => world.doors.resume(tx, big.id));
      await tick(MINUTE);
      expect(await row(big.id)).toMatchObject({ status: 'HELD', reason: 'ABOVE_DAILY_LIMIT' });
      expect(reports('DISBURSEMENT_HELD')).toHaveLength(2);
      await world.prisma.$transaction((tx) => world.doors.cancel(tx, big.id));
      expect(await row(big.id)).toMatchObject({ status: 'FAILED', reason: 'CANCELLED' });
      expect(amounts()).toEqual([1_000]);
      expect(await gate()).toMatchObject(gateOpen);
    });

    it('resumed once the limit allows it, it leaves', async () => {
      const { big, small } = await oversized();
      expect(await drive(small.id)).toBe('SUCCEEDED');
      world.money.dailyMaxXaf = 500_000;
      await world.prisma.$transaction((tx) => world.doors.resume(tx, big.id));
      expect(await drive(big.id)).toBe('SUCCEEDED');
      expect(amounts()).toEqual([1_000, 400_000]);
    });

    it('one that only waits for the 24 h to free is not held: everything stops as before, naming it, again after a restart', async () => {
      world.money.dailyMaxXaf = 300_000;
      const first = await queue(number(0), 200_000);
      expect(await drive(first.id)).toBe('SUCCEEDED');
      const waits = await queue(number(0), 150_000);
      await tick(MINUTE);
      expect(await row(waits.id)).toMatchObject({ status: 'QUEUED', reason: null });
      expect(await stops()).toEqual([{ cause: 'DAILY_LIMIT', disbursementId: waits.id }]);
      expect(contexts('MONEY_OUT_STOPPED_DAILY_LIMIT')).toMatchObject([{ disbursementId: waits.id }]);
      await world.restart(randomUUID(), 'too soon');
      await tick(MINUTE);
      expect(await gate()).toMatchObject({ stopCode: 'DAILY_LIMIT' });
      await world.restart(randomUUID(), 'the next day');
      await tick(DAY);
      expect(await operations(waits.id)).toHaveLength(1);
    });

    it('above MMGate’s own ceiling (305): the alert and the journal name the row to cancel; a stop with no row names none', async () => {
      const big = await queue(number(5), 400_000);
      const small = await queue(number(0), 1_000);
      await tick();
      expect(await stops()).toEqual([{ cause: 'CEILING', operationId: (await operations(big.id))[0]!.id, disbursementId: big.id }]);
      expect(contexts('MONEY_OUT_STOPPED_CEILING')).toMatchObject([{ disbursementId: big.id }]);
      await world.prisma.$transaction((tx) => world.doors.cancel(tx, big.id));
      await world.restart(randomUUID(), 'the big one is given up');
      await tick(MINUTE);
      expect(await operations(small.id)).toHaveLength(1);
      await world.app.get(DisbursementBook).stopGate('AUTH', world.clock);
      await tick(MINUTE);
      expect(contexts('MONEY_OUT_STOPPED_AUTH')).toEqual([{ source: 'payment', errorCode: 'MONEY_OUT_STOPPED_AUTH' }]);
    });
  });

  describe('criterion 22: what lasts is told at once, then once a day, until it is over', () => {
    it('a held one', async () => {
      hooks.allow = () => false;
      const { id } = await queue(number(0));
      await tick();
      await tick(MINUTE);
      await tick(23 * HOUR);
      expect(reports('DISBURSEMENT_HELD')).toHaveLength(1);
      await tick(HOUR);
      await tick(MINUTE);
      expect(reports('DISBURSEMENT_HELD')).toHaveLength(2);
      await world.prisma.$transaction((tx) => world.doors.cancel(tx, id));
      await tick(DAY);
      await tick(DAY);
      expect(reports('DISBURSEMENT_HELD')).toHaveLength(2);
    });

    it('a stop and an unknown one', async () => {
      await queue(number(9));
      await tick();
      await tick(MINUTE);
      await tick(23 * HOUR);
      for (const code of ['MONEY_OUT_STOPPED_UNKNOWN_ANSWER', 'DISBURSEMENT_UNKNOWN']) expect(reports(code), code).toHaveLength(1);
      await tick(HOUR);
      await tick(MINUTE);
      for (const code of ['MONEY_OUT_STOPPED_UNKNOWN_ANSWER', 'DISBURSEMENT_UNKNOWN']) expect(reports(code), code).toHaveLength(2);
    });

    it('also when the process died before the first report', async () => {
      const { id } = await queue(number(0));
      // What a crash after the commit leaves: the state, and no report.
      await world.prisma.disbursement.update({ where: { id }, data: { status: 'HELD', reason: 'ORIGIN_REFUSED' } });
      await world.prisma.moneyOutGate.updateMany({ data: { stoppedAt: new Date(), stopCode: 'BALANCE' } });
      await tick();
      expect(reports('DISBURSEMENT_HELD')).toHaveLength(1);
      expect(reports('MONEY_OUT_STOPPED_BALANCE')).toHaveLength(1);
    });

    const crashed = (id: string) => world.prisma.disbursement.update({ where: { id }, data: { status: 'HELD', reason: 'ORIGIN_REFUSED' } });

    it('one a dead process never reported is told at once, though another was told an hour before', async () => {
      const first = await queue(number(0));
      await crashed(first.id);
      await tick();
      expect(reports('DISBURSEMENT_HELD')).toHaveLength(1);
      const second = await queue(number(0));
      await crashed(second.id);
      await tick(HOUR);
      expect(reports('DISBURSEMENT_HELD')).toHaveLength(2);
      await tick(HOUR);
      expect(reports('DISBURSEMENT_HELD')).toHaveLength(2);
    });

    it('one already told as late is owed a new report as soon as it is held or unknown', async () => {
      const [held, lost] = [await queue(number(0)), await queue(number(0))];
      const balance = vi.spyOn(world.provider, 'balance').mockRejectedValue(new ProviderUnreachable('timeout'));
      await tick();
      await tick(2 * HOUR + MINUTE);
      expect(reports('DISBURSEMENT_LATE')).toHaveLength(2);
      for (const id of [held.id, lost.id]) expect((await row(id)).alertedAt).not.toBeNull();
      balance.mockRestore();
      // The book alone, as a process that dies before its reminders.
      const book = world.app.get(DisbursementBook);
      hooks.allow = (id) => id !== held.id;
      expect((await book.takeNext(world.clock, 1_000_000)).kind).toBe('held');
      expect((await row(held.id)).alertedAt).toBeNull();
      const turn = await book.takeNext(world.clock, 1_000_000);
      if (turn.kind !== 'send') throw new Error(`not sent: ${turn.kind}`);
      await book.writeAnswer(turn.taken.operationId, lost.id, 'unreachable', world.clock);
      await book.end(lost.id, world.clock);
      expect((await row(lost.id)).status).toBe('UNKNOWN');
      expect((await row(lost.id)).alertedAt).toBeNull();
    });

    it('more than 100 waiting: the oldest are named first, the rest counted and named at the next run', async () => {
      const now = Date.now();
      await world.prisma.disbursement.createMany({
        data: Array.from({ length: 101 }, (_, index) => ({ kind: 'SHOP' as const, originId: randomUUID(), operator: 'MTN' as const, msisdn: '671731400', amountXaf: 1_000, status: 'HELD' as const, reason: 'ORIGIN_REFUSED', nextStepAt: new Date(now), triesFrom: new Date(now), createdAt: new Date(now - (101 - index) * 1_000) })),
      });
      const newest = await world.prisma.disbursement.findFirstOrThrow({ orderBy: { createdAt: 'desc' } });
      const lines: string[] = [];
      vi.spyOn(Logger.prototype, 'warn').mockImplementation((...args: unknown[]) => {
        lines.push(String(args[0]));
      });
      await tick();
      expect(reports('DISBURSEMENT_HELD')).toHaveLength(100);
      expect(reports('DISBURSEMENT_MORE_WAITING')).toHaveLength(1);
      expect(lines.join('\n')).toMatch(/\b1 more\b/);
      expect(lines.join('\n')).not.toContain(newest.id);
      await tick(MINUTE);
      expect(reports('DISBURSEMENT_HELD')).toHaveLength(101);
      expect(lines.join('\n')).toContain(newest.id);
    });

    it('nothing is marked told while the report is still on its way: Sentry slow, it is told again', async () => {
      const { id } = await queue(number(0));
      await world.prisma.disbursement.update({ where: { id }, data: { status: 'HELD', reason: 'ORIGIN_REFUSED' } });
      await world.prisma.moneyOutGate.updateMany({ data: { stoppedAt: new Date(), stopCode: 'BALANCE' } });
      const gateToldAt = async () => (await world.prisma.moneyOutGate.findFirstOrThrow()).alertedAt;
      const atFlush: unknown[] = [];
      world.flushed.mockImplementation(async (timeoutMs) => {
        atFlush.push({ timeoutMs, held: reports('DISBURSEMENT_HELD').length, stopped: reports('MONEY_OUT_STOPPED_BALANCE').length, row: (await row(id)).alertedAt, gate: await gateToldAt() });
        return false;
      });
      await tick();
      // Captured first, then flushed within a bound, and only then marked.
      expect(atFlush).toEqual([{ timeoutMs: 2_000, held: 1, stopped: 1, row: null, gate: null }]);
      expect([(await row(id)).alertedAt, await gateToldAt()]).toEqual([null, null]);
      await tick(31 * MINUTE);
      expect([reports('DISBURSEMENT_HELD').length, reports('MONEY_OUT_STOPPED_BALANCE').length]).toEqual([2, 2]);
      world.flushed.mockImplementation(async () => true);
      await tick(31 * MINUTE);
      await tick(MINUTE);
      expect([reports('DISBURSEMENT_HELD').length, reports('MONEY_OUT_STOPPED_BALANCE').length]).toEqual([3, 3]);
      expect(await gateToldAt()).not.toBeNull();
    });

    it('one held in this run stays owed while its report is on its way', async () => {
      hooks.allow = () => false;
      world.flushed.mockImplementation(async () => false);
      const { id } = await queue(number(0));
      await tick();
      expect(reports('DISBURSEMENT_HELD')).toHaveLength(1);
      expect((await row(id)).alertedAt).toBeNull();
      await tick(MINUTE);
      expect(reports('DISBURSEMENT_HELD')).toHaveLength(1);
      await tick(31 * MINUTE);
      expect(reports('DISBURSEMENT_HELD')).toHaveLength(2);
    });

    it('while a report cannot leave: flushed again at each run, captured again after 30 min only', async () => {
      world.flushed.mockImplementation(async () => false);
      const { id } = await queue(number(0));
      await crashed(id);
      await world.prisma.moneyOutGate.updateMany({ data: { stoppedAt: new Date(), stopCode: 'BALANCE' } });
      const captured = () => [reports('DISBURSEMENT_HELD').length, reports('MONEY_OUT_STOPPED_BALANCE').length];
      const told = async () => [(await row(id)).alertedAt !== null, (await world.prisma.moneyOutGate.findFirstOrThrow()).alertedAt !== null];
      await tick();
      for (let run = 0; run < 8; run++) await tick(15_000);
      expect([captured(), world.flushed.mock.calls.length]).toEqual([[1, 1], 9]);
      await tick(27 * MINUTE);
      expect(captured()).toEqual([1, 1]);
      await tick(2 * MINUTE);
      expect(captured()).toEqual([2, 2]);
      expect(await told()).toEqual([false, false]);
      // It leaves at last: marked, and nothing captured for it.
      world.flushed.mockImplementation(async () => true);
      await tick(MINUTE);
      expect([captured(), await told()]).toEqual([[2, 2], [true, true]]);
      await tick(HOUR);
      expect(captured()).toEqual([2, 2]);
    });

    it('once the reports have left, what is owed again is captured at once', async () => {
      const { id } = await queue(number(0));
      const owed = () => world.prisma.disbursement.update({ where: { id }, data: { status: 'HELD', reason: 'ORIGIN_REFUSED', alertedAt: null } });
      await owed();
      await tick();
      expect(reports('DISBURSEMENT_HELD')).toHaveLength(1);
      expect((await row(id)).alertedAt).not.toBeNull();
      // Held again a minute later, its report lost with a process.
      await owed();
      await tick(MINUTE);
      expect(reports('DISBURSEMENT_HELD')).toHaveLength(2);
    });

    it('while the reports cannot leave, a stop with another code, or the same code at another time, is captured at once', async () => {
      world.flushed.mockImplementation(async () => false);
      const book = world.app.get(DisbursementBook);
      const captured = () => [reports('MONEY_OUT_STOPPED_BALANCE').length, reports('MONEY_OUT_STOPPED_UNKNOWN_ANSWER').length];
      await book.stopGate('BALANCE', world.clock);
      await tick();
      // Same stop, begun at the same time, another code shown.
      await book.stopGate('UNKNOWN_ANSWER', world.clock);
      await tick(MINUTE);
      expect(captured()).toEqual([1, 1]);
      await world.restart(randomUUID(), 'read at MMGate');
      await book.stopGate('UNKNOWN_ANSWER', world.clock);
      await tick(MINUTE);
      expect(captured()).toEqual([1, 2]);
    });

    it('a mark that cannot be written: the same reports are not captured again at every run', async () => {
      const { id } = await queue(number(0));
      await world.prisma.disbursement.update({ where: { id }, data: { status: 'HELD', reason: 'ORIGIN_REFUSED' } });
      await world.prisma.moneyOutGate.updateMany({ data: { stoppedAt: new Date(), stopCode: 'BALANCE' } });
      vi.spyOn(world.prisma.moneyOutGate, 'updateMany').mockRejectedValue(new Error('the database refuses writes'));
      for (let run = 0; run < 8; run++) await tick(15_000);
      expect([reports('DISBURSEMENT_HELD').length, reports('MONEY_OUT_STOPPED_BALANCE').length]).toEqual([1, 1]);
    });

    it('one told in this run is remembered before its mark: not captured again at the next run', async () => {
      hooks.allow = () => false;
      const { id } = await queue(number(0));
      vi.spyOn(world.prisma.disbursement, 'updateMany').mockRejectedValue(new Error('the database refuses writes'));
      for (let run = 0; run < 8; run++) await tick(15_000);
      expect((await row(id)).status).toBe('HELD');
      expect(reports('DISBURSEMENT_HELD')).toHaveLength(1);
    });

    it('a cause that comes while the report is leaving is not marked told: it gets its own', async () => {
      const book = world.app.get(DisbursementBook);
      await book.stopGate('BALANCE', world.clock);
      world.flushed.mockImplementationOnce(async () => {
        await book.stopGate('MISMATCH', world.clock);
        return true;
      });
      await tick();
      expect((await world.prisma.moneyOutGate.findFirstOrThrow()).alertedAt).toBeNull();
      await tick(MINUTE);
      expect(reports('MONEY_OUT_STOPPED_MISMATCH')).toHaveLength(1);
      expect((await world.prisma.moneyOutGate.findFirstOrThrow()).alertedAt).not.toBeNull();
    });

    it('a row that moves while its report is leaving is owed the new one', async () => {
      vi.spyOn(world.provider, 'balance').mockRejectedValue(new ProviderUnreachable('timeout'));
      const { id } = await queue(number(0));
      await tick();
      world.flushed.mockImplementationOnce(async () => {
        await crashed(id);
        return true;
      });
      await tick(2 * HOUR + MINUTE);
      expect(reports('DISBURSEMENT_LATE')).toHaveLength(1);
      expect((await row(id)).alertedAt).toBeNull();
      await tick(MINUTE);
      expect(reports('DISBURSEMENT_HELD')).toHaveLength(1);
    });

    it('every report about a row names it: late and never sent, a hook that throws, a status that cannot be written', async () => {
      const names = (errorCode: string) => reports(errorCode).map(([, context]) => (context as { disbursementId?: string }).disbursementId);
      const balance = vi.spyOn(world.provider, 'balance').mockRejectedValue(new ProviderUnreachable('timeout'));
      const late = await queue(number(0));
      await tick();
      await tick(2 * HOUR + MINUTE);
      expect(names('DISBURSEMENT_LATE')).toEqual([late.id]);
      balance.mockRestore();
      hooks.maySendThrows = true;
      await tick(MINUTE);
      expect(names('DISBURSEMENT_HOOK_FAILED')).toEqual([late.id]);
      hooks.maySendThrows = false;
      vi.spyOn(world.provider, 'status').mockRejectedValue(new Error('broken'));
      await tick(10 * MINUTE);
      await tick(MINUTE);
      expect(names('DISBURSEMENT_JOB_FAILED')[0]).toBe(late.id);
    });

    it('a missing gate reads as stopped, and is told', async () => {
      const gateRow = await world.prisma.moneyOutGate.findFirstOrThrow();
      await world.prisma.moneyOutGate.deleteMany();
      try {
        const { id } = await queue(number(0));
        await tick();
        await tick(MINUTE);
        expect(world.sent).not.toHaveBeenCalled();
        expect((await row(id)).status).toBe('QUEUED');
        expect(await gate()).toMatchObject({ stopped: true });
        expect(reports('MONEY_OUT_STOPPED_GATE_MISSING')).toHaveLength(1);
      } finally {
        await world.prisma.moneyOutGate.create({ data: { id: gateRow.id } });
      }
    });
  });

  it('criterion 21: no log line, report, journal line or raw holds a number; 30 days after its end, its last two digits', async () => {
    const lines: string[] = [];
    for (const level of ['log', 'warn', 'error', 'debug', 'verbose'] as const)
      vi.spyOn(Logger.prototype, level).mockImplementation((...args: unknown[]) => {
        lines.push(inspect(args, { depth: 8 }));
      });
    // The 305 one is asked last: it stops the gate again at each restart.
    const msisdns = [number(0), number(9), number(8), number(0), number(1), number(5)] as const;
    const [done, lost, bad, open, pieces, ceiling] = [
      await queue(msisdns[0]),
      await queue(msisdns[1]),
      await queue(msisdns[2]),
      await queue(msisdns[3]),
      await queue(msisdns[4]),
      await queue(msisdns[5]),
    ];
    hooks.allow = (id) => id !== open.id;
    await tick();
    for (let run = 0; run < 6; run++) {
      await world.restart(randomUUID(), 'go on');
      await tick(MINUTE);
    }
    hooks.settledThrows = true;
    await tick(MINUTE);
    hooks.settledThrows = false;
    await tick(10 * MINUTE);
    for (const id of [done.id, bad.id]) expect(['SUCCEEDED', 'FAILED']).toContain((await row(id)).status);
    expect((await row(lost.id)).status).toBe('UNKNOWN');
    expect((await row(open.id)).status).toBe('HELD');

    const everything = () =>
      Promise.all([world.prisma.auditEntry.findMany(), world.prisma.providerOperation.findMany({ where: { kind: 'DISBURSE' } })]).then(([journalLines, ops]) =>
        [lines.join('\n'), inspect(world.captured.mock.calls, { depth: 8 }), JSON.stringify(journalLines), JSON.stringify(ops)].join('\n'),
      );
    const text = await everything();
    expect(lines.length).toBeGreaterThan(5);
    for (const msisdn of msisdns) expect(text).not.toContain(msisdn);

    const settled = [done.id, bad.id];
    for (const id of settled) expect((await row(id)).msisdn).toMatch(/^6/);
    await tick(29 * DAY);
    for (const id of settled) expect((await row(id)).msisdn).toMatch(/^6/);
    await tick(2 * DAY);
    expect((await row(done.id)).msisdn).toBe(`*******${msisdns[0].slice(-2)}`);
    expect((await row(bad.id)).msisdn).toBe(`*******${msisdns[2].slice(-2)}`);
    // Open ones keep their whole number, however old.
    for (const [id, msisdn] of [[lost.id, msisdns[1]], [open.id, msisdns[3]], [ceiling.id, msisdns[5]]] as const) expect((await row(id)).msisdn).toBe(msisdn);
    // Asked again after the mask: whether it is the same number cannot be told any more, so it is refused.
    const asked = await row(done.id);
    await refusal(queue(msisdns[0], 14_000, { originId: asked.originId }), 'ORIGIN_ALREADY_QUEUED');
    for (const msisdn of msisdns) expect(await everything()).not.toContain(msisdn);
    expect((await row(ceiling.id)).status).toBe('QUEUED');
    expect((await row(pieces.id)).status).toBe('SUCCEEDED');
  });
});
