import { expect } from 'vitest';
import type { PrismaService } from '../../src/prisma/prisma.service.js';

/*
 * The ledger as the e2e files check and clean it (story 08-04). `expectLedger` works the balances out
 * again from the orders and the payments alone: it imports nothing from `ledger`, `payments` nor
 * `pricing`, so a mistake there is not repeated here. 08-13 and 08-06 added their term; 08-07 adds its own.
 */

const PAYOUT_KINDS = ['PAYOUT_QUEUED', 'PAYOUT_SETTLED', 'PAYOUT_RETURNED'] as const;

/**
 * The payouts of these shops (story 08-06) and what the ledger says of them, worked out from the
 * payouts, their disbursements and MMGate's confirmed parts: one « queued » each, then « settled » and
 * « returned » as 08-14 ended it, all under the disbursement's id. Pass every order of a shop that was
 * paid: a payout takes the shop's money whatever order it came from.
 */
async function payoutTerm(prisma: PrismaService, storeIds: string[]) {
  const payouts = await prisma.payout.findMany({ where: { storeId: { in: storeIds } }, include: { disbursement: { include: { operations: true } } } });
  // Any payout entry touching these shops, whatever it names: a wrong origin shows.
  const transactions = await prisma.ledgerTransaction.findMany({
    where: { originKind: { in: [...PAYOUT_KINDS] }, OR: [{ originId: { in: payouts.map((p) => p.disbursementId) } }, { entries: { some: { storeId: { in: storeIds } } } }] },
    include: { entries: true },
  });
  const expected: string[] = [];
  const settled = new Map<string, number>();
  const queued = new Map<string, number>();
  const returned = new Map<string, number>();
  const inFlight = new Map<string, number>();
  const add = (map: Map<string, number>, key: string, value: number) => map.set(key, (map.get(key) ?? 0) + value);
  for (const payout of payouts) {
    const { disbursement, storeId, amountXaf } = payout;
    expect(disbursement, `payout ${payout.id} is a shop’s disbursement of its amount`).toMatchObject({ kind: 'SHOP', originId: payout.id, amountXaf });
    const confirmed = disbursement.operations.reduce((sum, o) => sum + (o.state === 'SUCCEEDED' ? o.amountXaf! : 0), 0);
    const ended = payout.status === 'PAID' || payout.status === 'FAILED';
    if (ended) expect(disbursement.status, `payout ${payout.id} says what 08-14 said`).toBe(payout.status === 'PAID' ? 'SUCCEEDED' : 'FAILED');
    else expect(['QUEUED', 'IN_PROGRESS', 'HELD', 'UNKNOWN'], `payout ${payout.id} is not ended`).toContain(disbursement.status);
    expect(payout.paidXaf, `payout ${payout.id} paid what was confirmed`).toBe(ended ? confirmed : 0);
    const line = (kind: string, ...lines: string[]) => expected.push(`${kind} ${disbursement.id} ${lines.sort().join(' ')}`);
    line('PAYOUT_QUEUED', `SHOP_AVAILABLE:${amountXaf}:${storeId}`, `PAYOUT_IN_FLIGHT:${-amountXaf}:${storeId}`);
    add(queued, storeId, amountXaf);
    if (!ended) add(inFlight, storeId, amountXaf);
    if (ended && confirmed > 0) {
      line('PAYOUT_SETTLED', `PAYOUT_IN_FLIGHT:${confirmed}:${storeId}`, `PROVIDER_CASH:${-confirmed}:-`);
      add(settled, storeId, confirmed);
    }
    if (ended && amountXaf - confirmed > 0) {
      line('PAYOUT_RETURNED', `PAYOUT_IN_FLIGHT:${amountXaf - confirmed}:${storeId}`, `SHOP_AVAILABLE:${-(amountXaf - confirmed)}:${storeId}`);
      add(returned, storeId, amountXaf - confirmed);
    }
  }
  const booked = transactions.map((t) => `${t.originKind} ${t.originId} ${t.entries.map((e) => `${e.account}:${e.amountXaf}:${e.storeId ?? '-'}`).sort().join(' ')}`);
  expect(booked.sort(), 'the payouts’ entries').toEqual(expected.sort());
  return { transactions, settled, queued, returned, inFlight };
}

/** A fee's part going with `refunded` F of `books` F, half up, in integers: this file's own (08-13). */
const partOf = (fee: number, refunded: number, books: number) => (books === 0 ? 0 : Math.floor((2 * fee * refunded + books) / (2 * books)));

/** The transactions about these orders: their collections, their release, and any line naming one of them. */
async function transactionsOf(db: Pick<PrismaService, 'ledgerTransaction' | 'providerOperation'>, orderIds: string[]) {
  const operations = await db.providerOperation.findMany({ where: { intent: { orderId: { in: orderIds } } }, select: { id: true } });
  return db.ledgerTransaction.findMany({
    where: {
      OR: [
        { originKind: 'COLLECTION', originId: { in: operations.map((o) => o.id) } },
        { originKind: 'ESCROW_RELEASE', originId: { in: orderIds } },
        { entries: { some: { orderId: { in: orderIds } } } },
      ],
    },
    include: { entries: true },
  });
}

