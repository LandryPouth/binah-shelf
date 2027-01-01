import * as Sentry from '@sentry/node';
import { randomUUID } from 'node:crypto';
import { vi } from 'vitest';
import { SentryErrorReporter } from '../src/common/reporting/error-reporter.js';
import { sentryNodeOptions } from '../src/common/reporting/sentry-options.js';
import { DisbursementBook, OperationBook } from '../src/payments/public/index.js';
import { DAY, disbursementWorld, MINUTE } from './fixtures/disbursement-world.js';

/**
 * The alerts of the money going out as Sentry really gets them (story 08-14, review round 3): the
 * real SDK, the API's own options and reporter, and a transport that keeps each event instead of
 * sending it. Nothing leaves the process. With the reporter replaced by a fake, as in the other
 * files, the SDK dropped most alerts and every test stayed green.
 */
type Sent = { fingerprint?: string[]; tags: { errorCode?: string; operationId?: string; disbursementId?: string; step?: string } };

/** A database error as the job gets one: its type and code, whatever it says. */
class DbError extends Error {
  code = 'P2010';
  override name = 'PrismaClientKnownRequestError';
}

describe('the alerts of the money going out, through the real Sentry SDK (story 08-14)', () => {
  const world = disbursementWorld();
  const { number, queue, tick, hooks } = world;
  /** The reporter's own time, apart from the job's: it moves only when a test says so. */
  let elapsed = 0;
  let real: SentryErrorReporter;
  let events: Sent[] = [];
  let book: DisbursementBook;

  beforeAll(async () => {
    const options = sentryNodeOptions({ SENTRY_DSN: 'https://key@o0.ingest.sentry.io/1', NODE_ENV: 'production' });
    Sentry.init({
      ...options!,
      // The SDK's own transport and its buffer, the network replaced.
      transport: (transportOptions) =>
        Sentry.createTransport(transportOptions, async ({ body }) => {
          for (const line of String(Buffer.from(body)).split('\n')) {
            if (!line.startsWith('{')) continue;
            const item = JSON.parse(line) as { exception?: unknown };
            if (item.exception) events.push(item as unknown as Sent);
          }
          return { statusCode: 200 };
        }),
    });
    await world.start();
    book = world.app.get(DisbursementBook);
  });
  beforeEach(async () => {
    await world.reset();
    await Sentry.flush(2_000);
    events = [];
    elapsed = 0;
    real = new SentryErrorReporter(() => elapsed);
    world.captured.mockImplementation((error, context) => real.capture(error, context as Parameters<SentryErrorReporter['capture']>[1]));
    world.flushed.mockImplementation((timeoutMs) => real.flush(timeoutMs));
  });
  afterAll(async () => {
    await world.clear();
    await world.app.close();
    await Sentry.close(2_000);
  });

  async function received(errorCode: string): Promise<Sent[]> {
    await Sentry.flush(5_000);
    return events.filter((event) => event.tags.errorCode === errorCode);
  }
  const named = (sent: Sent[]) => sent.map((event) => event.tags.disbursementId);
  /** `runs` of the job, 15 s apart, for the job and for the reporter. */
  async function every15s(runs: number) {
    for (let run = 0; run < runs; run++) {
      elapsed += 15_000;
      await tick(15_000);
    }
  }

  it('a 307, restarted, a 307, restarted, a 307: three stops received, each naming the payout', async () => {
    const { id } = await queue(number(7));
    await tick();
    for (let again = 0; again < 2; again++) {
      await world.restart(randomUUID(), 'topped up');
      await tick(MINUTE);
    }
    expect(await world.journal('MONEY_OUT_STOPPED')).toHaveLength(3);
    const sent = await received('MONEY_OUT_STOPPED_BALANCE');
    expect(named(sent)).toEqual([id, id, id]);
    expect(sent[0]!.fingerprint).toEqual(['PaymentOperationProblem', 'MONEY_OUT_STOPPED_BALANCE', id]);
  });

  it('a BALANCE stop, then a CEILING stop and two daily reminders: every one received', async () => {
    await book.stopGate('BALANCE', world.clock);
    await tick();
    await world.restart(randomUUID(), 'topped up');
    await tick(MINUTE);
    await book.stopGate('CEILING', world.clock);
    await tick(MINUTE);
    await tick(DAY + MINUTE);
    await tick(DAY + MINUTE);
    expect(await received('MONEY_OUT_STOPPED_BALANCE')).toHaveLength(1);
    expect(await received('MONEY_OUT_STOPPED_CEILING')).toHaveLength(3);
  });

  it('three payouts held in one run: three received, each named, apart for Sentry', async () => {
    hooks.allow = () => false;
    const ids = [(await queue(number(0))).id, (await queue(number(0))).id, (await queue(number(0))).id];
    await tick();
    const sent = await received('DISBURSEMENT_HELD');
    expect(named(sent).sort()).toEqual([...ids].sort());
    expect(new Set(sent.map((event) => JSON.stringify(event.fingerprint))).size).toBe(3);
  });

  it('two payouts unknown after 24 h, over three days: each one named, every report received', async () => {
    const ids = [(await queue(number(4))).id, (await queue(number(4))).id];
    await tick();
    vi.spyOn(world.provider, 'status').mockImplementation(async () => ({ kind: 'pending' }));
    for (let day = 0; day < 3; day++) await tick(DAY + MINUTE);
    const sent = await received('DISBURSEMENT_UNKNOWN');
    expect(sent).toHaveLength(world.reports('DISBURSEMENT_UNKNOWN').length);
    for (const id of ids) expect(named(sent).filter((name) => name === id).length, id).toBeGreaterThanOrEqual(2);
  });

  it('story 08-01’s alerts too: two of them from one line, both received, and the same one again', async () => {
    const operations = world.app.get(OperationBook);
    const [first, second] = [randomUUID(), randomUUID()];
    for (const id of [first, second, second]) operations.alert(id, 'PAYMENT_SENDING_STALE');
    // Sorted: the SDK does not promise to deliver in the order captured.
    expect((await received('PAYMENT_SENDING_STALE')).map((event) => event.tags.operationId).sort()).toEqual([first, second, second].sort());
  });

  it('a step that fails 40 runs in a row: one event, and one more only after 15 min', async () => {
    vi.spyOn(book, 'maskNumbers').mockImplementation(async () => {
      throw new DbError('refused');
    });
    await every15s(40);
    expect(world.reports('DISBURSEMENT_JOB_FAILED')).toHaveLength(40);
    expect(await received('DISBURSEMENT_JOB_FAILED')).toMatchObject([{ tags: { step: 'masking' } }]);
    // The first left at the 1st run: the 61st is 15 min after it.
    await every15s(20);
    expect(await received('DISBURSEMENT_JOB_FAILED')).toHaveLength(1);
    await every15s(1);
    expect(await received('DISBURSEMENT_JOB_FAILED')).toHaveLength(2);
  });

  it('two failures that take turns: one event each', async () => {
    let run = 0;
    vi.spyOn(book, 'maskNumbers').mockImplementation(async () => {
      throw run++ % 2 ? new RangeError('one') : new TypeError('the other');
    });
    await every15s(40);
    expect(await received('DISBURSEMENT_JOB_FAILED')).toHaveLength(2);
  });

  it('two steps that fail the same way are two issues for Sentry, and both received', async () => {
    const refused = async (): Promise<never> => {
      throw new DbError('refused');
    };
    vi.spyOn(book, 'maskNumbers').mockImplementation(refused);
    vi.spyOn(book, 'remind').mockImplementation(refused);
    await every15s(3);
    const sent = await received('DISBURSEMENT_JOB_FAILED');
    expect(sent.map((event) => event.tags.step).sort()).toEqual(['masking', 'reminders']);
    expect(new Set(sent.map((event) => JSON.stringify(event.fingerprint))).size).toBe(2);
  });

  it('a send that throws and cannot be set aside either ends the run: the row is not picked again at once', async () => {
    hooks.maySendThrows = true;
    // Should the run go round all the same, the 6th try lets the row go: the loop ends, the test fails.
    hooks.during = async () => {
      if (hooks.asked.length > 5) {
        hooks.maySendThrows = false;
        hooks.allow = () => false;
      }
    };
    await queue(number(0));
    vi.spyOn(world.prisma.disbursement, 'updateMany').mockRejectedValue(new DbError('the database refuses writes'));
    await tick();
    expect(hooks.asked).toHaveLength(1);
    expect(world.reports('DISBURSEMENT_HOOK_FAILED')).toHaveLength(1);
    expect(await received('DISBURSEMENT_HOOK_FAILED')).toHaveLength(1);
    expect(world.sent).not.toHaveBeenCalled();
  });

  it('101 held at once: more than the SDK’s own buffer of 64, and all received', async () => {
    const now = new Date();
    await world.prisma.disbursement.createMany({
      data: Array.from({ length: 101 }, (_, index) => ({ kind: 'SHOP' as const, originId: randomUUID(), operator: 'MTN' as const, msisdn: '671731400', amountXaf: 1_000, status: 'HELD' as const, reason: 'ORIGIN_REFUSED', nextStepAt: now, triesFrom: now, createdAt: new Date(now.getTime() - (101 - index) * 1_000) })),
    });
    await tick();
    await tick(MINUTE);
    expect(new Set(named(await received('DISBURSEMENT_HELD'))).size).toBe(101);
  });
});
