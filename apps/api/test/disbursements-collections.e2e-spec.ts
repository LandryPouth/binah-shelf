import { PaymentPoller } from '../src/payments/public/index.js';
import { cartWorld } from './fixtures/cart-world.js';
import { disbursementWorld, MINUTE } from './fixtures/disbursement-world.js';
import { expectLedger, forgetLedger } from './fixtures/ledger-world.js';

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'disbursement-e2e-';

/**
 * Collections and payouts side by side (story 08-14, criterion 18): each job reads and changes its
 * own operations only. And a 600 on a payout that repeats a reader's collection (spec, edge cases).
 */
describe('collections and payouts at the same time (story 08-14)', () => {
  const world = disbursementWorld();
  const { number, queue, tick, drive, row, operations } = world;
  const cart = cartWorld(PREFIX, () => world.app, () => world.prisma);
  let poller: PaymentPoller;
  let shop: { id: string };

  beforeAll(async () => {
    await world.start();
    poller = world.app.get(PaymentPoller);
    shop = await cart.shop('Page 237');
  });
  beforeEach(() => world.reset());
  afterAll(async () => {
    await world.clear();
    const mine = { order: { store: { slug: { startsWith: PREFIX } } } };
    const orders = await world.prisma.order.findMany({ where: mine.order, select: { id: true } });
    // The ledger refuses a DELETE: its rows go first, with its triggers off (story 08-04).
    await forgetLedger(world.prisma, orders.map((order) => order.id));
    await world.prisma.providerOperation.deleteMany({ where: { intent: mine } });
    await world.prisma.paymentIntent.deleteMany({ where: mine });
    await world.prisma.auditEntry.deleteMany({ where: { subjectType: 'Order', subjectId: { in: orders.map((order) => order.id) } } });
    await cart.cleanUp([]);
    await world.app.close();
  });

  /** A reader's order of 14 000 F awaiting payment, and « Payer » with each number in turn. */
  async function reader(label: string) {
    const account = await cart.reader(label);
    const copy = await cart.copy(shop.id, 2, 7_000);
    await cart.http().put(`/v1/cart/items/${copy.id}`).set('Cookie', account.cookie).send({ quantity: 2 }).expect(200);
    const { body } = await cart.orderPickup(account.cookie).expect(201);
    const { id } = await world.prisma.order.findUniqueOrThrow({ where: { ref: body.ref }, select: { id: true } });
    const pay = (msisdn: string) => cart.http().post(`/v1/orders/${body.ref}/payments`).set('Cookie', account.cookie).send({ operator: 'MTN', msisdn }).expect(202);
    const collections = () => world.prisma.providerOperation.findMany({ where: { intent: { orderId: id } }, orderBy: { createdAt: 'asc' } });
    /** What the reader was asked for: the books and their fee (story 08-03). */
    const asked = async () => (await world.prisma.paymentIntent.findFirstOrThrow({ where: { orderId: id }, select: { amountXaf: true } })).amountXaf;
    return { pay, collections, asked };
  }
  const readPayments = (ms: number) => poller.poll(() => new Date(Date.now() + ms));
  const DUPLICATE = { ETAT: 600, codeInterpretation: 'DOUBLON_OPERATION_PROBABLE' };

  it('criterion 18: the payment job reads and changes no payout, the payout job no collection', async () => {
    const { pay, collections } = await reader('side-by-side');
    await pay(number(0));
    const payout = await queue(number(4));
    await tick();
    const [collectionBefore, payoutBefore] = [await collections(), await operations(payout.id)];
    expect(payoutBefore).toMatchObject([{ state: 'ACCEPTED', kind: 'DISBURSE' }]);

    // Both due: the payment job reads the collection alone.
    await readPayments(6_000);
    expect((await collections())[0]?.attempts).toBe(1);
    expect(await operations(payout.id)).toEqual(payoutBefore);
    // And the payout job the payout alone.
    const collectionRead = await collections();
    await tick(MINUTE);
    expect((await operations(payout.id))[0]?.attempts).toBe(1);
    expect(await collections()).toEqual(collectionRead);
    expect(collectionBefore).toHaveLength(1);
  });

  it('criterion 18: a stale call is given up by its own job only', async () => {
    const { pay, collections } = await reader('stale');
    await pay(number(0));
    const payout = await queue(number(4));
    await tick();
    const old = new Date(Date.now() - 10 * MINUTE);
    await world.prisma.providerOperation.updateMany({ where: { id: { in: [(await collections())[0]!.id, (await operations(payout.id))[0]!.id] } }, data: { state: 'SENDING', createdAt: old, idoper: null, nextPollAt: null } });

    await readPayments(0);
    expect(await collections()).toMatchObject([{ state: 'UNKNOWN' }]);
    expect(await operations(payout.id)).toMatchObject([{ state: 'SENDING' }]);

    await world.prisma.providerOperation.updateMany({ where: { id: (await collections())[0]!.id }, data: { state: 'SENDING' } });
    await tick();
    expect(await operations(payout.id)).toMatchObject([{ state: 'UNKNOWN' }]);
    expect(await collections()).toMatchObject([{ state: 'SENDING' }]);
  });

  it('a refund equal to a collection just received: its 600 is explained, and it is sent 15 min later', async () => {
    const { pay, asked } = await reader('refunded');
    const msisdn = number(0);
    await pay(msisdn);
    await readPayments(6_000);
    await readPayments(12_000);
    world.answers(DUPLICATE);
    const refund = await queue(msisdn, await asked(), { kind: 'REFUND' });
    await tick();
    expect(await operations(refund.id)).toMatchObject([{ state: 'CANCELLED' }]);
    expect((await row(refund.id)).status).toBe('QUEUED');
    expect((await world.gate()).stopped).toBe(false);
    await tick(16 * MINUTE);
    expect(await drive(refund.id)).toBe('SUCCEEDED');
  });

  it('a collection asked since with no IDOPER explains nothing: an older try’s number is not known', async () => {
    const { pay, collections, asked } = await reader('older-try');
    // Accepted then refused on the phone, then a second try on another number, refused without an IDOPER.
    await pay(number(3));
    await readPayments(6_000);
    await readPayments(12_000);
    const second = number(6);
    await pay(second);
    expect((await collections()).map(({ state, idoper }) => [state, idoper === null])).toEqual([['CANCELLED', false], ['CANCELLED', true]]);

    world.answers(DUPLICATE);
    const refund = await queue(second, await asked(), { kind: 'REFUND' });
    await tick();
    expect((await row(refund.id)).status).toBe('UNKNOWN');
    expect(await world.gate()).toMatchObject({ stopped: true, stopCode: 'UNKNOWN_ANSWER' });
  });

  // Story 08-04: kept last, so it reads what every test above left.
  it('the payouts change nothing in the ledger of the orders of this file', async () => {
    const orders = await world.prisma.order.findMany({ where: { store: { slug: { startsWith: PREFIX } } }, select: { id: true } });
    expect((await expectLedger(world.prisma, orders.map((order) => order.id))).successes).toBeGreaterThan(0);
  });
});
