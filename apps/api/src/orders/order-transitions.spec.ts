import { OrderStatus } from '../generated/prisma/enums.js';
import { canMove, ORDER_TRANSITIONS, transition } from './order-transitions.js';

describe('the order status machine of epic 07 (story 07-01)', () => {
  it('has the shared statuses and a French label for each (packages/shared)', async () => {
    // A variable specifier: the API's build never compiles packages/shared.
    const specifier = '@binah/shared';
    const { ORDER_STATUS_LABELS, ORDER_STATUSES } = (await import(specifier)) as { ORDER_STATUS_LABELS: Record<string, string>; ORDER_STATUSES: readonly string[] };
    expect(Object.values(OrderStatus).sort()).toEqual([...ORDER_STATUSES].sort());
    for (const status of ORDER_STATUSES) expect(ORDER_STATUS_LABELS[status]).toMatch(/\S/);
  }, 20_000);

  it('allows exactly the moves of the epic', () => {
    const allowed = Object.values(OrderStatus).flatMap((from) => Object.values(OrderStatus).filter((to) => canMove(from, to)).map((to) => `${from}→${to}`));
    expect(allowed.sort()).toEqual(
      ['PENDING_PAYMENT→PAYMENT_EXPIRED', 'PENDING_PAYMENT→CANCELLED', 'PENDING_PAYMENT→PAID', 'PAID→ACCEPTED', 'ACCEPTED→READY_FOR_HANDOVER', 'READY_FOR_HANDOVER→HANDED_OVER'].sort(),
    );
    // The ends move nowhere (story 09-01: the handover is the last step; disputes come later in epic 09).
    for (const end of ['PAYMENT_EXPIRED', 'CANCELLED', 'HANDED_OVER'] as const) expect(ORDER_TRANSITIONS[end]).toEqual([]);
  });

  /** A transaction that records the calls and answers `count` for the conditional update. */
  function fakeTx(count: number) {
    const calls: Array<[string, unknown]> = [];
    const tx = {
      order: { updateMany: (args: unknown) => (calls.push(['order.updateMany', args]), Promise.resolve({ count })) },
      orderStatusHistory: { create: (args: unknown) => (calls.push(['history.create', args]), Promise.resolve({})) },
    };
    return { tx: tx as never, calls };
  }

  it('moves with a conditional update on the current status, then writes the history row', async () => {
    const now = new Date('2026-12-07T10:00:00Z');
    const { tx, calls } = fakeTx(1);
    expect(await transition(tx, { id: 'o1', status: 'PENDING_PAYMENT' }, 'CANCELLED', 'u1', now)).toBe(true);
    expect(calls).toEqual([
      ['order.updateMany', { where: { id: 'o1', status: 'PENDING_PAYMENT' }, data: { status: 'CANCELLED' } }],
      ['history.create', { data: { orderId: 'o1', from: 'PENDING_PAYMENT', to: 'CANCELLED', at: now, actorId: 'u1' } }],
    ]);
  });

  it('answers false and writes no history when another transaction moved it first', async () => {
    const { tx, calls } = fakeTx(0);
    expect(await transition(tx, { id: 'o1', status: 'PENDING_PAYMENT' }, 'PAID', null, new Date())).toBe(false);
    expect(calls.map(([name]) => name)).toEqual(['order.updateMany']);
  });

  it('refuses a move the machine does not have, before touching the database', async () => {
    const { tx, calls } = fakeTx(1);
    await expect(transition(tx, { id: 'o1', status: 'CANCELLED' }, 'PAID', null, new Date())).rejects.toThrow(RangeError);
    await expect(transition(tx, { id: 'o1', status: 'PENDING_PAYMENT' }, 'READY_FOR_HANDOVER', null, new Date())).rejects.toThrow(RangeError);
    expect(calls).toEqual([]);
  });
});