/**
 * The ledger of `orderIds` is what their orders and payments say: every success booked once, held for
 * its order when it paid it, set aside otherwise, and nothing else. Answers how many successful
 * collections it checked, so a caller can see it checked some.
 */
export async function expectLedger(prisma: PrismaService, orderIds: string[]): Promise<{ successes: number }> {
  const orders = await prisma.order.findMany({ where: { id: { in: orderIds } }, select: { id: true, storeId: true, booksXaf: true, deliveryFeeXaf: true, buyerFeeXaf: true, shopFeeXaf: true } });
  expect(orders.length, 'every order to check exists').toBe(new Set(orderIds).size);
  const collections = await prisma.providerOperation.findMany({
    where: { kind: 'COLLECT', state: 'SUCCEEDED', intent: { orderId: { in: orderIds } } },
    select: { id: true, orderOutcome: true, intent: { select: { orderId: true, amountXaf: true } } },
  });
  // Every collection has its intent; money going out has none (story 08-14, a CHECK).
  const successes = collections.map((collection) => ({ ...collection, intent: collection.intent! }));
  const escrows = await prisma.orderEscrow.findMany({ where: { orderId: { in: orderIds } } });
  const transactions = await transactionsOf(prisma, orderIds);
  const released = orders.filter((order) => escrows.some((escrow) => escrow.orderId === order.id && escrow.closedAs === 'RELEASED'));
  const storeOf = new Map(orders.map((order) => [order.id, order.storeId]));
  // Story 08-13: what a refund booked for an order (08-07 will write it; a test of the release writes
  // it as 08-07 will) takes from its escrow: the books and their part of each fee.
  const refunds = new Map(
    orders.map((order) => {
      const escrow = escrows.find((e) => e.orderId === order.id);
      const books = escrow?.refundBookedAt ? escrow.refundedBooksXaf : 0;
      return [order.id, { books, buyer: partOf(order.buyerFeeXaf, books, order.booksXaf), shop: partOf(order.shopFeeXaf, books, order.booksXaf) }];
    }),
  );
  const refundedOrders = orders.filter((order) => refunds.get(order.id)!.books > 0).map((order) => order.id);

  // Every transaction: balanced, whole, and from something that happened.
  for (const transaction of transactions) {
    const label = `${transaction.originKind} ${transaction.originId}`;
    expect(transaction.entries.reduce((sum, e) => sum + e.amountXaf, 0n), `${label} sums to 0`).toBe(0n);
    expect(transaction.entries.length, `${label} has its lines`).toBe(transaction.lineCount);
    // A refund's id names no table yet (08-07): its lines must name orders with a refund booked.
    const ofRefund = transaction.originKind === 'REFUND_OWED' && transaction.entries.every((e) => e.orderId !== null && refundedOrders.includes(e.orderId));
    const origins =
      transaction.originKind === 'COLLECTION' ? successes.map((s) => s.id) : transaction.originKind === 'ESCROW_RELEASE' ? released.map((o) => o.id) : ofRefund ? [transaction.originId] : [];
    expect(origins, `${label} has its origin`).toContain(transaction.originId);
  }

  const payouts = await payoutTerm(prisma, [...new Set(orders.map((o) => o.storeId))]);
  const lines = [...transactions, ...payouts.transactions].flatMap((t) => t.entries.map((e) => ({ origin: t.originId, account: e.account as string, amount: Number(e.amountXaf), orderId: e.orderId, storeId: e.storeId })));
  const sum = (keep: (line: (typeof lines)[number]) => boolean) => lines.filter(keep).reduce((total, line) => total + line.amount, 0);

  // Every success has exactly one, for the amount asked.
  for (const success of successes) {
    const { orderId, amountXaf } = success.intent;
    expect(transactions.filter((t) => t.originKind === 'COLLECTION' && t.originId === success.id), `operation ${success.id} is booked once`).toHaveLength(1);
    const booked = lines.filter((line) => line.origin === success.id).map(({ account, amount, orderId: of, storeId }) => ({ account, amount, orderId: of, storeId }));
    const expected =
      success.orderOutcome === 'PAID'
        ? { account: 'ESCROW_HELD', amount: -amountXaf, orderId, storeId: storeOf.get(orderId)! }
        : { account: 'SUSPENSE', amount: -amountXaf, orderId, storeId: null };
    expect(booked.sort((a, b) => a.account.localeCompare(b.account)), `operation ${success.id} (${success.orderOutcome})`).toEqual(
      [{ account: 'PROVIDER_CASH', amount: amountXaf, orderId: null, storeId: null }, expected].sort((a, b) => a.account.localeCompare(b.account)),
    );
  }

  // The balances, worked out again.
  const total = (map: Map<string, number>) => [...map.values()].reduce((a, b) => a + b, 0);
  expect(sum((l) => l.account === 'PROVIDER_CASH'), 'cash = every success less the payouts confirmed').toBe(successes.reduce((sum, s) => sum + s.intent.amountXaf, 0) - total(payouts.settled));
  for (const order of orders) {
    const paid = successes.filter((s) => s.intent.orderId === order.id && s.orderOutcome === 'PAID');
    const other = successes.filter((s) => s.intent.orderId === order.id && s.orderOutcome !== 'PAID');
    const open = !released.includes(order);
    const back = refunds.get(order.id)!;
    expect(0 - sum((l) => l.account === 'ESCROW_HELD' && l.orderId === order.id), `held for order ${order.id}`).toBe(
      open ? paid.reduce((total, s) => total + s.intent.amountXaf, 0) - back.books - back.buyer : 0,
    );
    expect(0 - sum((l) => l.account === 'REFUNDS_PENDING' && l.orderId === order.id), `to be refunded for order ${order.id}`).toBe(back.books + back.buyer);
    expect(transactions.filter((t) => t.originKind === 'ESCROW_RELEASE' && t.originId === order.id), `order ${order.id} released once or not at all`).toHaveLength(open ? 0 : 1);
    expect(0 - sum((l) => l.account === 'SUSPENSE' && l.orderId === order.id), `set aside for order ${order.id}`).toBe(other.reduce((total, s) => total + s.intent.amountXaf, 0));
  }
  for (const storeId of new Set(orders.map((o) => o.storeId))) {
    const share = released
      .filter((o) => o.storeId === storeId)
      .reduce((total, o) => total + o.booksXaf - refunds.get(o.id)!.books + o.deliveryFeeXaf - (o.shopFeeXaf - refunds.get(o.id)!.shop), 0);
    expect(0 - sum((l) => l.account === 'SHOP_AVAILABLE' && l.storeId === storeId), `available to shop ${storeId}`).toBe(share - (payouts.queued.get(storeId) ?? 0) + (payouts.returned.get(storeId) ?? 0));
    expect(0 - sum((l) => l.account === 'PAYOUT_IN_FLIGHT' && l.storeId === storeId), `in flight to shop ${storeId}`).toBe(payouts.inFlight.get(storeId) ?? 0);
  }
  expect(0 - sum((l) => l.account === 'PLATFORM_REVENUE'), 'revenue = the fees of released orders').toBe(
    released.reduce((total, o) => total + o.buyerFeeXaf - refunds.get(o.id)!.buyer + o.shopFeeXaf - refunds.get(o.id)!.shop, 0),
  );
  expect(lines.filter((l) => !['PROVIDER_CASH', 'ESCROW_HELD', 'SUSPENSE', 'SHOP_AVAILABLE', 'PAYOUT_IN_FLIGHT', 'PLATFORM_REVENUE', 'REFUNDS_PENDING'].includes(l.account)), 'no other account yet').toEqual([]);

  // A work-list row exactly when a payment is held.
  const paidOrders = successes.filter((s) => s.orderOutcome === 'PAID');
  expect(escrows.map((e) => `${e.orderId} ${e.storeId} ${e.operationId}`).sort(), 'one OrderEscrow per paid order').toEqual(
    paidOrders.map((s) => `${s.intent.orderId} ${storeOf.get(s.intent.orderId)} ${s.id}`).sort(),
  );
  for (const escrow of escrows.filter((e) => e.closedAt === null)) expect(escrow.closedAs).toBeNull();
  // A refund is said booked exactly when books are said refunded, and then the ledger holds it.
  for (const escrow of escrows) {
    expect(escrow.refundedBooksXaf > 0, `order ${escrow.orderId}: refunded books and their booking go together`).toBe(escrow.refundBookedAt !== null);
    expect(transactions.some((t) => t.originKind === 'REFUND_OWED' && t.entries.some((e) => e.orderId === escrow.orderId))).toBe(escrow.refundBookedAt !== null);
  }

  return { successes: successes.length };
}

/**
 * Removes the ledger of `orderIds`, before an e2e file deletes its orders. The ledger refuses a
 * DELETE: its triggers are off for this one transaction, which only a test database's owner does
 * (nothing in `src/` may, `ledger-writes.spec.ts`). Each worker has its own database.
 */
export async function forgetLedger(prisma: PrismaService, orderIds: string[]): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe('ALTER TABLE "LedgerEntry" DISABLE TRIGGER USER');
    await tx.$executeRawUnsafe('ALTER TABLE "LedgerTransaction" DISABLE TRIGGER USER');
    const ids = (await transactionsOf(tx, orderIds)).map((t) => t.id);
    await tx.orderEscrow.deleteMany({ where: { orderId: { in: orderIds } } });
    await tx.ledgerEntry.deleteMany({ where: { transactionId: { in: ids } } });
    await tx.ledgerTransaction.deleteMany({ where: { id: { in: ids } } });
    await tx.$executeRawUnsafe('ALTER TABLE "LedgerEntry" ENABLE TRIGGER USER');
    await tx.$executeRawUnsafe('ALTER TABLE "LedgerTransaction" ENABLE TRIGGER USER');
  });
}
