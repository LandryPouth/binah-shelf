import { randomUUID } from 'node:crypto';
import { vi } from 'vitest';
import { credit, debit } from '../src/ledger/public/index.js';
import { OrderPayments } from '../src/orders/public/index.js';
import { ShopSuspensionService } from '../src/shops/public/index.js';
import { READER_PASS } from './fixtures/cart-world.js';
import { payoutWorld } from './fixtures/payout-world.js';

/**
 * The 10:00 batch beside what moves the same shop at the same moment (story 08-06, criterion 14):
 * each time one transaction is held open on purpose, the other one is seen waiting (or not), and
 * both then finish: no deadlock, and the ledger right.
 */
describe('the 10:00 batch and the others at once (story 08-06)', () => {
  const world = payoutWorld('payouts-races-e2e-');
  const { shop, released, order, pass, send, payouts, available, inFlight, checkLedger } = world;

  beforeAll(() => world.start());
  beforeEach(() => world.reset());
  afterAll(async () => {
    await world.clear();
    await world.app.close();
  });

  /** A step held open: `reached` once it got there, `release` lets it go on. */
  function pause() {
    let arrived!: () => void;
    let release!: () => void;
    const reached = new Promise<void>((resolve) => (arrived = resolve));
    const go = new Promise<void>((resolve) => (release = resolve));
    return {
      reached,
      release,
      hold: async () => {
        arrived();
        await go;
      },
    };
  }

  /** The first batch stops after its last write (the ledger's), before its commit. */
  function holdBatch() {
    const step = pause();
    const post = world.ledger.post.bind(world.ledger);
    let held = false;
    vi.spyOn(world.ledger, 'post').mockImplementation(async (tx, entry) => {
      const posted = await post(tx, entry);
      if (entry.origin.kind === 'PAYOUT_QUEUED' && !held) {
        held = true;
        await step.hold();
      }
      return posted;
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

  type Tx = Parameters<Parameters<typeof world.prisma.$transaction>[0]>[0];
  /** A transaction of the test's own, stopped after `first`; `then` runs once released. */
  function session(first: (tx: Tx) => Promise<unknown>, then: (tx: Tx) => Promise<unknown> = async () => {}) {
    const step = pause();
    const done = world.prisma.$transaction(
      async (tx) => {
        await first(tx);
        await step.hold();
        await then(tx);
      },
      { timeout: 15_000 },
    );
    return { ...step, done };
  }

  const payable = async (label: string) => {
    const page = await shop(label);
    await released(page.id);
    return page;
  };
  /** Nothing failed anywhere: the batch reports what it cannot queue. */
  const noError = () => expect(world.captured.mock.calls).toEqual([]);
  /** Held at the send: 08-14's own alert, and nothing else. */
  const onlyHeld = () => expect(world.captured.mock.calls.map(([, context]) => context.errorCode)).toEqual(['DISBURSEMENT_HELD']);

  it('two batches of one shop: the second waits, then finds today’s payout', async () => {
    const page = await payable('two');
    const held = holdBatch();
    const first = pass();
    await held.reached;
    const second = pass();
    await waiting(1);
    held.release();
    await Promise.all([first, second]);
    expect(await payouts(page.id)).toHaveLength(1);
    expect(await world.prisma.disbursement.count()).toBe(1);
    noError();
    await checkLedger(page.id);
  });

  it('the room: a send committed while it is read is counted, never lost between two reads', async () => {
    const page = await payable('room');
    await pass();
    let sent = false;
    // The job sends right after the room's first read of the database, whatever it reads.
    const between = world.prisma.$extends({
      query: {
        $allOperations: async ({ args, query }) => {
          const answer: unknown = await query(args);
          if (!sent) {
            sent = true;
            await world.tick();
          }
          return answer;
        },
      },
    });
    const room = await world.doors.roomXaf(between as unknown as typeof world.prisma, new Date(), 900_000);
    expect(await world.prisma.providerOperation.count({ where: { disbursement: { originId: (await payouts(page.id))[0]!.id } } })).toBe(1);
    expect(room).toBe(886_000);
  });

  it('a suspension arriving during the batch waits; the payout queued then is held at the send', async () => {
    const page = await payable('suspend-during');
    const held = holdBatch();
    const batch = pass();
    await held.reached;
    const suspension = world.app.get(ShopSuspensionService).suspend(page.id, page.owner.id, 'Boutique à vérifier de près.');
    await waiting(1);
    held.release();
    await Promise.all([batch, suspension]);
    noError();
    await send();
    expect(world.sent).not.toHaveBeenCalled();
    expect((await payouts(page.id))[0]).toMatchObject({ status: 'HELD', reason: 'ORIGIN_REFUSED' });
    onlyHeld();
    await checkLedger(page.id);
  });

  it('a suspension before the batch’s first lock: the batch waits, then queues nothing', async () => {
    const page = await payable('suspend-before');
    const suspension = session((tx) => tx.store.update({ where: { id: page.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } }));
    await suspension.reached;
    const batch = pass();
    await waiting(1);
    suspension.release();
    await Promise.all([batch, suspension.done]);
    expect(await payouts(page.id)).toEqual([]);
    expect(await available(page.id)).toBe(14_000);
    noError();
  });

  it('a suspension queued between the batch’s two locks of the shop’s row: no deadlock', async () => {
    const page = await payable('suspend-between');
    // A third session shares the row (an order being paid): the batch's raise waits for it.
    const third = session((tx) => tx.$queryRaw`SELECT "id" FROM "Store" WHERE "id" = ${page.id}::uuid FOR SHARE`);
    await third.reached;
    const batch = pass();
    await waiting(1);
    const suspension = world.app.get(ShopSuspensionService).suspend(page.id, page.owner.id, 'Boutique à vérifier de près.');
    await waiting(2);
    third.release();
    await Promise.all([batch, suspension, third.done]);
    expect(await payouts(page.id)).toHaveLength(1);
    noError();
    await checkLedger(page.id);
  });

  it('a debt being booked (a refund after the release, 08-07) while the batch runs: the batch waits, then pays what is left', async () => {
    const page = await payable('debt');
    const owing = await order(page.id, { booksXaf: 3_000 });
    const refund = session(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Store" WHERE "id" = ${page.id}::uuid FOR SHARE`;
      await world.ledger.post(tx, {
        origin: { kind: 'REFUND_OWED', id: randomUUID() },
        lines: [debit('SHOP_AVAILABLE', 3_000, { storeId: page.id }), credit('REFUNDS_PENDING', 3_000, { orderId: owing.id })],
      });
    });
    await refund.reached;
    const batch = pass();
    await waiting(1);
    refund.release();
    await Promise.all([batch, refund.done]);
    expect((await payouts(page.id)).map((p) => p.amountXaf)).toEqual([11_000]);
    expect([await available(page.id), await inFlight(page.id)]).toEqual([0, 11_000]);
    noError();
  });

  it('a number change being written: the batch waits for the shop’s lock, then pays the new one', async () => {
    const page = await payable('change');
    const next = world.msisdn(0);
    // As every writer of a shop's numbers (08-05, `lockStore`): the shop's lock first, then its rows.
    // The rows come after the batch arrived: a batch holding the shop's row first would deadlock here.
    const change = session(
      (tx) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`payout-number:${page.id}`}))`,
      async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Store" WHERE "id" = ${page.id}::uuid FOR SHARE`;
        await tx.payoutNumber.updateMany({ where: { storeId: page.id, status: 'ACTIVE' }, data: { status: 'REPLACED', replacedAt: new Date() } });
        const confirmedAt = new Date(Date.now() - 73 * 3_600_000);
        await tx.payoutNumber.create({
          data: { storeId: page.id, operator: 'MTN', msisdn: next, status: 'ACTIVE', change: true, codeVerifiedAt: confirmedAt, holderCheckedAt: confirmedAt, confirmedByShopAt: confirmedAt, confirmedAt, activeFrom: new Date(Date.now() - 1_000) },
        });
      },
    );
    await change.reached;
    const batch = pass();
    await waiting(1);
    change.release();
    await Promise.all([batch, change.done]);
    expect((await payouts(page.id))[0]!.disbursement.msisdn).toBe(next);
    noError();
  });

  it('a change cancelled during the batch waits for it; the old number is paid', async () => {
    const page = await payable('cancel');
    const change = await world.confirmed(page.id, world.msisdn(0), { status: 'SCHEDULED', change: true, activeFrom: new Date(Date.now() + 48 * 3_600_000) });
    const held = holdBatch();
    const batch = pass();
    await held.reached;
    const cancel = world.cart
      .http()
      .post(`/v1/seller/payout-number/${change.id}/cancel`)
      .set('Cookie', page.owner.cookie)
      .then((response) => response.status);
    await waiting(1);
    held.release();
    const [, status] = await Promise.all([batch, cancel]);
    expect(status).toBeLessThan(300);
    await send();
    expect(world.sent.mock.calls.map(([request]) => request.msisdn)).toEqual([page.msisdn]);
    noError();
    await checkLedger(page.id);
  });

  it('the owner’s account deleted during the batch waits for it; the payout queued is held at the send', async () => {
    const page = await payable('delete');
    const held = holdBatch();
    const batch = pass();
    await held.reached;
    const deletion = world.cart
      .http()
      .delete('/v1/me')
      .set('Cookie', page.owner.cookie)
      .send({ confirmation: 'SUPPRIMER', current: READER_PASS })
      .then((response) => response.status);
    await waiting(1);
    held.release();
    const [, status] = await Promise.all([batch, deletion]);
    expect(status).toBe(204);
    noError();
    await send();
    expect(world.sent).not.toHaveBeenCalled();
    expect((await payouts(page.id))[0]).toMatchObject({ status: 'HELD', reason: 'ORIGIN_REFUSED' });
    onlyHeld();
    await checkLedger(page.id);
  });

  it('a release during the batch does not wait; its money leaves the next day', async () => {
    const page = await payable('release');
    const late = await order(page.id, { booksXaf: 2_000 });
    const held = holdBatch();
    const batch = pass();
    await held.reached;
    await late.release();
    held.release();
    await batch;
    expect((await payouts(page.id)).map((p) => p.amountXaf)).toEqual([14_000]);
    expect([await available(page.id), await inFlight(page.id)]).toEqual([2_000, 14_000]);
    noError();
    await checkLedger(page.id);
  });

  it('a checkout and a payment settled during the batch wait for it, and go through', async () => {
    const page = await payable('checkout');
    const { cart } = world;
    const buy = async (label: string) => {
      const reader = await cart.reader(label);
      const copy = await cart.copy(page.id, 2, 4_500);
      await cart.http().put(`/v1/cart/items/${copy.id}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
      return reader;
    };
    const settledReader = await buy('race-settled');
    const { body } = await cart.orderPickup(settledReader.cookie).expect(201);
    const { id: orderId } = await world.prisma.order.findUniqueOrThrow({ where: { ref: body.ref as string }, select: { id: true } });
    const reader = await buy('race-checkout');
    const held = holdBatch();
    const batch = pass();
    await held.reached;
    const checkout = cart.orderPickup(reader.cookie).then((response) => response.status);
    await waiting(1);
    const settlement = world.app.get(OrderPayments).markPaid(orderId);
    await waiting(2);
    held.release();
    const [, status, paid] = await Promise.all([batch, checkout, settlement]);
    expect(status).toBe(201);
    expect(paid.ok).toBe(true);
    noError();
    expect(await payouts(page.id)).toHaveLength(1);
  });

  it('08-14’s cancel before the job’s first step: the job passes the row by, and the money comes back once', async () => {
    const page = await payable('cancel-first');
    await pass();
    const [payout] = await payouts(page.id);
    const cancel = session((tx) => world.doors.cancel(tx, payout!.disbursementId));
    await cancel.reached;
    await world.tick();
    cancel.release();
    await cancel.done;
    await world.tick();
    expect(world.sent).not.toHaveBeenCalled();
    expect((await payouts(page.id))[0]).toMatchObject({ status: 'FAILED', reason: 'CANCELLED' });
    expect([await available(page.id), await inFlight(page.id)]).toEqual([14_000, 0]);
    await checkLedger(page.id);
  });

  it('08-14’s cancel during the job’s first step waits, then is refused: the payout is sent once', async () => {
    const page = await payable('cancel-late');
    await pass();
    const [payout] = await payouts(page.id);
    const step = pause();
    const maySend = world.hook.maySend.bind(world.hook);
    vi.spyOn(world.hook, 'maySend').mockImplementationOnce(async (tx, request) => {
      await step.hold();
      return maySend(tx, request);
    });
    const job = world.tick();
    await step.reached;
    const cancel = world.prisma.$transaction((tx) => world.doors.cancel(tx, payout!.disbursementId)).then(
      () => 'cancelled',
      (error: Error) => error.message,
    );
    await waiting(1);
    step.release();
    const [, answer] = await Promise.all([job, cancel]);
    expect(answer).toMatch(/NOT_CANCELLABLE/);
    await send();
    expect(world.sent).toHaveBeenCalledTimes(1);
    expect((await payouts(page.id))[0]).toMatchObject({ status: 'PAID', paidXaf: 14_000 });
    await checkLedger(page.id);
  });

});
